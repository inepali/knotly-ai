-- Vendor service area & out-of-area leads (spec: vendor-service-area-spec.md).
--
--   * Couples give a venue (or, before booking, a wedding area) picked from Google Places.
--     Distance is measured to that point, falling back to the metro center.
--   * Vendors cover a primary radius (service_radius_miles, existing) plus extra reach.
--     Leads in the extra-reach ring are matched but flagged; the agent never answers them alone.
--   * Optional fixed travel fee and accommodation fee, added to estimates past primary coverage
--     (as estimate lines, so the couple sees them only after opening, like every other price).
--   * Public-page leads past primary coverage are not charged until the vendor chooses to unlock.
-- Additive: new columns, a new table, new functions. match_project_vendors and vendor_page_leads
-- are recreated because their return columns change; submit_page_lead gets a new overload.

-- Couple: where the wedding is -----------------------------------------------------------------

alter table couple_projects
  add column venue_place_id text check (char_length(venue_place_id) <= 300),
  add column if not exists venue_address text,  -- exists since 20261005130000 (unused until now)
  add column venue_point geography(point, 4326),
  add column area_place_id text check (char_length(area_place_id) <= 300),
  add column area_label text check (char_length(area_label) <= 200),
  add column area_point geography(point, 4326);

-- The point every distance check uses: venue, else wedding area, else the metro's center.
create function project_point(p_project uuid) returns geography
language sql stable security definer set search_path = public as $$
  select coalesce(
           cp.venue_point,
           cp.area_point,
           case when m.slug is not null then st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography end
         )
    from couple_projects cp
    left join metros m on m.slug = cp.metro_slug
   where cp.id = p_project;
$$;
revoke execute on function project_point(uuid) from public, anon, authenticated;
grant execute on function project_point(uuid) to service_role;

-- Vendor: home city, reach, fees ---------------------------------------------------------------
-- vendors.location stays the home point (now the home city's center from Google Places; before,
-- the metro's center). service_radius_miles stays the primary coverage.

alter table vendors
  add column home_place_id text check (char_length(home_place_id) <= 300),
  add column home_city_label text check (char_length(home_city_label) <= 200),
  add column extra_reach_miles int not null default 40 check (extra_reach_miles between 0 and 300),
  add column travel_fee_cents int check (travel_fee_cents between 0 and 10000000),
  add column accommodation_fee_cents int check (accommodation_fee_cents between 0 and 10000000),
  add column accommodation_after_miles int check (accommodation_after_miles between 1 and 1000);

alter table vendors
  add constraint vendors_service_radius_range check (service_radius_miles is null or service_radius_miles between 1 and 500) not valid;

-- Distance from a vendor to a posted project (vendors only) --------------------------------------
-- Its own table, so couples (who can read their threads) never see how far away a vendor is.

create table thread_distances (
  thread_id uuid primary key references threads on delete cascade,
  distance_miles numeric(6, 1) not null,
  in_area boolean not null,
  computed_at timestamptz not null default now()
);
alter table thread_distances enable row level security;
create policy "vendor reads own thread distances" on thread_distances for select to authenticated
  using (exists (select 1 from threads t where t.id = thread_id and t.vendor_id = auth.uid()));

-- Miles and in/out of primary coverage for one vendor and one project. Null when either has no point.
create function vendor_project_distance(p_vendor uuid, p_project uuid)
returns table (distance_miles numeric, in_area boolean)
language sql stable security definer set search_path = public as $$
  with pt as (select project_point(p_project) as g)
  select round((st_distance(v.location, pt.g) / 1609.344)::numeric, 1),
         st_distance(v.location, pt.g) <= coalesce(v.service_radius_miles, 50) * 1609.344
    from vendors v, pt
   where v.id = p_vendor and v.location is not null and pt.g is not null;
$$;
revoke execute on function vendor_project_distance(uuid, uuid) from public, anon, authenticated;
grant execute on function vendor_project_distance(uuid, uuid) to service_role;

-- Matching ---------------------------------------------------------------------------------------
-- Same rules as 20261128140000_estimate_holds.sql, except: distance goes to the venue/area point,
-- reach is primary + extra, and each match says how far it is and whether it's in primary coverage.
drop function match_project_vendors(uuid, text);
create function match_project_vendors(p_project uuid, p_category text)
returns table (vendor_id uuid, cheapest_price int, distance_miles numeric, in_area boolean)
language sql stable set search_path = public as $$
  with p as (
    select cp.id, cp.wedding_date, project_point(cp.id) as pt,
           coalesce(pn.budget, cp.budget_total) as budget
    from couple_projects cp
    left join project_needs pn on pn.project_id = cp.id and pn.category = p_category
    where cp.id = p_project and cp.wedding_date is not null
  )
  -- min() over the package rows: the distance is the same on every row of a vendor.
  select v.id,
         min(vp.price)::int,
         round((min(st_distance(v.location, p.pt)) / 1609.344)::numeric, 1),
         min(st_distance(v.location, p.pt)) <= coalesce(v.service_radius_miles, 50) * 1609.344
  from p
  join vendors v on v.published and v.category = p_category and v.location is not null
  join vendor_packages vp on vp.vendor_id = v.id
  where p.pt is not null
    and st_dwithin(
          v.location,
          p.pt,
          (coalesce(v.service_radius_miles, 50) + coalesce(v.extra_reach_miles, 0)) * 1609.344
        )
    and not exists (
      select 1 from vendor_availability a
      where a.vendor_id = v.id and a.date = p.wedding_date
        and (a.status in ('booked', 'blocked')
             or (a.status = 'held' and (a.hold_expires_at is null or a.hold_expires_at > now())))
    )
    and not exists (select 1 from threads t where t.project_id = p.id and t.vendor_id = v.id)
    and vendor_can_take_lead(v.id)
  group by v.id, p.budget
  having p.budget is null or min(vp.price) <= p.budget;
$$;
revoke execute on function match_project_vendors(uuid, text) from public, anon, authenticated;
grant execute on function match_project_vendors(uuid, text) to service_role;

-- The couple moved the venue: re-measure posted threads that have no estimate yet. Queued vendors
-- now past their total reach drop out silently. Sent estimates (and their fees) are left alone.
create function refresh_project_distances(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  pt geography := project_point(p_project);
begin
  if pt is null then
    return;
  end if;
  insert into thread_distances (thread_id, distance_miles, in_area, computed_at)
  select t.id,
         round((st_distance(v.location, pt) / 1609.344)::numeric, 1),
         st_distance(v.location, pt) <= coalesce(v.service_radius_miles, 50) * 1609.344,
         now()
    from threads t join vendors v on v.id = t.vendor_id
   where t.project_id = p_project and t.origin = 'post' and v.location is not null
     and not exists (select 1 from quotes q where q.thread_id = t.id)
  on conflict (thread_id) do update
    set distance_miles = excluded.distance_miles, in_area = excluded.in_area, computed_at = now();

  update threads t set status = 'skipped'
    from vendors v, thread_distances d
   where t.project_id = p_project and t.status = 'queued'
     and v.id = t.vendor_id and d.thread_id = t.id
     and d.distance_miles > coalesce(v.service_radius_miles, 50) + coalesce(v.extra_reach_miles, 0);
end $$;
revoke execute on function refresh_project_distances(uuid) from public, anon, authenticated;
grant execute on function refresh_project_distances(uuid) to service_role;

-- Public-page leads ------------------------------------------------------------------------------

alter table vendor_leads
  add column location_place_id text check (char_length(location_place_id) <= 300),
  add column location_label text check (char_length(location_label) <= 200),
  add column location_point geography(point, 4326),
  add column distance_miles numeric(6, 1),
  add column in_area boolean,
  add column decided_at timestamptz;   -- when the vendor unlocked or passed an out-of-area lead

-- out_of_area: past primary coverage, waiting for the vendor to unlock ($1) or pass (free).
-- passed: the vendor passed on it; never charged, contact details stay hidden.
alter table vendor_leads drop constraint vendor_leads_status_check;
alter table vendor_leads add constraint vendor_leads_status_check
  check (status in ('locked', 'flagged', 'new', 'contacted', 'converted', 'spam', 'out_of_area', 'passed'));

-- Contact card submit with the wedding location. Same as the 10-argument version
-- (20261128200000_public_page_chat.sql), plus: a lead past the vendor's primary coverage is saved
-- as out_of_area and not charged. No location → treated as in area (charged as before).
create function submit_page_lead(
  p_session uuid, p_name text, p_email text, p_phone text, p_wedding_date date, p_need text,
  p_wants_more boolean, p_consent text, p_flagged boolean, p_couple uuid,
  p_location_place_id text, p_location_label text, p_lng double precision, p_lat double precision
) returns table (lead_id uuid, lead_status text, duplicate boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
  v_id uuid;
  v_status text;
  v_point geography;
  v_miles numeric;
  v_radius int;
begin
  select vendor_id into v_vendor from vendor_chat_sessions where id = p_session;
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
    select round((st_distance(v.location, v_point) / 1609.344)::numeric, 1), coalesce(v.service_radius_miles, 50)
      into v_miles, v_radius
      from vendors v where v.id = v_vendor and v.location is not null;
  end if;

  insert into vendor_leads (vendor_id, session_id, couple_user_id, name, email, phone, wedding_date, need,
                            wants_more_estimates, consent_text, consented_at, status, fee_cents, charged_at,
                            location_place_id, location_label, location_point, distance_miles, in_area)
  values (v_vendor, p_session, p_couple, trim(p_name), lower(trim(p_email)), nullif(trim(coalesce(p_phone, '')), ''),
          p_wedding_date, trim(p_need), coalesce(p_wants_more, false), p_consent, now(),
          'locked', null, null,
          left(p_location_place_id, 300), left(p_location_label, 200), v_point, v_miles,
          case when v_miles is null then null else v_miles <= v_radius end)
  returning id into v_id;

  if p_flagged then
    update vendor_leads set status = 'flagged', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'flagged';
  elsif p_couple is not null and couple_opened_vendor_estimate(p_couple, v_vendor) then
    update vendor_leads set status = 'new', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'new';
  elsif v_miles is not null and v_miles > v_radius then
    update vendor_leads set status = 'out_of_area' where id = v_id;
    v_status := 'out_of_area';
  else
    v_status := charge_page_lead(v_id);
  end if;
  return query select v_id, v_status, false;
end $$;
revoke execute on function submit_page_lead(uuid, text, text, text, date, text, boolean, text, boolean, uuid, text, text, double precision, double precision)
  from public, anon, authenticated;
grant execute on function submit_page_lead(uuid, text, text, text, date, text, boolean, text, boolean, uuid, text, text, double precision, double precision)
  to service_role;

-- Vendor: unlock ($1, or locked until a reload) or pass (free) on an out-of-area lead.
create function decide_out_of_area_lead(p_lead uuid, p_unlock boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  l vendor_leads;
begin
  select * into l from vendor_leads where id = p_lead and vendor_id = auth.uid();
  if l.id is null then
    raise exception 'lead not found' using errcode = '42501';
  end if;
  if l.status <> 'out_of_area' then
    return l.status;  -- already decided (double tap)
  end if;
  if not coalesce(p_unlock, false) then
    update vendor_leads set status = 'passed', decided_at = now() where id = p_lead;
    return 'passed';
  end if;
  -- From here it's an ordinary lead: charged now, or locked until the balance covers it.
  update vendor_leads set status = 'locked', decided_at = now() where id = p_lead;
  return charge_page_lead(p_lead);
end $$;
revoke execute on function decide_out_of_area_lead(uuid, boolean) from public, anon;
grant execute on function decide_out_of_area_lead(uuid, boolean) to authenticated;

-- Contacted / Converted / Spam: not for leads the vendor hasn't taken.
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

-- Vendor's Leads list: contact details hidden until the lead is paid for (locked) or while the
-- vendor hasn't taken it (out_of_area, passed). Now with where the wedding is and how far.
drop function vendor_page_leads(int);
create function vendor_page_leads(p_limit int default 50)
returns table (id uuid, status text, created_at timestamptz, wedding_date date, need text,
               name text, email text, phone text, fee_cents int, charged_at timestamptz,
               thread_id uuid, couple_signed_up boolean,
               location_label text, distance_miles numeric, in_area boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.status, l.created_at, l.wedding_date, l.need,
         case when l.status in ('locked', 'out_of_area', 'passed') then null else l.name end,
         case when l.status in ('locked', 'out_of_area', 'passed') then null else l.email end,
         case when l.status in ('locked', 'out_of_area', 'passed') then null else l.phone end,
         l.fee_cents, l.charged_at, s.thread_id, l.couple_user_id is not null,
         l.location_label, l.distance_miles, l.in_area
    from vendor_leads l join vendor_chat_sessions s on s.id = l.session_id
   where l.vendor_id = auth.uid()
   order by l.created_at desc
   limit least(greatest(p_limit, 1), 200);
$$;
revoke execute on function vendor_page_leads(int) from public, anon;
grant execute on function vendor_page_leads(int) to authenticated;

create or replace function vendor_page_lead_transcript(p_lead uuid)
returns table (role text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.role, m.body, m.created_at
    from vendor_leads l join vendor_chat_messages m on m.session_id = l.session_id
   where l.id = p_lead and l.vendor_id = auth.uid() and l.status not in ('locked', 'out_of_area', 'passed')
   order by m.id;
$$;

-- Escalations: "Pass" on an out-of-area lead (free; the thread is declined silently).
alter table escalations drop constraint escalations_resolution_check;
alter table escalations add constraint escalations_resolution_check
  check (resolution in ('approved', 'edited', 'guided', 'rejected', 'taken_over', 'passed'));
