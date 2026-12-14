-- Vendor coverage areas (spec: vendor-coverage-areas-spec.md, decisions Dec 13, 2026).
--
--   * The home base (home city + primary miles + extra reach) stays free and unchanged.
--   * Vendors can add paid areas: an extra city (city center + its own radius) or an admin-created
--     metro. Leads inside a paid area are normal in-area leads. Paid areas have no extra reach.
--   * Billing is a Stripe subscription (product coverage_areas), one subscription item per area,
--     so each area keeps the price it was added at (price lock). Removing or deactivating takes
--     effect at the end of the billing period; no prorated credits.
--   * City and metro prices are set independently by admins: default row + per-metro overrides.
--     Founder Members get coverage_founder_discount_pct off (default 50).
--
-- Additive. match_project_vendors and vendor_project_distance are recreated because their return
-- columns change; refresh_project_distances, submit_page_lead (14 args) and list_public_vendors
-- are replaced with the same signatures. One rule for "which zone covers this point" lives in
-- vendor_point_zone(), used by all of them.

-- 1. Prices and settings (Admin → Pricing) -------------------------------------------------------
alter table pricing_config
  add column if not exists coverage_metro_cents int not null default 900 check (coverage_metro_cents between 0 and 100000),
  add column if not exists coverage_city_cents int not null default 900 check (coverage_city_cents between 0 and 100000),
  -- Read from the default row only (one setting for every vendor):
  add column if not exists coverage_founder_discount_pct int not null default 50 check (coverage_founder_discount_pct between 0 and 100),
  add column if not exists coverage_city_max_radius int not null default 50 check (coverage_city_max_radius between 10 and 150),
  add column if not exists coverage_max_areas int not null default 5 check (coverage_max_areas between 0 and 20);

comment on column pricing_config.coverage_metro_cents is
  'Monthly price to add this metro as a coverage area (per-metro row = that metro''s price). Locked per area once added.';
comment on column pricing_config.coverage_city_cents is
  'Monthly price of a city coverage area whose center is inside this metro (default row = everywhere else).';

-- 2. Metros an admin offers as paid coverage ------------------------------------------------------
alter table metros add column if not exists coverage_enabled boolean not null default true;
comment on column metros.coverage_enabled is
  'Vendors can add this metro as a paid coverage area (only while the metro is also active).';

-- 3. Subscriptions: a second product -------------------------------------------------------------
alter table vendor_subscriptions drop constraint if exists vendor_subscriptions_product_check;
alter table vendor_subscriptions add constraint vendor_subscriptions_product_check
  check (product in ('website_assistant', 'coverage_areas'));

-- 4. The areas ------------------------------------------------------------------------------------
-- status: pending (waiting for payment), active, ending (removed; live until ends_at), ended.
-- "Paused" isn't stored: an area stops counting while the subscription is unpaid past the grace
-- day (has_vendor_addon), and counts again once it's paid.
create table if not exists vendor_coverage_areas (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors on delete cascade,
  kind text not null check (kind in ('city', 'metro')),
  -- metro areas: the metro. City areas: the metro whose price applied (null = default price).
  metro_slug text references metros on delete restrict,
  place_id text check (char_length(place_id) <= 300),
  label text not null check (char_length(label) between 1 and 120),
  center geography(point, 4326),             -- city areas only (metros use the metro's center)
  radius_miles int check (radius_miles between 10 and 150),
  travel_fee_cents int check (travel_fee_cents between 0 and 10000000),
  status text not null default 'pending' check (status in ('pending', 'active', 'ending', 'ended')),
  list_price_cents int not null check (list_price_cents >= 0),
  discount_pct int not null default 0 check (discount_pct between 0 and 100),
  price_cents int not null check (price_cents >= 0),   -- what's billed, locked while the area lives
  stripe_item_id text,
  granted_by uuid references profiles on delete set null,   -- admin-granted: free, never billed
  grant_note text check (char_length(grant_note) <= 300),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coverage_city_shape check (kind <> 'city' or (place_id is not null and center is not null and radius_miles is not null)),
  constraint coverage_metro_shape check (kind <> 'metro' or metro_slug is not null),
  constraint coverage_grant_note check (granted_by is null or grant_note is not null)
);
create unique index if not exists vendor_coverage_one_metro
  on vendor_coverage_areas (vendor_id, metro_slug) where kind = 'metro' and status <> 'ended';
create unique index if not exists vendor_coverage_one_city
  on vendor_coverage_areas (vendor_id, place_id) where kind = 'city' and status <> 'ended';
create index if not exists vendor_coverage_vendor on vendor_coverage_areas (vendor_id, status);
create index if not exists vendor_coverage_metro on vendor_coverage_areas (metro_slug) where kind = 'metro';
create index if not exists vendor_coverage_item on vendor_coverage_areas (stripe_item_id) where stripe_item_id is not null;

alter table vendor_coverage_areas enable row level security;
drop policy if exists "vendor reads own coverage areas" on vendor_coverage_areas;
create policy "vendor reads own coverage areas" on vendor_coverage_areas for select using (vendor_id = auth.uid());
revoke insert, update, delete on vendor_coverage_areas from anon, authenticated; -- server actions + webhook write

-- 5. Which areas count right now ------------------------------------------------------------------
create or replace function coverage_area_live(a vendor_coverage_areas) returns boolean
language sql stable security definer set search_path = public as $$
  select a.status in ('active', 'ending')
     and (a.ends_at is null or a.ends_at > now())
     and (a.granted_by is not null or has_vendor_addon(a.vendor_id, 'coverage_areas'))
$$;
revoke execute on function coverage_area_live(vendor_coverage_areas) from public, anon;
grant execute on function coverage_area_live(vendor_coverage_areas) to authenticated, service_role;

-- 6. Prices ---------------------------------------------------------------------------------------
-- The metro whose city price applies to a point: the nearest active metro that reaches it.
create or replace function coverage_metro_for_point(p_point geography) returns text
language sql stable security definer set search_path = public as $$
  select m.slug
    from metros m
   where m.active
     and st_dwithin(st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography, p_point, m.radius_miles * 1609.344)
   order by st_distance(st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography, p_point)
   limit 1
$$;
revoke execute on function coverage_metro_for_point(geography) from public, anon;
grant execute on function coverage_metro_for_point(geography) to authenticated, service_role;

-- List price (metro override, else default), the Founder discount, and the price billed.
create or replace function coverage_price(p_vendor uuid, p_kind text, p_metro text)
returns table (list_price_cents int, discount_pct int, price_cents int)
language sql stable security definer set search_path = public as $$
  with d as (select * from pricing_config where metro_slug is null limit 1),
       o as (select * from pricing_config where metro_slug = p_metro and p_metro is not null),
       x as (
         select case when p_kind = 'metro'
                     then coalesce((select coverage_metro_cents from o), (select coverage_metro_cents from d), 900)
                     else coalesce((select coverage_city_cents from o), (select coverage_city_cents from d), 900)
                end as list,
                case when exists (select 1 from vendors v where v.id = p_vendor and v.founder_at is not null)
                     then coalesce((select coverage_founder_discount_pct from d), 0)
                     else 0
                end as pct
       )
  select x.list, x.pct, round(x.list * (100 - x.pct) / 100.0)::int from x
$$;
revoke execute on function coverage_price(uuid, text, text) from public, anon;
grant execute on function coverage_price(uuid, text, text) to authenticated, service_role;

-- 7. The zone that covers a point -----------------------------------------------------------------
-- At most one row: the in-area zone (home primary or a live paid area) with the smallest
-- distance; else the home extra-reach ring (in_area false); else nothing (not covered).
-- p_metro: the project's metro, so a project in a metro the vendor added always matches it.
-- distance_miles is measured from the matched zone's center. zone_id null = home base.
create or replace function vendor_point_zone(p_vendor uuid, p_point geography, p_metro text)
returns table (distance_miles numeric, in_area boolean, zone_id uuid, zone_label text)
language sql stable security definer set search_path = public as $$
  with home as (
    select st_distance(v.location, p_point) as d,
           st_distance(v.location, p_point) <= coalesce(v.service_radius_miles, 50) * 1609.344 as in_area,
           null::uuid as zid,
           null::text as lbl             -- the home base needs no label ("38 mi from you")
      from vendors v
     where v.id = p_vendor and v.location is not null and p_point is not null
       and st_dwithin(v.location, p_point,
                      (coalesce(v.service_radius_miles, 50) + coalesce(v.extra_reach_miles, 0)) * 1609.344)
  ),
  areas as (
    select st_distance(coalesce(a.center, st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography), p_point) as d,
           true as in_area,
           a.id as zid,
           a.label as lbl
      from vendor_coverage_areas a
      left join metros m on a.kind = 'metro' and m.slug = a.metro_slug
     where a.vendor_id = p_vendor and p_point is not null
       and coverage_area_live(a)
       and (
             (a.kind = 'city' and st_dwithin(a.center, p_point, a.radius_miles * 1609.344))
          or (a.kind = 'metro' and m.slug is not null
              and (a.metro_slug = p_metro
                   or st_dwithin(st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography, p_point, m.radius_miles * 1609.344)))
           )
  )
  select round((u.d / 1609.344)::numeric, 1), u.in_area, u.zid, u.lbl
    from (select * from home union all select * from areas) u
   order by u.in_area desc, u.d asc
   limit 1
$$;
revoke execute on function vendor_point_zone(uuid, geography, text) from public, anon, authenticated;
grant execute on function vendor_point_zone(uuid, geography, text) to service_role;

-- 8. Distances keep the zone ----------------------------------------------------------------------
alter table thread_distances
  add column if not exists zone_id uuid references vendor_coverage_areas on delete set null,
  add column if not exists zone_label text check (char_length(zone_label) <= 200);
alter table vendor_leads
  add column if not exists zone_id uuid references vendor_coverage_areas on delete set null;

-- 9. Matching (same rules as 20261204170000, with paid areas) --------------------------------------
drop function if exists match_project_vendors(uuid, text);
create function match_project_vendors(p_project uuid, p_category text)
returns table (vendor_id uuid, cheapest_price int, distance_miles numeric, in_area boolean, zone_id uuid, zone_label text)
language sql stable set search_path = public as $$
  with p as (
    select cp.id, cp.wedding_date, cp.metro_slug, project_point(cp.id) as pt,
           coalesce(pn.budget, cp.budget_total) as budget
    from couple_projects cp
    left join project_needs pn on pn.project_id = cp.id and pn.category = p_category
    where cp.id = p_project and cp.wedding_date is not null
  ),
  cand as (
    select v.id, min(vp.price)::int as cheapest
    from p
    join vendors v on v.published and v.category = p_category
    join vendor_packages vp on vp.vendor_id = v.id
    where p.pt is not null
      and not exists (
        select 1 from vendor_availability a
        where a.vendor_id = v.id and a.date = p.wedding_date
          and (a.status in ('booked', 'blocked')
               or (a.status = 'held' and (a.hold_expires_at is null or a.hold_expires_at > now())))
      )
      and not exists (select 1 from threads t where t.project_id = p.id and t.vendor_id = v.id)
      and vendor_can_take_lead(v.id)
    group by v.id, p.budget
    having p.budget is null or min(vp.price) <= p.budget
  )
  select c.id, c.cheapest, z.distance_miles, z.in_area, z.zone_id, z.zone_label
    from cand c
    cross join p
    cross join lateral vendor_point_zone(c.id, p.pt, p.metro_slug) z;
$$;
revoke execute on function match_project_vendors(uuid, text) from public, anon, authenticated;
grant execute on function match_project_vendors(uuid, text) to service_role;

drop function if exists vendor_project_distance(uuid, uuid);
create function vendor_project_distance(p_vendor uuid, p_project uuid)
returns table (distance_miles numeric, in_area boolean, zone_id uuid, zone_label text)
language sql stable security definer set search_path = public as $$
  select z.distance_miles, z.in_area, z.zone_id, z.zone_label
    from couple_projects cp
    cross join lateral vendor_point_zone(p_vendor, project_point(cp.id), cp.metro_slug) z
   where cp.id = p_project;
$$;
revoke execute on function vendor_project_distance(uuid, uuid) from public, anon, authenticated;
grant execute on function vendor_project_distance(uuid, uuid) to service_role;

-- The couple moved the venue: re-measure posted threads with no estimate yet. Queued vendors no
-- longer covered by any zone drop out silently. Sent estimates are left alone.
create or replace function refresh_project_distances(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  pt geography := project_point(p_project);
  v_metro text;
begin
  if pt is null then
    return;
  end if;
  select metro_slug into v_metro from couple_projects where id = p_project;

  insert into thread_distances (thread_id, distance_miles, in_area, zone_id, zone_label, computed_at)
  select t.id, z.distance_miles, z.in_area, z.zone_id, z.zone_label, now()
    from threads t
    cross join lateral vendor_point_zone(t.vendor_id, pt, v_metro) z
   where t.project_id = p_project and t.origin = 'post'
     and not exists (select 1 from quotes q where q.thread_id = t.id)
  on conflict (thread_id) do update
    set distance_miles = excluded.distance_miles, in_area = excluded.in_area,
        zone_id = excluded.zone_id, zone_label = excluded.zone_label, computed_at = now();

  update threads t set status = 'skipped'
   where t.project_id = p_project and t.status = 'queued'
     and not exists (select 1 from vendor_point_zone(t.vendor_id, pt, v_metro));
end $$;
revoke execute on function refresh_project_distances(uuid) from public, anon, authenticated;
grant execute on function refresh_project_distances(uuid) to service_role;

-- 10. Public-page leads: inside a paid area = in area (same as 20261205220000 otherwise) ------------
create or replace function submit_page_lead(
  p_session uuid, p_name text, p_email text, p_phone text, p_wedding_date date, p_need text,
  p_wants_more boolean, p_consent text, p_flagged boolean, p_couple uuid,
  p_location_place_id text, p_location_label text, p_lng double precision, p_lat double precision
) returns table (lead_id uuid, lead_status text, duplicate boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
  v_channel text;
  v_id uuid;
  v_status text;
  v_point geography;
  v_miles numeric;
  v_in boolean;
  v_zone uuid;
begin
  select vendor_id, channel into v_vendor, v_channel from vendor_chat_sessions where id = p_session;
  if v_vendor is null then
    raise exception 'chat not found';
  end if;
  if p_couple is not null then
    update vendor_chat_sessions set couple_user_id = p_couple where id = p_session and couple_user_id is null;
  end if;

  select l.id, l.status into v_id, v_status from vendor_leads l
   where l.vendor_id = v_vendor and lower(l.email) = lower(trim(p_email))
     and l.created_at > now() - interval '30 days'
   order by l.created_at limit 1;
  if v_id is not null then
    return query select v_id, v_status, true;
    return;
  end if;

  if p_lng is not null and p_lat is not null
     and p_lng between -180 and 180 and p_lat between -90 and 90 then
    v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
    select z.distance_miles, z.in_area, z.zone_id into v_miles, v_in, v_zone
      from vendor_point_zone(v_vendor, v_point, null) z;
    if v_miles is null then
      -- Past every zone (the couple chose this vendor anyway): out of area, measured from home.
      select round((st_distance(v.location, v_point) / 1609.344)::numeric, 1), false
        into v_miles, v_in
        from vendors v where v.id = v_vendor and v.location is not null;
    end if;
  end if;

  insert into vendor_leads (vendor_id, session_id, couple_user_id, name, email, phone, wedding_date, need,
                            wants_more_estimates, consent_text, consented_at, status, fee_cents, charged_at,
                            location_place_id, location_label, location_point, distance_miles, in_area, source, zone_id)
  values (v_vendor, p_session, p_couple, trim(p_name), lower(trim(p_email)), nullif(trim(coalesce(p_phone, '')), ''),
          p_wedding_date, trim(p_need), coalesce(p_wants_more, false), p_consent, now(),
          'locked', null, null,
          left(p_location_place_id, 300), left(p_location_label, 200), v_point, v_miles,
          case when v_miles is null then null else v_in end,
          case when v_channel = 'website' then 'website' else 'page' end,
          v_zone)
  returning id into v_id;

  if p_flagged then
    update vendor_leads set status = 'flagged', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'flagged';
  elsif v_channel = 'website' then
    update vendor_leads set status = 'new', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'new';
  elsif p_couple is not null and couple_opened_vendor_estimate(p_couple, v_vendor) then
    update vendor_leads set status = 'new', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'new';
  elsif v_miles is not null and not v_in then
    update vendor_leads set status = 'out_of_area' where id = v_id;
    v_status := 'out_of_area';
  else
    v_status := charge_page_lead(v_id);
  end if;
  return query select v_id, v_status, false;
end $$;

-- 11. Listings: paid areas put a vendor on that metro's pages (same as 20261208150000 otherwise) ----
create or replace function list_public_vendors(
  p_metro text default null,
  p_require_plan boolean default false,
  p_include_test boolean default false
)
returns table (
  listing_metro text, vendor_id uuid, slug text, business_name text, category text, bio text,
  home_metro text, service_radius_miles int, min_price int, updated_at timestamptz,
  cover_thumb_path text, rating_avg numeric, rating_count int, verification_kind text,
  knotly_score int, is_test boolean, bio_length int, package_count int, photo_count int
)
language sql stable set search_path = public as $$
  select m.slug, v.id, v.slug, v.business_name, v.category, v.bio, v.metro_slug, v.service_radius_miles,
         (select min(vp.price)::int from vendor_packages vp where vp.vendor_id = v.id),
         v.updated_at,
         (select pi.thumb_path from vendor_portfolio_images pi where pi.vendor_id = v.id
           order by pi.is_cover desc, pi.sort_order, pi.created_at limit 1),
         r.avg, coalesce(r.n, 0),
         case when v.verified_at is not null then v.verification_kind end,
         (select s.score from vendor_scores s where s.vendor_id = v.id and s.review_count >= 3),
         v.is_test,
         char_length(btrim(coalesce(v.bio, '')))::int,
         (select count(*)::int from vendor_packages vp where vp.vendor_id = v.id and vp.price > 0),
         (select count(*)::int from vendor_portfolio_images pi where pi.vendor_id = v.id)
  from metros m
  join vendors v
    on v.published
   and v.launch_area_ok
   and (p_include_test or not v.is_test)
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
         or exists (
               select 1 from vendor_coverage_areas a
                where a.vendor_id = v.id
                  and coverage_area_live(a)
                  and ((a.kind = 'metro' and a.metro_slug = m.slug)
                       or (a.kind = 'city' and st_dwithin(
                             a.center,
                             st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography,
                             a.radius_miles * 1609.344)))
             )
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
revoke execute on function list_public_vendors(text, boolean, boolean) from public, anon, authenticated;
grant execute on function list_public_vendors(text, boolean, boolean) to service_role;
