-- Direct requests, step 1: tables, pricing keys, RLS and RPCs.
-- Spec: client-direct-request-spec.md (Knotly project docs).
--
-- A couple asks ONE vendor with their own terms (hours, offer, package, details). The vendor
-- Accepts (charged the request fee, they connect), asks a question, sends a custom package (the fee
-- is held until the couple decides), or Declines with a reason. Without terms the couple uses the
-- existing estimate path instead (the app routes it; create_direct_request refuses a request with
-- no terms).
--
-- Additive. Changes to existing objects:
--   * pricing_config: new keys (fees and limits, Admin → Pricing).
--   * vendor_usage / wallet_transactions kind lists gain 'direct_request'; wallet_transactions gets
--     direct_request_id.
--   * threads.origin gains 'request' (the thread made when a direct request connects).
--   * wallet_held() also counts custom-package holds (direct_request_holds).
--   * thread_messaging_open(), thread_vendor_contact(), couple_sees_thread() and the threads select
--     policy treat a thread with an accepted direct request as connected.
--   * charge_estimate_view(): opening an estimate is free when the pair already connected through a
--     direct request (charged once per couple–vendor pair).
-- project_needs.estimate_cap is kept (not renamed) and is now the couple's per-category cap for
-- estimates AND direct requests together.
-- Amounts: fees in cents (pricing_config); offers and package prices in whole USD, like
-- vendor_packages.price and project_needs.budget.

-- 1. Pricing keys --------------------------------------------------------------------------------
alter table pricing_config
  add column if not exists direct_request_fee_cents int not null default 199 check (direct_request_fee_cents >= 0),
  add column if not exists direct_request_expiry_hours int not null default 72 check (direct_request_expiry_hours between 1 and 720),
  add column if not exists direct_request_msg_limit int not null default 3 check (direct_request_msg_limit between 0 and 20),
  add column if not exists direct_request_max_reoffers int not null default 2 check (direct_request_max_reoffers between 0 and 10),
  add column if not exists default_request_cap int not null default 5 check (default_request_cap between 1 and 50),
  add column if not exists low_offer_threshold_pct int not null default 70 check (low_offer_threshold_pct between 1 and 100),
  add column if not exists market_price_min_sample int not null default 5 check (market_price_min_sample between 1 and 100);

comment on column pricing_config.direct_request_fee_cents is 'Request fee: charged when a vendor accepts a direct request, or the couple accepts their custom package.';
comment on column pricing_config.default_request_cap is 'Starting per-category cap (estimates + direct requests together); couples can change it.';

-- 2. Ledger kinds ------------------------------------------------------------------------------------
alter table vendor_usage drop constraint vendor_usage_kind_check;
alter table vendor_usage add constraint vendor_usage_kind_check
  check (kind in ('estimate_view', 'sms', 'page_lead', 'direct_request'));

alter table wallet_transactions drop constraint wallet_transactions_kind_check;
alter table wallet_transactions add constraint wallet_transactions_kind_check
  check (kind in ('topup', 'estimate_view', 'sms', 'refund', 'adjust', 'promo', 'lead_credit', 'page_lead', 'ai_usage', 'direct_request'));

alter table threads drop constraint threads_origin_check;
alter table threads add constraint threads_origin_check check (origin in ('inquiry', 'post', 'request'));

-- 3. Tables -------------------------------------------------------------------------------------------
create table direct_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references couple_projects on delete cascade,
  created_by uuid references profiles on delete set null,
  couple_first_name text check (char_length(couple_first_name) <= 80),   -- shown to the vendor before connecting
  vendor_id uuid not null references vendors on delete cascade,
  category text not null references vendor_categories (slug),
  event_date date not null,
  venue text check (char_length(venue) <= 200),
  venue_place_id text check (char_length(venue_place_id) <= 300),
  metro_slug text references metros on delete set null,
  guest_count int check (guest_count between 0 and 5000),
  package_id uuid references vendor_packages on delete set null,
  hours numeric(4, 1) check (hours > 0 and hours <= 24),
  offer int check (offer > 0 and offer <= 1000000),                       -- whole USD
  details text check (char_length(details) <= 1000),                      -- contact details removed
  status text not null default 'sent'
    check (status in ('sent', 'clarifying', 'proposed', 'accepted', 'declined', 'withdrawn', 'expired')),
  fee_cents int not null check (fee_cents >= 0),                          -- copied from vendor_pricing() when sent
  expires_at timestamptz not null,
  last_activity_at timestamptz not null default now(),
  connected_at timestamptz,
  charged_cents int,                                                      -- what connecting actually cost (0 = free)
  wallet_txn_id bigint references wallet_transactions on delete set null,
  thread_id uuid references threads on delete set null,
  accepted_proposal_id uuid,                                              -- fk added below
  decline_reason text check (decline_reason in ('date_booked', 'price', 'outside_area', 'not_a_fit', 'other')),
  decline_note text check (char_length(decline_note) <= 500),
  declined_at timestamptz,
  reoffer_of uuid references direct_requests on delete set null,          -- the original request
  reoffer_number int not null default 0 check (reoffer_number between 0 and 10),
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (hours is not null or offer is not null or package_id is not null),  -- terms, else it's an estimate request
  check ((status = 'accepted') = (connected_at is not null)),
  check (status <> 'declined' or decline_reason is not null),
  check (decline_reason <> 'other' or decline_note is not null),
  check ((reoffer_of is null) = (reoffer_number = 0))
);
create unique index direct_requests_one_open on direct_requests (project_id, vendor_id)
  where status in ('sent', 'clarifying', 'proposed');
create index direct_requests_vendor on direct_requests (vendor_id, status, created_at desc);
create index direct_requests_project on direct_requests (project_id, category, status);
create index direct_requests_open_expiry on direct_requests (expires_at) where status in ('sent', 'clarifying', 'proposed');

create table direct_request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references direct_requests on delete cascade,
  sender text not null check (sender in ('couple', 'vendor', 'system')),
  author_id uuid references profiles on delete set null,
  body text not null check (char_length(body) between 1 and 1000),       -- contact details removed
  created_at timestamptz not null default now()
);
create index on direct_request_messages (request_id, created_at);

create table direct_request_proposals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references direct_requests on delete cascade,
  vendor_id uuid not null references vendors on delete cascade,
  price int not null check (price > 0 and price <= 1000000),              -- whole USD
  hours numeric(4, 1) check (hours > 0 and hours <= 24),
  deliverables jsonb not null default '[]' check (jsonb_typeof(deliverables) = 'array'),
  addons jsonb not null default '[]' check (jsonb_typeof(addons) = 'array'),
  valid_until date not null,
  status text not null default 'live'
    check (status in ('live', 'accepted', 'declined', 'replaced', 'expired', 'withdrawn')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check ((status = 'live') = (resolved_at is null))
);
create unique index direct_request_one_live_proposal on direct_request_proposals (request_id) where status = 'live';

alter table direct_requests add constraint direct_requests_accepted_proposal_fkey
  foreign key (accepted_proposal_id) references direct_request_proposals on delete set null;

-- The request fee set aside while a custom package waits for the couple (like wallet_holds for
-- estimates). Counted by wallet_held().
create table direct_request_holds (
  proposal_id uuid primary key references direct_request_proposals on delete cascade,
  vendor_id uuid not null references vendors on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  status text not null default 'held' check (status in ('held', 'captured', 'released')),
  release_reason text check (release_reason in ('declined', 'replaced', 'withdrawn', 'expired', 'free', 'admin')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check ((status = 'held') = (resolved_at is null)),
  check ((status = 'released') = (release_reason is not null))
);
create index on direct_request_holds (vendor_id) where status = 'held';

alter table wallet_transactions add column direct_request_id uuid references direct_requests on delete set null;
create unique index wallet_one_request_credit on wallet_transactions (direct_request_id)
  where kind = 'lead_credit' and direct_request_id is not null;

-- Market prices: medians of published, non-test vendors' active packages, refreshed nightly.
-- metro_slug null = all metros. Written only by refresh_market_prices().
create table market_prices (
  category text not null references vendor_categories (slug) on delete cascade,
  metro_slug text references metros on delete cascade,
  median_price int,                -- whole USD
  median_per_hour numeric(10, 2),  -- whole USD per hour, from packages with hours
  sample_size int not null default 0,
  updated_at timestamptz not null default now()
);
create unique index market_prices_key on market_prices (category, coalesce(metro_slug, ''));

-- 4. RLS ----------------------------------------------------------------------------------------------
alter table direct_requests enable row level security;
alter table direct_request_messages enable row level security;
alter table direct_request_proposals enable row level security;
alter table direct_request_holds enable row level security;
alter table market_prices enable row level security;

-- Reads only; every write goes through the functions below.
create policy "couple or vendor reads request" on direct_requests for select to authenticated
  using (vendor_id = auth.uid() or owns_project(project_id));

create policy "couple or vendor reads request messages" on direct_request_messages for select to authenticated
  using (exists (select 1 from direct_requests r
                  where r.id = request_id and (r.vendor_id = auth.uid() or owns_project(r.project_id))));

create policy "couple or vendor reads proposals" on direct_request_proposals for select to authenticated
  using (vendor_id = auth.uid()
         or exists (select 1 from direct_requests r where r.id = request_id and owns_project(r.project_id)));

create policy "vendor reads own request holds" on direct_request_holds for select to authenticated
  using (vendor_id = auth.uid());

create policy "market prices public" on market_prices for select using (true);

-- 5. Helpers ------------------------------------------------------------------------------------------

-- Remove contact details from text written before a couple and vendor connect: emails, links and
-- bare domains, phone numbers, @handles. Server-side, on save.
create function redact_contact(p text) returns text
language sql immutable set search_path = public as $$
  select case when p is null then null else
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(p,
              '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[contact details hidden until you connect]', 'g'),
            '(https?://|www\.)[^[:space:]]+', '[contact details hidden until you connect]', 'gi'),
          '\m[A-Za-z0-9-]+\.(com|net|org|co|io|us|me|info|biz|app|site|studio|photo|photography|xyz)\M(/[^[:space:]]*)?',
          '[contact details hidden until you connect]', 'gi'),
        '(\+?1[[:space:].-]?)?\(?[0-9]{3}\)?[[:space:].-]?[0-9]{3}[[:space:].-]?[0-9]{4}', '[contact details hidden until you connect]', 'g'),
      '(^|[[:space:](])@[A-Za-z0-9_.]{2,}', '\1[contact details hidden until you connect]', 'g')
  end;
$$;
grant execute on function redact_contact(text) to authenticated, service_role;

create function clean_text(p text, p_max int) returns text
language sql immutable set search_path = public as $$
  select nullif(left(redact_contact(trim(coalesce(p, ''))), p_max), '');
$$;

-- Custom-package holds count against the available balance, like estimate holds.
create or replace function wallet_held(v uuid) returns int
language sql stable set search_path = public as $$
  select (coalesce((select sum(amount_cents) from wallet_holds where vendor_id = v and status = 'held'), 0)
        + coalesce((select sum(amount_cents) from direct_request_holds where vendor_id = v and status = 'held'), 0))::int;
$$;

-- A thread is connected through a direct request once the request was accepted.
create function thread_request_connected(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from direct_requests r where r.thread_id = t and r.status = 'accepted');
$$;
revoke execute on function thread_request_connected(uuid) from public, anon;
grant execute on function thread_request_connected(uuid) to authenticated, service_role;

-- Already connected (so connecting again is free): an opened estimate on their thread, an accepted
-- direct request, or a page lead the vendor paid for in the last 30 days from someone on this wedding.
create function pair_connected(p_project uuid, p_vendor uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from threads th where th.project_id = p_project and th.vendor_id = p_vendor
                    and thread_estimate_opened(th.id))
      or exists (select 1 from direct_requests r where r.project_id = p_project and r.vendor_id = p_vendor
                    and r.status = 'accepted')
      or exists (select 1 from vendor_leads l
                  where l.vendor_id = p_vendor
                    and l.couple_user_id in (select user_id from couple_project_members where project_id = p_project)
                    and l.fee_cents > 0 and l.charged_at > now() - interval '30 days'
                    and not exists (select 1 from wallet_transactions c where c.kind = 'lead_credit' and c.lead_id = l.id));
$$;
revoke execute on function pair_connected(uuid, uuid) from public, anon, authenticated;

-- The couple's cap for a category: project_needs.estimate_cap, else Admin → Pricing default.
create function request_cap(p_project uuid, p_category text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select estimate_cap from project_needs where project_id = p_project and category = p_category),
    (select default_request_cap from pricing_config where metro_slug is null limit 1),
    5);
$$;

-- Slots in use for a category: vendors with an open direct request or a live estimate (one per vendor).
create function request_slots_used(p_project uuid, p_category text) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct vendor_id)::int from (
    select r.vendor_id from direct_requests r
     where r.project_id = p_project and r.category = p_category
       and r.status in ('sent', 'clarifying', 'proposed', 'accepted')
    union
    select th.vendor_id from threads th join quotes q on q.thread_id = th.id
     where th.project_id = p_project and coalesce(th.category, (select category from vendors where id = th.vendor_id)) = p_category
       and q.status in ('sent', 'accepted')
  ) x;
$$;
revoke execute on function request_cap(uuid, text) from public, anon;
revoke execute on function request_slots_used(uuid, text) from public, anon;
grant execute on function request_cap(uuid, text), request_slots_used(uuid, text) to authenticated, service_role;

-- Release a custom package's hold (if it has one still held).
create function release_request_hold(p_proposal uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
begin
  select vendor_id into v_vendor from direct_request_holds where proposal_id = p_proposal;
  if v_vendor is null then
    return false;
  end if;
  perform lock_wallet(v_vendor);
  update direct_request_holds set status = 'released', release_reason = p_reason, resolved_at = now()
   where proposal_id = p_proposal and status = 'held';
  return found;
end $$;
revoke execute on function release_request_hold(uuid, text) from public, anon, authenticated;

-- Close the live package of a request (if any) and release its hold.
create function close_live_proposal(p_request uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  update direct_request_proposals set status = p_status, resolved_at = now()
   where request_id = p_request and status = 'live'
  returning id into v_id;
  if v_id is not null then
    perform release_request_hold(v_id, p_reason);
  end if;
end $$;
revoke execute on function close_live_proposal(uuid, text, text) from public, anon, authenticated;

-- Charge (or not) and connect. Caller holds lock_wallet(vendor) and has checked the request is open.
-- p_hold: the custom package's hold to capture (null when the vendor accepted the couple's terms).
create function connect_direct_request(p_request uuid, p_hold uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  r direct_requests;
  v_plan text;
  v_free boolean;
  v_price int;
  v_usage bigint;
  v_txn bigint;
  v_thread uuid;
  v_hold direct_request_holds;
begin
  select * into r from direct_requests where id = p_request for update;
  select plan into v_plan from vendors where id = r.vendor_id;
  v_free := v_plan <> 'payg' or pair_connected(r.project_id, r.vendor_id);

  if p_hold is not null then
    select * into v_hold from direct_request_holds where proposal_id = p_hold;
  end if;

  if v_free then
    v_price := 0;
  elsif v_hold.status = 'held' then
    v_price := v_hold.amount_cents;
  else
    v_price := r.fee_cents;
    if v_price > 0 and wallet_available(r.vendor_id) < v_price then
      raise exception 'Reload to accept this request.' using errcode = 'KN402';
    end if;
  end if;

  insert into vendor_usage (vendor_id, kind, ref_id, amount_cents)
  values (r.vendor_id, 'direct_request', p_request::text, v_price)
  on conflict (kind, ref_id) do nothing
  returning id into v_usage;
  if v_usage is null then
    raise exception 'already connected';
  end if;
  if v_price > 0 then
    insert into wallet_transactions (vendor_id, kind, amount_cents, usage_id, direct_request_id)
    values (r.vendor_id, 'direct_request', -v_price, v_usage, p_request)
    returning id into v_txn;
  end if;
  if v_hold.status = 'held' then
    if v_price > 0 then
      update direct_request_holds set status = 'captured', resolved_at = now() where proposal_id = p_hold;
    else
      perform release_request_hold(p_hold, 'free');
    end if;
  end if;

  -- One thread per couple–vendor pair: reuse a post/inquiry thread if there is one.
  insert into threads (project_id, vendor_id, origin, category)
  values (r.project_id, r.vendor_id, 'request', r.category)
  on conflict (project_id, vendor_id) do nothing
  returning id into v_thread;
  if v_thread is null then
    select id into v_thread from threads where project_id = r.project_id and vendor_id = r.vendor_id;
  end if;

  update direct_requests
     set status = 'accepted', connected_at = now(), charged_cents = v_price, wallet_txn_id = v_txn,
         thread_id = v_thread, accepted_proposal_id = p_hold, updated_at = now(), last_activity_at = now()
   where id = p_request;

  insert into messages (thread_id, sender, body, payload, status, author_id)
  values (v_thread, 'system',
          case when p_hold is null then 'Request accepted. You''re connected, so say hi!'
               else 'Custom package accepted. You''re connected, so say hi!' end,
          jsonb_build_object('type', 'direct_request_connected', 'request_id', p_request, 'proposal_id', p_hold),
          'sent', null);
  return v_price;
end $$;
revoke execute on function connect_direct_request(uuid, uuid) from public, anon, authenticated;

-- 6. Couple RPCs ----------------------------------------------------------------------------------------

-- Send a direct request to one vendor. Refuses a request without terms (use the estimate path).
-- Errors: KN403 vendor can't connect yet, KN409 cap reached, 23505 already an open request.
create function create_direct_request(
  p_vendor uuid, p_event_date date, p_venue text, p_venue_place_id text, p_guest_count int,
  p_package uuid, p_hours numeric, p_offer int, p_details text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_project uuid;
  v_metro text;
  v_vendor vendors;
  v_price pricing_config;
  v_id uuid;
begin
  select project_id into v_project from couple_project_members where user_id = v_me;
  if v_me is null or v_project is null then
    raise exception 'Set up your wedding first.' using errcode = '42501';
  end if;
  select * into v_vendor from vendors where id = p_vendor;
  if v_vendor.id is null or not v_vendor.published then
    raise exception 'vendor not found';
  end if;
  if not vendor_can_connect(p_vendor) then
    raise exception 'This vendor can''t take requests yet.' using errcode = 'KN403';
  end if;
  if p_hours is null and p_offer is null and p_package is null then
    raise exception 'Add your terms, or ask for an estimate instead.' using errcode = '22023';
  end if;
  if p_package is not null and not exists (select 1 from vendor_packages where id = p_package and vendor_id = p_vendor) then
    raise exception 'package not found';
  end if;
  if p_event_date is null or p_event_date < current_date then
    raise exception 'Pick a future wedding date.' using errcode = '22023';
  end if;
  if request_slots_used(v_project, v_vendor.category) >= request_cap(v_project, v_vendor.category) then
    raise exception 'You''ve reached your limit for this category.' using errcode = 'KN409';
  end if;

  select metro_slug into v_metro from couple_projects where id = v_project;
  v_price := vendor_pricing(p_vendor);
  insert into direct_requests (project_id, created_by, couple_first_name, vendor_id, category, event_date,
                               venue, venue_place_id, metro_slug, guest_count, package_id, hours, offer,
                               details, fee_cents, expires_at)
  values (v_project, v_me,
          nullif(split_part(trim(coalesce((select full_name from profiles where id = v_me), '')), ' ', 1), ''),
          p_vendor, v_vendor.category, p_event_date, clean_text(p_venue, 200), nullif(trim(coalesce(p_venue_place_id, '')), ''),
          coalesce(v_metro, v_vendor.metro_slug), p_guest_count, p_package, p_hours, p_offer,
          clean_text(p_details, 1000), v_price.direct_request_fee_cents,
          now() + make_interval(hours => v_price.direct_request_expiry_hours))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function create_direct_request(uuid, date, text, text, int, uuid, numeric, int, text) from public, anon;
grant execute on function create_direct_request(uuid, date, text, text, int, uuid, numeric, int, text) to authenticated;

-- After a price decline: up to direct_request_max_reoffers new offers to the same vendor, each
-- higher than the last. Takes the same slot (no cap check). Fee copied fresh.
create function reoffer_direct_request(p_request uuid, p_offer int, p_hours numeric, p_package uuid, p_details text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r direct_requests;
  v_root uuid;
  v_n int;
  v_max int;
  v_last int;
  v_price pricing_config;
  v_id uuid;
begin
  select * into r from direct_requests where id = p_request;
  if r.id is null or not owns_project(r.project_id) then
    raise exception 'not your request' using errcode = '42501';
  end if;
  if r.status <> 'declined' or r.decline_reason <> 'price' then
    raise exception 'You can send a new offer only after a decline on price.' using errcode = '22023';
  end if;
  v_root := coalesce(r.reoffer_of, r.id);
  -- Only from the latest request in the chain.
  if exists (select 1 from direct_requests x where coalesce(x.reoffer_of, x.id) = v_root and x.reoffer_number > r.reoffer_number) then
    raise exception 'A newer offer already exists.' using errcode = '22023';
  end if;
  v_price := vendor_pricing(r.vendor_id);
  v_max := v_price.direct_request_max_reoffers;
  select count(*) into v_n from direct_requests where reoffer_of = v_root;
  if v_n >= v_max then
    raise exception 'No new offers left for this vendor.' using errcode = 'KN409';
  end if;
  if not vendor_can_connect(r.vendor_id) then
    raise exception 'This vendor can''t take requests yet.' using errcode = 'KN403';
  end if;
  v_last := r.offer;
  if p_offer is null or (v_last is not null and p_offer <= v_last) then
    raise exception 'Your new offer needs to be higher than the last one.' using errcode = '22023';
  end if;
  if p_package is not null and not exists (select 1 from vendor_packages where id = p_package and vendor_id = r.vendor_id) then
    raise exception 'package not found';
  end if;

  insert into direct_requests (project_id, created_by, couple_first_name, vendor_id, category, event_date,
                               venue, venue_place_id, metro_slug, guest_count, package_id, hours, offer,
                               details, fee_cents, expires_at, reoffer_of, reoffer_number)
  values (r.project_id, auth.uid(), r.couple_first_name, r.vendor_id, r.category, r.event_date,
          r.venue, r.venue_place_id, r.metro_slug, r.guest_count,
          coalesce(p_package, r.package_id), coalesce(p_hours, r.hours), p_offer,
          coalesce(clean_text(p_details, 1000), r.details), v_price.direct_request_fee_cents,
          now() + make_interval(hours => v_price.direct_request_expiry_hours), v_root, v_n + 1)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function reoffer_direct_request(uuid, int, numeric, uuid, text) from public, anon;
grant execute on function reoffer_direct_request(uuid, int, numeric, uuid, text) to authenticated;

create function withdraw_direct_request(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r direct_requests;
begin
  select * into r from direct_requests where id = p_request for update;
  if r.id is null or not owns_project(r.project_id) then
    raise exception 'not your request' using errcode = '42501';
  end if;
  if r.status not in ('sent', 'clarifying', 'proposed') then
    raise exception 'This request is already closed.' using errcode = '22023';
  end if;
  perform close_live_proposal(p_request, 'withdrawn', 'withdrawn');
  update direct_requests set status = 'withdrawn', updated_at = now(), last_activity_at = now() where id = p_request;
end $$;
revoke execute on function withdraw_direct_request(uuid) from public, anon;
grant execute on function withdraw_direct_request(uuid) to authenticated;

-- Accept or decline the vendor's custom package. Accept captures the hold and connects.
create function respond_to_proposal(p_proposal uuid, p_accept boolean) returns int
language plpgsql security definer set search_path = public as $$
declare
  p direct_request_proposals;
  r direct_requests;
  v_charged int;
begin
  select * into p from direct_request_proposals where id = p_proposal;
  select * into r from direct_requests where id = p.request_id for update;
  if r.id is null or not owns_project(r.project_id) then
    raise exception 'not your request' using errcode = '42501';
  end if;
  if p.status <> 'live' or r.status <> 'proposed' then
    raise exception 'This package is no longer available.' using errcode = '22023';
  end if;
  if p.valid_until < current_date then
    raise exception 'This package has expired.' using errcode = '22023';
  end if;

  perform lock_wallet(r.vendor_id);
  if not p_accept then
    update direct_request_proposals set status = 'declined', resolved_at = now() where id = p_proposal;
    perform release_request_hold(p_proposal, 'declined');
    update direct_requests set status = 'clarifying', updated_at = now(), last_activity_at = now() where id = r.id;
    return 0;
  end if;

  update direct_request_proposals set status = 'accepted', resolved_at = now() where id = p_proposal;
  v_charged := connect_direct_request(r.id, p_proposal);
  return v_charged;
end $$;
revoke execute on function respond_to_proposal(uuid, boolean) from public, anon;
grant execute on function respond_to_proposal(uuid, boolean) to authenticated;

-- 7. Vendor RPCs ----------------------------------------------------------------------------------------

-- Accept the couple's terms: charged the request fee (free when already connected or on a plan).
-- Returns the amount charged. KN402 = not enough available balance.
create function accept_direct_request(p_request uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  r direct_requests;
begin
  select * into r from direct_requests where id = p_request;
  if r.id is null or r.vendor_id is distinct from auth.uid() then
    raise exception 'not your request' using errcode = '42501';
  end if;
  if not vendor_can_connect(r.vendor_id) then
    raise exception 'Finish verification to answer couples.' using errcode = 'KN403';
  end if;
  perform lock_wallet(r.vendor_id);
  select * into r from direct_requests where id = p_request for update;
  if r.status not in ('sent', 'clarifying', 'proposed') or r.expires_at < now() and r.status = 'sent' then
    raise exception 'This request is no longer open.' using errcode = '22023';
  end if;
  -- Accepting the couple's own terms replaces any package the vendor had sent.
  perform close_live_proposal(p_request, 'withdrawn', 'withdrawn');
  return connect_direct_request(p_request, null);
end $$;
revoke execute on function accept_direct_request(uuid) from public, anon;
grant execute on function accept_direct_request(uuid) to authenticated;

-- A question or reply before connecting. Up to direct_request_msg_limit per side.
create function send_request_message(p_request uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r direct_requests;
  v_side text;
  v_limit int;
  v_body text := clean_text(p_body, 500);
  v_id uuid;
begin
  select * into r from direct_requests where id = p_request for update;
  if r.id is null then
    raise exception 'not your request' using errcode = '42501';
  elsif r.vendor_id = auth.uid() then
    v_side := 'vendor';
  elsif owns_project(r.project_id) then
    v_side := 'couple';
  else
    raise exception 'not your request' using errcode = '42501';
  end if;
  if r.status not in ('sent', 'clarifying', 'proposed') then
    raise exception 'This request is closed.' using errcode = '22023';
  end if;
  if v_side = 'vendor' and not vendor_can_connect(r.vendor_id) then
    raise exception 'Finish verification to answer couples.' using errcode = 'KN403';
  end if;
  if v_body is null then
    raise exception 'Write a message.' using errcode = '22023';
  end if;
  v_limit := (vendor_pricing(r.vendor_id)).direct_request_msg_limit;
  if (select count(*) from direct_request_messages where request_id = p_request and sender = v_side) >= v_limit then
    raise exception 'Message limit reached. Accept, send a package or decline to continue.' using errcode = 'KN409';
  end if;
  insert into direct_request_messages (request_id, sender, author_id, body)
  values (p_request, v_side, auth.uid(), v_body)
  returning id into v_id;
  update direct_requests
     set status = case when status = 'sent' then 'clarifying' else status end,
         updated_at = now(), last_activity_at = now()
   where id = p_request;
  return v_id;
end $$;
revoke execute on function send_request_message(uuid, text) from public, anon;
grant execute on function send_request_message(uuid, text) to authenticated;

-- Send a custom package. Holds the request fee until the couple decides (none when free).
-- Replaces a live package (its hold is released). KN402 = not enough available balance.
create function send_request_proposal(
  p_request uuid, p_price int, p_hours numeric, p_deliverables jsonb, p_addons jsonb, p_valid_until date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r direct_requests;
  v_plan text;
  v_items jsonb;
  v_addons jsonb;
  v_id uuid;
begin
  select * into r from direct_requests where id = p_request;
  if r.id is null or r.vendor_id is distinct from auth.uid() then
    raise exception 'not your request' using errcode = '42501';
  end if;
  if not vendor_can_connect(r.vendor_id) then
    raise exception 'Finish verification to answer couples.' using errcode = 'KN403';
  end if;
  if p_valid_until is null or p_valid_until < current_date or p_valid_until > current_date + 60 then
    raise exception 'Valid-until must be within the next 60 days.' using errcode = '22023';
  end if;
  -- Deliverables and add-ons: lists of short strings, contact details removed.
  select coalesce(jsonb_agg(clean_text(x, 200)) filter (where clean_text(x, 200) is not null), '[]')
    into v_items from jsonb_array_elements_text(coalesce(p_deliverables, '[]')) x;
  select coalesce(jsonb_agg(clean_text(x, 200)) filter (where clean_text(x, 200) is not null), '[]')
    into v_addons from jsonb_array_elements_text(coalesce(p_addons, '[]')) x;
  if jsonb_array_length(v_items) > 30 or jsonb_array_length(v_addons) > 15 then
    raise exception 'Too many items.' using errcode = '22023';
  end if;

  perform lock_wallet(r.vendor_id);
  select * into r from direct_requests where id = p_request for update;
  if r.status not in ('sent', 'clarifying', 'proposed') or (r.status = 'sent' and r.expires_at < now()) then
    raise exception 'This request is no longer open.' using errcode = '22023';
  end if;
  perform close_live_proposal(p_request, 'replaced', 'replaced');

  select plan into v_plan from vendors where id = r.vendor_id;
  insert into direct_request_proposals (request_id, vendor_id, price, hours, deliverables, addons, valid_until)
  values (p_request, r.vendor_id, p_price, p_hours, v_items, v_addons, p_valid_until)
  returning id into v_id;

  if v_plan = 'payg' and r.fee_cents > 0 and not pair_connected(r.project_id, r.vendor_id) then
    if wallet_available(r.vendor_id) < r.fee_cents then
      raise exception 'Reload to send a package.' using errcode = 'KN402';
    end if;
    insert into direct_request_holds (proposal_id, vendor_id, amount_cents) values (v_id, r.vendor_id, r.fee_cents);
  end if;

  update direct_requests set status = 'proposed', updated_at = now(), last_activity_at = now() where id = p_request;
  return v_id;
end $$;
revoke execute on function send_request_proposal(uuid, int, numeric, jsonb, jsonb, date) from public, anon;
grant execute on function send_request_proposal(uuid, int, numeric, jsonb, jsonb, date) to authenticated;

-- Decline with a reason (shown to the couple). 'other' needs a note. Free.
create function decline_direct_request(p_request uuid, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r direct_requests;
  v_note text := clean_text(p_note, 500);
begin
  select * into r from direct_requests where id = p_request for update;
  if r.id is null or r.vendor_id is distinct from auth.uid() then
    raise exception 'not your request' using errcode = '42501';
  end if;
  if r.status not in ('sent', 'clarifying', 'proposed') then
    raise exception 'This request is already closed.' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('date_booked', 'price', 'outside_area', 'not_a_fit', 'other') then
    raise exception 'Pick a reason.' using errcode = '22023';
  end if;
  if p_reason = 'other' and v_note is null then
    raise exception 'Add a short note.' using errcode = '22023';
  end if;
  perform close_live_proposal(p_request, 'withdrawn', 'declined');
  update direct_requests
     set status = 'declined', decline_reason = p_reason, decline_note = v_note, declined_at = now(),
         updated_at = now(), last_activity_at = now()
   where id = p_request;
end $$;
revoke execute on function decline_direct_request(uuid, text, text) from public, anon;
grant execute on function decline_direct_request(uuid, text, text) to authenticated;

-- 8. Market prices and the low-offer check --------------------------------------------------------------

-- Nightly. Per category and metro, and per category across all metros.
create function refresh_market_prices() returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  delete from market_prices;
  insert into market_prices (category, metro_slug, median_price, median_per_hour, sample_size)
  select v.category, s.metro_slug,
         percentile_cont(0.5) within group (order by vp.price)::int,
         (percentile_cont(0.5) within group (order by vp.price / vp.hours) filter (where vp.hours > 0))::numeric(10, 2),
         count(distinct v.id)::int
    from vendors v
    join vendor_packages vp on vp.vendor_id = v.id and coalesce(vp.active, true) and vp.price > 0
    cross join lateral (values (v.metro_slug), (null::text)) s(metro_slug)
   where v.published and not coalesce(v.is_test, false) and v.category is not null
     and (s.metro_slug is null or v.metro_slug is not null)
   group by v.category, s.metro_slug;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function refresh_market_prices() from public, anon, authenticated;
grant execute on function refresh_market_prices() to service_role;

-- What the request form (and the vendor's card) shows. source: metro | all | vendor | none.
-- market_price is for the given hours when per-hour data exists. Advice only.
create function offer_check(p_vendor uuid, p_metro text, p_hours numeric, p_offer int)
returns table (market_price int, source text, vendor_from int, warn boolean, threshold_pct int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_cat text;
  v_min_sample int;
  v_pct int;
  v_from int;
  m market_prices;
  v_market int;
  v_source text := 'none';
begin
  select category into v_cat from vendors where id = p_vendor;
  select pc.market_price_min_sample, pc.low_offer_threshold_pct into v_min_sample, v_pct
    from vendor_pricing(p_vendor) pc;
  select min(price)::int into v_from from vendor_packages
   where vendor_id = p_vendor and coalesce(active, true) and price > 0;

  select * into m from market_prices where category = v_cat and metro_slug = p_metro and sample_size >= v_min_sample;
  if m.category is not null then
    v_source := 'metro';
  else
    select * into m from market_prices where category = v_cat and metro_slug is null and sample_size >= v_min_sample;
    if m.category is not null then
      v_source := 'all';
    end if;
  end if;

  if v_source <> 'none' then
    v_market := case when p_hours is not null and m.median_per_hour is not null
                     then round(m.median_per_hour * p_hours)::int
                     else m.median_price end;
  elsif v_from is not null then
    v_source := 'vendor';
    v_market := v_from;
  end if;

  market_price := v_market;
  source := v_source;
  vendor_from := v_from;
  threshold_pct := v_pct;
  warn := p_offer is not null and v_market is not null and p_offer * 100 < v_market * v_pct;
  return next;
end $$;
revoke execute on function offer_check(uuid, text, numeric, int) from public, anon;
grant execute on function offer_check(uuid, text, numeric, int) to authenticated, service_role;

-- 9. Expiry ----------------------------------------------------------------------------------------------
-- Hourly. 'sent' requests past expires_at expire. Live packages past valid_until expire (hold
-- released, request back to 'clarifying'). Conversations idle 14 days, or past the wedding date,
-- expire too. Returns the ids of requests that expired (the app tells the couple).
create function expire_direct_requests() returns setof uuid
language plpgsql security definer set search_path = public as $$
declare
  p record;
begin
  for p in select id, request_id from direct_request_proposals where status = 'live' and valid_until < current_date loop
    update direct_request_proposals set status = 'expired', resolved_at = now() where id = p.id;
    perform release_request_hold(p.id, 'expired');
    update direct_requests set status = 'clarifying', updated_at = now(), last_activity_at = now()
     where id = p.request_id and status = 'proposed';
  end loop;

  return query
  with gone as (
    select id from direct_requests
     where (status = 'sent' and expires_at < now())
        or (status in ('clarifying', 'proposed') and (last_activity_at < now() - interval '14 days' or event_date < current_date))
     for update
  )
  update direct_requests r set status = 'expired', updated_at = now()
    from gone where r.id = gone.id
  returning r.id;

  -- Any hold left on an expired request's package.
  perform close_live_proposal(r.id, 'expired', 'expired')
     from direct_requests r
    where r.status = 'expired' and exists (select 1 from direct_request_proposals x where x.request_id = r.id and x.status = 'live');
end $$;
revoke execute on function expire_direct_requests() from public, anon, authenticated;
grant execute on function expire_direct_requests() to service_role;

-- 10. Connected threads ------------------------------------------------------------------------------------
create or replace function thread_messaging_open(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from threads th
     where th.id = t
       and (owns_thread(th.id) or th.vendor_id = auth.uid() or auth.role() = 'service_role')
       and (th.origin = 'inquiry' or thread_estimate_opened(th.id) or thread_request_connected(th.id))
  );
$$;

create or replace function thread_vendor_contact(t uuid)
returns table (vendor_id uuid, business_name text, phone text, email text, website text, instagram text)
language sql stable security definer set search_path = public as $$
  select v.id, v.business_name, v.phone, p.email, v.website, v.instagram
    from threads th
    join vendors v on v.id = th.vendor_id
    join profiles p on p.id = v.id
   where th.id = t
     and (th.vendor_id = auth.uid()
          or (owns_thread(th.id) and (thread_estimate_opened(th.id) or thread_request_connected(th.id))));
$$;

create or replace function couple_sees_thread(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from threads th
     where th.id = t and owns_project(th.project_id)
       and (th.origin = 'inquiry' or vendor_replied(th.id) or thread_request_connected(th.id))
  );
$$;

drop policy "couple or vendor sees thread" on threads;
create policy "couple or vendor sees thread" on threads for select
  using (vendor_id = auth.uid()
         or (owns_project(project_id) and (origin = 'inquiry' or vendor_replied(id) or thread_request_connected(id))));

-- Opening an estimate is free once the pair connected through a direct request.
create or replace function charge_estimate_view(p_quote uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
  v_plan text;
  v_project uuid;
  v_price int;
  v_hold wallet_holds;
  v_usage bigint;
begin
  select t.vendor_id, v.plan, t.project_id into v_vendor, v_plan, v_project
    from quotes q join threads t on t.id = q.thread_id join vendors v on v.id = t.vendor_id
   where q.id = p_quote;
  if v_vendor is null then
    raise exception 'quote not found';
  end if;

  update quotes set first_viewed_at = now() where id = p_quote and first_viewed_at is null;
  perform lock_wallet(v_vendor);

  select * into v_hold from wallet_holds where quote_id = p_quote;
  if v_plan <> 'payg' then
    v_price := 0;
  elsif v_hold.status = 'captured' then
    return;                                    -- already charged
  elsif exists (select 1 from vendor_leads l
                 where l.vendor_id = v_vendor
                   and l.couple_user_id in (select user_id from couple_project_members where project_id = v_project)
                   and l.fee_cents > 0 and l.charged_at > now() - interval '30 days'
                   and not exists (select 1 from wallet_transactions c
                                    where c.kind = 'lead_credit' and c.lead_id = l.id)) then
    v_price := 0;                              -- they already paid for this couple's page lead
  elsif exists (select 1 from direct_requests r
                 where r.project_id = v_project and r.vendor_id = v_vendor and r.status = 'accepted') then
    v_price := 0;                              -- already connected through a direct request
  elsif v_hold.status = 'held' then
    v_price := v_hold.amount_cents;
  else
    v_price := coalesce((select lead_fee_cents from quotes where id = p_quote),
                        (vendor_pricing(v_vendor)).lead_fee_cents);
    if wallet_available(v_vendor) < v_price then
      v_price := 0;                            -- no hold and no funds: this lead is free
    end if;
  end if;

  insert into vendor_usage (vendor_id, kind, ref_id, amount_cents)
  values (v_vendor, 'estimate_view', p_quote::text, v_price)
  on conflict (kind, ref_id) do nothing
  returning id into v_usage;
  if v_usage is null then
    return;                                    -- already recorded
  end if;

  if v_price > 0 then
    insert into wallet_transactions (vendor_id, kind, amount_cents, usage_id, quote_id)
    values (v_vendor, 'estimate_view', -v_price, v_usage, p_quote);
  end if;
  if v_hold.status = 'held' then
    update wallet_holds set status = 'captured', resolved_at = now() where quote_id = p_quote;
  end if;
end $$;
