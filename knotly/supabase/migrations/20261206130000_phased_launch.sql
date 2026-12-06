-- Phased launch (phased-launch-spec.md). Phase 1 is vendors only, in the Carolinas; couples
-- open when PUBLIC_RELEASE=true (that switch lives in the app, src/lib/release.ts).
--
--   1. guest role        anonymous sessions are 'guest', never 'couple' (D12)
--   2. waitlist          couples (and out-of-range vendors) leave an email while we're closed
--   3. launch area       NC + SC boundaries; vendors.in_launch_area; coverage must reach NC/SC (D10)
--   4. can connect       out-of-area vendors see leads but can't answer until Verified (D14)
--   5. held page leads   public-page chat leads for those vendors wait, unpaid, until Verified (D15)
--   6. listings          out-of-area vendors stay out of listings and the sitemap until Verified
--   7. verification      the admin queue shows who is outside NC/SC and how many leads wait
--   8. draft-only        14 days from each vendor's own sign-up, not a launch date (D11)
--   9. Website Assistant $19/month from day one: the free-launch switch goes off (D9)
--
-- Additive: new tables, columns, functions and triggers. Functions that change are recreated with
-- the same arguments. No data is dropped. Safe to run once on knotly-dev, then production.

-- 1. guest role ---------------------------------------------------------------------------------

alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('guest', 'couple', 'vendor', 'admin'));
alter table profiles alter column role set default 'guest';

-- Anonymous sessions are guests. Only /api/auth/verify (service role) makes someone a couple or a
-- vendor, after its own checks. Never 'admin' from sign-up metadata.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  wanted text := new.raw_user_meta_data->>'role';
begin
  insert into profiles (id, role, email, is_guest)
  values (
    new.id,
    case
      when coalesce(new.is_anonymous, false) then 'guest'
      when wanted in ('couple', 'vendor') then wanted
      else 'guest'
    end,
    new.email,
    coalesce(new.is_anonymous, false)
  );
  return new;
end;
$$;
revoke execute on function handle_new_user() from public, anon, authenticated;

-- Guests that were stored as couples (anonymous sessions mid sign-up) become guests.
update profiles set role = 'guest' where is_guest and role = 'couple';

-- 2. waitlist -----------------------------------------------------------------------------------

create table waitlist (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('couple', 'vendor')),
  email text not null check (char_length(email) between 3 and 320),
  wedding_date date,
  city text check (char_length(city) <= 200),
  category text check (char_length(category) <= 60),
  source text check (char_length(source) <= 60),
  created_at timestamptz not null default now()
);
create unique index waitlist_kind_email on waitlist (kind, lower(email));
-- Server only (the join action uses the service role); nobody reads it from the browser.
alter table waitlist enable row level security;

-- 3. launch area --------------------------------------------------------------------------------
-- Simplified state outlines (a few dozen points each; a few miles off at most). Good enough to tell
-- Charlotte from Atlanta. Swap in census boundaries later if a border town is ever misjudged.

create table launch_regions (
  code text primary key,
  name text not null,
  active boolean not null default true,
  boundary geography(polygon, 4326) not null
);
alter table launch_regions enable row level security;
create policy "anyone reads launch regions" on launch_regions for select using (true);

insert into launch_regions (code, name, boundary) values
  ('NC', 'North Carolina', st_geogfromtext('SRID=4326;POLYGON((
    -75.87 36.55, -81.68 36.59, -81.92 36.30, -82.41 36.07, -82.97 35.79, -83.50 35.56, -84.01 35.41,
    -84.29 35.22, -84.32 34.99, -83.11 35.00, -82.78 35.08, -82.39 35.21, -82.00 35.19, -81.37 35.16,
    -81.04 35.15, -80.93 35.10, -80.79 34.82, -80.32 34.81, -79.67 34.80, -79.07 34.30, -78.55 33.85,
    -77.95 33.85, -77.60 34.30, -77.00 34.60, -76.50 34.65, -75.70 35.20, -75.50 35.30, -75.75 36.00,
    -75.87 36.55))')),
  ('SC', 'South Carolina', st_geogfromtext('SRID=4326;POLYGON((
    -83.11 35.00, -83.35 34.72, -82.90 34.45, -82.60 34.00, -82.20 33.60, -81.90 33.35, -81.50 33.00,
    -81.12 32.25, -80.87 32.03, -80.40 32.40, -79.90 32.70, -79.20 33.20, -78.55 33.85, -79.07 34.30,
    -79.67 34.80, -80.32 34.81, -80.79 34.82, -80.93 35.10, -81.04 35.15, -81.37 35.16, -82.00 35.19,
    -82.39 35.21, -82.78 35.08, -83.11 35.00))'));

-- 'in'      the point is inside an active region (or there's no point / no active region yet)
-- 'reaches' outside, but the coverage circle touches an active region
-- 'outside' neither
create function launch_area_status(p_location geography, p_reach_miles numeric) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_location is null then 'in'
    when not exists (select 1 from launch_regions where active) then 'in'
    when exists (select 1 from launch_regions r where r.active and st_intersects(r.boundary, p_location)) then 'in'
    when exists (select 1 from launch_regions r
                  where r.active and st_dwithin(r.boundary, p_location, greatest(coalesce(p_reach_miles, 0), 0) * 1609.344))
      then 'reaches'
    else 'outside'
  end
$$;
revoke execute on function launch_area_status(geography, numeric) from public, anon, authenticated;
grant execute on function launch_area_status(geography, numeric) to service_role;

-- Existing vendors keep in_launch_area = true (they're test vendors; nothing changes for them).
alter table vendors add column in_launch_area boolean not null default true;
-- Listed, and allowed to answer couples: based in NC/SC, or Verified (verification looks at their
-- Carolinas work). One column so every query asks the same question.
alter table vendors add column launch_area_ok boolean generated always as (in_launch_area or verified_at is not null) stored;

-- Every save of the home point or the coverage re-checks it in the database, so the browser can't
-- skip it. SQLSTATE KN451: coverage doesn't reach NC/SC; the app shows the message as is.
create function vendors_launch_area() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s text := launch_area_status(new.location, coalesce(new.service_radius_miles, 50) + coalesce(new.extra_reach_miles, 0));
begin
  if s = 'outside' then
    raise exception 'Your coverage needs to reach North or South Carolina while Knotly is in the Carolinas.'
      using errcode = 'KN451';
  end if;
  new.in_launch_area := (s = 'in');
  return new;
end $$;
revoke execute on function vendors_launch_area() from public, anon, authenticated;
create trigger vendors_launch_area before insert or update of location, service_radius_miles, extra_reach_miles
  on vendors for each row execute function vendors_launch_area();

-- 4. can connect --------------------------------------------------------------------------------

create function vendor_can_connect(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select launch_area_ok from vendors where id = v), false)
$$;
-- Server only: the triggers call it as the definer; the app reads vendors.launch_area_ok.
revoke execute on function vendor_can_connect(uuid) from public, anon, authenticated;
grant execute on function vendor_can_connect(uuid) to service_role;

-- No estimate and no vendor message (by hand or by the agent, drafts included) from a vendor who
-- can't connect yet. SQLSTATE KN403; the app explains "finish verification".
create function guard_vendor_can_connect() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
begin
  if tg_table_name = 'messages' and new.sender not in ('vendor', 'vendor_agent') then
    return new;
  end if;
  select vendor_id into v from threads where id = new.thread_id;
  if v is not null and not vendor_can_connect(v) then
    raise exception 'Finish verification to answer couples.' using errcode = 'KN403';
  end if;
  return new;
end $$;
revoke execute on function guard_vendor_can_connect() from public, anon, authenticated;
create trigger quotes_vendor_can_connect before insert on quotes
  for each row execute function guard_vendor_can_connect();
create trigger messages_vendor_can_connect before insert on messages
  for each row execute function guard_vendor_can_connect();

-- 5. held page leads ----------------------------------------------------------------------------
-- held: a public-page chat lead for a vendor who can't connect yet. Not charged, contact hidden.
-- When the vendor is Verified, held leads become locked and are charged like any other lead.

alter table vendor_leads drop constraint vendor_leads_status_check;
alter table vendor_leads add constraint vendor_leads_status_check
  check (status in ('locked', 'held', 'flagged', 'new', 'contacted', 'converted', 'spam', 'out_of_area', 'passed'));

-- Same as 20261128200000_public_page_chat.sql, plus the held step at the top.
create or replace function charge_page_lead(p_lead uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
  l vendor_leads;
  v_plan text;
  v_fee int;
  v_usage bigint;
  v_txn bigint;
begin
  select vendor_id into v_vendor from vendor_leads where id = p_lead;
  if v_vendor is null then
    raise exception 'lead not found';
  end if;
  perform lock_wallet(v_vendor);
  select * into l from vendor_leads where id = p_lead for update;
  if l.status not in ('locked', 'held') then
    return l.status;
  end if;
  if not vendor_can_connect(v_vendor) then
    if l.status <> 'held' then
      update vendor_leads set status = 'held' where id = p_lead;
    end if;
    return 'held';
  end if;
  if l.status = 'held' then
    update vendor_leads set status = 'locked' where id = p_lead;
  end if;

  select plan into v_plan from vendors where id = v_vendor;
  v_fee := coalesce(l.fee_cents, (vendor_pricing(v_vendor)).lead_fee_cents);
  if v_plan <> 'payg' or v_fee = 0 then
    update vendor_leads set status = 'new', fee_cents = 0, charged_at = now() where id = p_lead;
    return 'new';
  end if;
  if wallet_available(v_vendor) < v_fee then
    update vendor_leads set fee_cents = v_fee where id = p_lead;   -- the price is fixed at submit
    return 'locked';
  end if;

  insert into vendor_usage (vendor_id, kind, ref_id, amount_cents)
  values (v_vendor, 'page_lead', p_lead::text, v_fee)
  on conflict (kind, ref_id) do nothing
  returning id into v_usage;
  if v_usage is not null then
    insert into wallet_transactions (vendor_id, kind, amount_cents, usage_id, lead_id, note)
    values (v_vendor, 'page_lead', -v_fee, v_usage, p_lead,
            left('Lead from your page – ' || split_part(trim(l.name), ' ', 1), 500))
    returning id into v_txn;
  end if;
  update vendor_leads
     set status = 'new', fee_cents = v_fee, charged_at = now(), wallet_txn_id = coalesce(v_txn, wallet_txn_id)
   where id = p_lead;
  return 'new';
end $$;
revoke execute on function charge_page_lead(uuid) from public, anon, authenticated;

-- Pay for locked (and, once the vendor can connect, held) leads, oldest first, while funds last.
create or replace function unlock_page_leads(p_vendor uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
  s text;
begin
  for r in select id from vendor_leads
            where vendor_id = p_vendor and status in ('locked', 'held') order by created_at loop
    s := charge_page_lead(r.id);
    exit when s in ('locked', 'held');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function unlock_page_leads(uuid) from public, anon, authenticated;
grant execute on function unlock_page_leads(uuid) to service_role;

-- Same as 20261204170000_vendor_service_area.sql; held leads hide contact details too.
create or replace function vendor_page_leads(p_limit int default 50)
returns table (id uuid, status text, created_at timestamptz, wedding_date date, need text,
               name text, email text, phone text, fee_cents int, charged_at timestamptz,
               thread_id uuid, couple_signed_up boolean,
               location_label text, distance_miles numeric, in_area boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.status, l.created_at, l.wedding_date, l.need,
         case when l.status in ('locked', 'held', 'out_of_area', 'passed') then null else l.name end,
         case when l.status in ('locked', 'held', 'out_of_area', 'passed') then null else l.email end,
         case when l.status in ('locked', 'held', 'out_of_area', 'passed') then null else l.phone end,
         l.fee_cents, l.charged_at, s.thread_id, l.couple_user_id is not null,
         l.location_label, l.distance_miles, l.in_area
    from vendor_leads l join vendor_chat_sessions s on s.id = l.session_id
   where l.vendor_id = auth.uid()
   order by l.created_at desc
   limit least(greatest(p_limit, 1), 200);
$$;

create or replace function vendor_page_lead_transcript(p_lead uuid)
returns table (role text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.role, m.body, m.created_at
    from vendor_leads l join vendor_chat_messages m on m.session_id = l.session_id
   where l.id = p_lead and l.vendor_id = auth.uid() and l.status not in ('locked', 'held', 'out_of_area', 'passed')
   order by m.id;
$$;

-- Same as 20261204170000_vendor_service_area.sql; a held lead can't be moved along either.
create or replace function set_page_lead_status(p_lead uuid, p_status text) returns int
language plpgsql security definer set search_path = public as $$
declare
  l vendor_leads;
  v_recent int;
begin
  select * into l from vendor_leads where id = p_lead and vendor_id = auth.uid();
  if l.id is null then
    raise exception 'lead not found' using errcode = '42501';
  end if;
  if p_status not in ('new', 'contacted', 'converted', 'spam') then
    raise exception 'invalid status';
  end if;
  if l.status = 'locked' then
    raise exception 'reload to see this lead first';
  end if;
  if l.status = 'held' then
    raise exception 'finish verification to see this lead first';
  end if;
  if l.status in ('out_of_area', 'passed') then
    raise exception 'unlock this lead first';
  end if;
  update vendor_leads set status = p_status where id = p_lead;
  if p_status <> 'spam' or l.status = 'spam' or coalesce(l.fee_cents, 0) = 0
     or l.charged_at < now() - interval '14 days' then
    return 0;
  end if;
  select count(*) into v_recent from wallet_transactions
   where vendor_id = l.vendor_id and kind = 'lead_credit' and lead_id is not null
     and created_at > now() - interval '30 days';
  if v_recent >= 3 then
    return 0;
  end if;
  return credit_page_lead(p_lead, 'Marked as spam');
end $$;

-- Verified (or back inside NC/SC): locked post threads join the end of each couple's queue, and
-- held page leads are charged. Returns the projects to run a wave for. Server only.
create function release_launch_area_leads(p_vendor uuid)
returns table (project_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  if not vendor_can_connect(p_vendor) then
    return;
  end if;
  for t in select th.id, th.project_id from threads th
            where th.vendor_id = p_vendor and th.status = 'locked' loop
    update threads
       set status = 'queued',
           queue_rank = coalesce((select max(x.queue_rank) from threads x
                                   where x.project_id = t.project_id and x.origin = 'post'), 0) + 1
     where id = t.id and status = 'locked';
    project_id := t.project_id;
    return next;
  end loop;
  perform unlock_page_leads(p_vendor);
end $$;
revoke execute on function release_launch_area_leads(uuid) from public, anon, authenticated;
grant execute on function release_launch_area_leads(uuid) to service_role;

-- 6. listings -----------------------------------------------------------------------------------
-- Same as 20261203180000_verified_badge_referrals.sql, plus launch_area_ok.
create or replace function list_public_vendors(p_metro text default null, p_require_plan boolean default false)
returns table (
  listing_metro text,
  vendor_id uuid,
  slug text,
  business_name text,
  category text,
  bio text,
  home_metro text,
  service_radius_miles int,
  min_price int,
  updated_at timestamptz,
  cover_thumb_path text,
  rating_avg numeric,
  rating_count int,
  verification_kind text
)
language sql stable set search_path = public as $$
  select m.slug, v.id, v.slug, v.business_name, v.category, v.bio, v.metro_slug, v.service_radius_miles,
         (select min(vp.price)::int from vendor_packages vp where vp.vendor_id = v.id),
         v.updated_at,
         (select pi.thumb_path from vendor_portfolio_images pi where pi.vendor_id = v.id
           order by pi.is_cover desc, pi.sort_order, pi.created_at limit 1),
         r.avg, coalesce(r.n, 0),
         case when v.verified_at is not null then v.verification_kind end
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

-- 7. verification queue -------------------------------------------------------------------------
-- Same as 20261204130000_fix_admin_verification_queue.sql, plus where the vendor is based and how
-- many leads wait for them. Outside-NC/SC vendors with waiting leads come first.
drop function admin_verification_queue(uuid);
create function admin_verification_queue(p_admin uuid)
returns table (
  vendor_id uuid, business_name text, owner_email text, slug text, created_at timestamptz,
  call_status text, call_booked_at timestamptz, call_done_at timestamptz, call_notes text, call_spoke_with text,
  has_client_review boolean,
  identity_kind text, identity_status text, identity_note text, legal_name text,
  address_line1 text, address_city text, address_state text, address_zip text,
  ein_last4 text, ein_doc_path text, submitted_at timestamptz,
  verified_at timestamptz, updated_at timestamptz,
  in_launch_area boolean, home_city_label text, reach_miles int, waiting_leads int
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  return query
    select v.id, v.business_name, p.email, v.slug, p.created_at,
           r.call_status, r.call_booked_at, r.call_done_at, r.call_notes, r.call_spoke_with,
           vendor_has_client_review(v.id),
           r.identity_kind, r.identity_status, r.identity_note, r.legal_name,
           r.address_line1, r.address_city, r.address_state, r.address_zip,
           r.ein_last4, r.ein_doc_path, r.submitted_at,
           v.verified_at, r.updated_at,
           v.in_launch_area, v.home_city_label,
           (coalesce(v.service_radius_miles, 50) + coalesce(v.extra_reach_miles, 0))::int,
           ((select count(*) from threads t where t.vendor_id = v.id and t.status = 'locked')
            + (select count(*) from vendor_leads l where l.vendor_id = v.id and l.status = 'held'))::int
      from vendor_verifications r
      join vendors v on v.id = r.vendor_id
      join profiles p on p.id = v.id
     order by (v.verified_at is not null), v.in_launch_area, r.updated_at desc;
end $$;
revoke execute on function admin_verification_queue(uuid) from public, anon, authenticated;
grant execute on function admin_verification_queue(uuid) to service_role;

-- 8. draft-only per vendor ----------------------------------------------------------------------
-- 14 days from the vendor's own sign-up (profiles.created_at). Admins can move one vendor's date.

alter table vendor_agent_settings add column draft_only_until timestamptz;

create function set_draft_only_until() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.draft_only_until is null then
    select coalesce(p.created_at, now()) + interval '14 days' into new.draft_only_until
      from profiles p where p.id = new.vendor_id;
    new.draft_only_until := coalesce(new.draft_only_until, now() + interval '14 days');
  end if;
  return new;
end $$;
revoke execute on function set_draft_only_until() from public, anon, authenticated;
create trigger vendor_agent_settings_draft_only before insert on vendor_agent_settings
  for each row execute function set_draft_only_until();

update vendor_agent_settings s
   set draft_only_until = coalesce(p.created_at, now()) + interval '14 days'
  from profiles p
 where p.id = s.vendor_id and s.draft_only_until is null;

-- Vendors can read their own settings row already; the date isn't vendor-editable (no grant).

-- 9. Website Assistant --------------------------------------------------------------------------
-- $19/month (14-day trial) from day one, during Phase 1 too. The admin switch stays for later use.
update pricing_config set website_assistant_free_launch = false where metro_slug is null;
