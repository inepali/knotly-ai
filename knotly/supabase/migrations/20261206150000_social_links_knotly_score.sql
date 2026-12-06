-- Vendor social links + Knotly Score, Phase 1 (vendor-social-links-knotly-score-spec.md).
--
--   vendor_social_links   the vendor's profiles (Google Business Profile, Instagram, Facebook, …).
--                         Couples see only which platforms Knotly confirmed ("Connected ✓"), never
--                         the links. Google is a place id (Places API terms let us keep only that);
--                         its rating is fetched live and never stored.
--   vendor_scores         the Knotly Score (0–100), from Knotly's own data only: client reviews,
--                         verification, replies to leads, profile completeness, confirmed accounts.
--                         No follower counts and no Google ratings go into it.
--   refresh_vendor_score  recomputes one vendor; triggers on reviews, verification and links; a
--                         nightly cron catches reply-speed changes.
--   list_public_vendors   + knotly_score (only once a vendor has 3+ client reviews).
-- Additive. list_public_vendors is recreated because its return columns change.

-- Social links ----------------------------------------------------------------------------------

create table vendor_social_links (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors on delete cascade,
  platform text not null check (platform in (
    'google', 'instagram', 'facebook', 'tiktok', 'youtube', 'pinterest',
    'theknot', 'weddingwire', 'zola', 'yelp', 'vimeo', 'other')),
  url text check (char_length(url) <= 500),
  handle text check (char_length(handle) <= 200),
  place_id text check (place_id ~ '^[A-Za-z0-9_-]{10,300}$'),
  label text check (char_length(label) <= 200),
  status text not null default 'added' check (status in ('added', 'confirmed')),
  confirmed_at timestamptz,
  confirmed_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  check ((platform = 'google') = (place_id is not null)),
  check (platform = 'google' or url is not null)
);
create unique index vendor_social_links_one on vendor_social_links (vendor_id, platform, lower(coalesce(place_id, url)));
create index on vendor_social_links (vendor_id);

alter table vendor_social_links enable row level security;
-- Vendors see, add and remove their own. Only Knotly (service role) confirms; no update policy.
create policy "vendor reads own social links" on vendor_social_links for select to authenticated
  using (vendor_id = auth.uid());
create policy "vendor adds own social links" on vendor_social_links for insert to authenticated
  with check (vendor_id = auth.uid() and status = 'added' and confirmed_at is null and confirmed_by is null);
create policy "vendor removes own social links" on vendor_social_links for delete to authenticated
  using (vendor_id = auth.uid());

-- At most 12 per vendor, one Google profile.
create function vendor_social_links_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from vendor_social_links where vendor_id = new.vendor_id) >= 12 then
    raise exception 'You can add up to 12 links.' using errcode = 'KN422';
  end if;
  if new.platform = 'google' and exists (select 1 from vendor_social_links where vendor_id = new.vendor_id and platform = 'google') then
    raise exception 'Remove your Google profile first to pick another one.' using errcode = 'KN422';
  end if;
  return new;
end $$;
revoke execute on function vendor_social_links_limit() from public, anon, authenticated;
create trigger vendor_social_links_limit before insert on vendor_social_links
  for each row execute function vendor_social_links_limit();

-- Knotly Score ----------------------------------------------------------------------------------

create table vendor_scores (
  vendor_id uuid primary key references vendors on delete cascade,
  score int not null check (score between 0 and 100),
  parts jsonb not null,
  review_count int not null default 0,
  score_version int not null default 1,
  computed_at timestamptz not null default now()
);
alter table vendor_scores enable row level security;
create policy "vendor reads own score" on vendor_scores for select to authenticated using (vendor_id = auth.uid());

-- Score v1 (weights in the spec). Returns the score, or null for an unknown vendor.
--   reviews 45     Bayesian average of client ratings (prior 4.0 over 5 reviews) → 0–37,
--                  plus volume 0–8 (log scale, full at 25 reviews)
--   trust 20       Verified 20, owner call done 8
--   replies 20     last 90 days: reply rate 0–12 + median first reply 0–8; neutral 10 under 5 leads
--   profile 15     6 completeness checks → 0–10, + 1 per confirmed account (max 5)
create function refresh_vendor_score(p_vendor uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
  v_sum numeric;
  v_avg numeric;
  v_bayes numeric;
  v_reviews numeric;
  v_trust int;
  v_asked int;
  v_replied int;
  v_median numeric;
  v_replies numeric;
  v_checks int;
  v_confirmed int;
  v_profile numeric;
  v_score int;
begin
  select case when v.verified_at is not null then 20
              when exists (select 1 from vendor_verifications r where r.vendor_id = v.id and r.call_status = 'done') then 8
              else 0 end
    into v_trust
    from vendors v where v.id = p_vendor;
  if not found then
    return null;
  end if;

  select count(*), coalesce(sum(t.rating), 0) into v_n, v_sum
    from testimonials t
   where t.vendor_id = p_vendor and t.rating between 1 and 5
     and (t.verified or t.source in ('knotly_client', 'email_request'));
  v_avg := case when v_n > 0 then round(v_sum / v_n, 1) end;
  v_bayes := (5 * 4.0 + v_sum) / (5 + v_n);
  v_reviews := 37 * greatest(0, (v_bayes - 1) / 4) + 8 * least(1, ln(1 + v_n) / ln(26));

  with t as (
    select (select min(m.created_at) from messages m
             where m.thread_id = th.id and m.status = 'sent'
               and (m.sender in ('couple', 'couple_agent') or m.payload->>'type' = 'project_post')) as asked_at,
           (select min(m.created_at) from messages m
             where m.thread_id = th.id and m.status = 'sent' and m.sender in ('vendor', 'vendor_agent')) as replied_at
      from threads th
     where th.vendor_id = p_vendor and th.status not in ('locked', 'queued')
  )
  select count(*),
         count(*) filter (where replied_at >= asked_at),
         percentile_cont(0.5) within group (order by extract(epoch from (replied_at - asked_at)) / 3600.0)
           filter (where replied_at >= asked_at)
    into v_asked, v_replied, v_median
    from t where asked_at > now() - interval '90 days';
  v_replies := case
    when v_asked < 5 then 10
    else 12.0 * v_replied / v_asked
         + 8 * case when v_median is null then 0 when v_median <= 1 then 1 when v_median <= 4 then 0.75
                    when v_median <= 24 then 0.5 when v_median <= 72 then 0.25 else 0 end
  end;

  select (char_length(coalesce(v.bio, '')) >= 100)::int
       + exists (select 1 from vendor_packages p where p.vendor_id = v.id)::int
       + ((select count(*) from vendor_portfolio_images i where i.vendor_id = v.id) >= 6)::int
       + (exists (select 1 from vendor_knowledge k where k.vendor_id = v.id and k.kind <> 'faq' and k.status = 'ready')
          or (select count(*) from vendor_knowledge k where k.vendor_id = v.id and k.kind = 'faq') >= 5)::int
       + exists (select 1 from vendor_agent_settings s where s.vendor_id = v.id and coalesce(trim(s.agent_display_name), '') <> '')::int
       + exists (select 1 from profiles p where p.id = v.id and p.avatar_path is not null)::int
    into v_checks
    from vendors v where v.id = p_vendor;
  select least(5, count(distinct platform)) into v_confirmed
    from vendor_social_links where vendor_id = p_vendor and status = 'confirmed';
  v_profile := 10.0 * v_checks / 6 + v_confirmed;

  v_score := least(100, greatest(0, round(v_reviews + v_trust + v_replies + v_profile)));
  insert into vendor_scores (vendor_id, score, parts, review_count, computed_at)
  values (p_vendor, v_score,
          jsonb_build_object(
            'reviews', round(v_reviews), 'review_avg', v_avg, 'review_count', v_n,
            'trust', v_trust,
            'replies', round(v_replies), 'leads', v_asked,
            'reply_rate', case when v_asked > 0 then round(100.0 * v_replied / v_asked) end,
            'median_reply_hours', round(v_median::numeric, 1),
            'profile', round(v_profile), 'profile_checks', v_checks, 'confirmed_accounts', v_confirmed),
          v_n, now())
  on conflict (vendor_id) do update
    set score = excluded.score, parts = excluded.parts, review_count = excluded.review_count,
        score_version = excluded.score_version, computed_at = excluded.computed_at;
  return v_score;
end $$;
revoke execute on function refresh_vendor_score(uuid) from public, anon, authenticated;
grant execute on function refresh_vendor_score(uuid) to service_role;

-- Nightly (reply speed moves with every lead). Returns how many vendors were scored.
create function refresh_all_vendor_scores() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select id from vendors loop
    perform refresh_vendor_score(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function refresh_all_vendor_scores() from public, anon, authenticated;
grant execute on function refresh_all_vendor_scores() to service_role;

-- Keep it fresh on the events that move it most.
create function vendor_score_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Separate statements: PL/pgSQL plans each one only when it runs, and vendors has no vendor_id.
  if tg_table_name = 'vendors' then
    perform refresh_vendor_score(new.id);
  elsif tg_op = 'DELETE' then
    perform refresh_vendor_score(old.vendor_id);
  else
    perform refresh_vendor_score(new.vendor_id);
  end if;
  return null;
end $$;
revoke execute on function vendor_score_touch() from public, anon, authenticated;
create trigger testimonials_vendor_score after insert or update or delete on testimonials
  for each row execute function vendor_score_touch();
create trigger vendor_social_links_vendor_score after insert or update or delete on vendor_social_links
  for each row execute function vendor_score_touch();
create trigger vendors_verified_vendor_score after update of verified_at on vendors
  for each row execute function vendor_score_touch();

select refresh_all_vendor_scores();

-- Admin: confirm (or un-confirm) a vendor's account after checking it (owner call). -------------
create function admin_set_social_link_status(p_admin uuid, p_link uuid, p_confirmed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  update vendor_social_links
     set status = case when p_confirmed then 'confirmed' else 'added' end,
         confirmed_at = case when p_confirmed then now() end,
         confirmed_by = case when p_confirmed then p_admin end
   where id = p_link;
end $$;
revoke execute on function admin_set_social_link_status(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function admin_set_social_link_status(uuid, uuid, boolean) to service_role;

-- Listings: + knotly_score (null until 3 client reviews). Same as 20261206130000_phased_launch.sql
-- otherwise. Return columns change, so drop and recreate.
drop function if exists list_public_vendors(text, boolean);
create function list_public_vendors(p_metro text default null, p_require_plan boolean default false)
returns table (
  listing_metro text, vendor_id uuid, slug text, business_name text, category text, bio text,
  home_metro text, service_radius_miles int, min_price int, updated_at timestamptz,
  cover_thumb_path text, rating_avg numeric, rating_count int, verification_kind text,
  knotly_score int
)
language sql stable set search_path = public as $$
  select m.slug, v.id, v.slug, v.business_name, v.category, v.bio, v.metro_slug, v.service_radius_miles,
         (select min(vp.price)::int from vendor_packages vp where vp.vendor_id = v.id),
         v.updated_at,
         (select pi.thumb_path from vendor_portfolio_images pi where pi.vendor_id = v.id
           order by pi.is_cover desc, pi.sort_order, pi.created_at limit 1),
         r.avg, coalesce(r.n, 0),
         case when v.verified_at is not null then v.verification_kind end,
         (select s.score from vendor_scores s where s.vendor_id = v.id and s.review_count >= 3)
  from metros m
  join vendors v
    on v.published
   and v.launch_area_ok
   and v.slug is not null
   and v.metro_slug is not null
   and (not p_require_plan or v.listed_until > now())
   and (
         v.metro_slug = m.slug
         or (v.location is not null and st_dwithin(
               v.location,
               st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography,
               coalesce(v.service_radius_miles, 50) * 1609.344
             ))
       )
  left join lateral (
    select round(avg(t.rating)::numeric, 1) as avg, count(*)::int as n
      from testimonials t
     where t.vendor_id = v.id
       and t.rating between 1 and 5
       and (t.verified or t.source in ('knotly_client', 'email_request'))
  ) r on true
  where p_metro is null or m.slug = p_metro;
$$;
revoke execute on function list_public_vendors(text, boolean) from public, anon, authenticated;
grant execute on function list_public_vendors(text, boolean) to service_role;
