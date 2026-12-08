-- Wedding Party (couple dashboard): bridesmaids, groomsmen and the rest of the party. Free.
-- Positions and sides follow the knotly.love reference. Additive only.
create table if not exists wedding_party_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references couple_projects on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  side text not null default 'a' check (side in ('a', 'b', 'both')),  -- a / b = partner 1 / 2 (same as guest_households)
  position text check (position in (
    'Maid of Honor', 'Matron of Honor', 'Best Man', 'Bridesmaid', 'Groomsman', 'Flower Girl', 'Ring Bearer', 'Usher'
  )),
  email text check (char_length(email) <= 254),
  phone text check (char_length(phone) <= 40),
  notes text check (char_length(notes) <= 1000),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wedding_party_members_project on wedding_party_members (project_id, sort, created_at);

alter table wedding_party_members enable row level security;
revoke all on wedding_party_members from anon;
-- Owner and partner both edit. Vendors and guests see nothing.
create policy "couple manages own wedding party" on wedding_party_members for all to authenticated
  using (owns_project(project_id))
  with check (owns_project(project_id));

-- Partner join: a wedding with a wedding party is not "empty".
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
     and not exists (select 1 from couple_venue_details where project_id = p)
     and not exists (select 1 from wedding_party_members where project_id = p);
$$;
revoke execute on function couple_project_is_empty(uuid) from public, anon, authenticated;
