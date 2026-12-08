-- Venue page (venue-page-spec.md): everything about the couple's venue beyond where it is.
-- The venue's name, address, place and point stay on couple_projects (venue, venue_place_id,
-- venue_address, venue_point), which Our Wedding already reads and writes, so the two pages
-- always show the same venue. This table only holds the extra details. Additive only.
create table if not exists couple_venue_details (
  project_id uuid primary key references couple_projects on delete cascade,
  status text not null default 'not_booked' check (status in ('not_booked', 'considering', 'booked')),
  contact_name text check (char_length(contact_name) <= 120),
  contact_phone text check (char_length(contact_phone) <= 40),
  contact_email text check (char_length(contact_email) <= 254),
  website text check (char_length(website) <= 500),
  -- Whole US dollars, like budget_items and couple_projects.budget_total. For the couple's records only.
  total_usd int check (total_usd between 0 and 10000000),
  deposit_usd int check (deposit_usd between 0 and 10000000),
  balance_due_on date,
  capacity int check (capacity between 1 and 5000),
  setting text check (setting in ('indoor', 'outdoor', 'both')),
  rain_plan text check (char_length(rain_plan) <= 1000),
  access_time time,  -- earliest vendor load-in
  end_time time,     -- end of the event / curfew
  -- { outside_catering, outside_alcohol, open_flames, preferred_vendors_only }: true / false / null (not sure)
  rules jsonb not null default '{}'::jsonb check (jsonb_typeof(rules) = 'object'),
  -- Ceremony at a different place (optional). Distance checks keep using the main venue.
  ceremony_place_id text check (char_length(ceremony_place_id) <= 300),
  ceremony_name text check (char_length(ceremony_name) <= 200),
  ceremony_address text check (char_length(ceremony_address) <= 300),
  notes text check (char_length(notes) <= 2000),
  updated_at timestamptz not null default now(),
  constraint couple_venue_details_deposit check (deposit_usd is null or total_usd is null or deposit_usd <= total_usd)
);

alter table couple_venue_details enable row level security;
revoke all on couple_venue_details from anon;
-- Owner and partner both edit (owns_project covers members). Vendors have no access.
create policy "couple manages own venue details" on couple_venue_details for all to authenticated
  using (owns_project(project_id))
  with check (owns_project(project_id));

-- Partner join: a wedding with saved venue details is not "empty" (same rule as budget lines).
create or replace function couple_project_is_empty(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from threads where project_id = p)
     and not exists (select 1 from guest_households where project_id = p)
     and not exists (select 1 from couple_addons where project_id = p)
     and not exists (select 1 from couple_payments where project_id = p)
     and not exists (select 1 from budget_items where project_id = p)
     and not exists (select 1 from timeline_events where project_id = p)
     and not exists (select 1 from documents where project_id = p)
     and not exists (select 1 from wedding_sites where project_id = p)
     and not exists (select 1 from registry_items where project_id = p)
     and not exists (select 1 from checklist_items where project_id = p and status = 'done')
     and not exists (select 1 from couple_venue_details where project_id = p);
$$;
revoke execute on function couple_project_is_empty(uuid) from public, anon, authenticated;
