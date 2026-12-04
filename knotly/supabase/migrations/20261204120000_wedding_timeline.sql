-- Wedding-day Timeline add-on (wedding-day-timeline-spec.md).
-- Reuses timeline_events (Oct 2026, unused so far). Adds the vendor contacts sheet, item ↔ contact
-- assignments, a vendor read function, the share function with contacts, and the catalog row.
-- timeline_assignments stays in place, unused (it needed a bookings row, which nothing creates).

-- Catalog ------------------------------------------------------------------------------------
insert into addon_catalog (key, name, blurb, price_cents, kind, includes, requires, sort)
values ('timeline', 'Wedding-Day Timeline', 'Your day hour by hour, shared with every vendor by link or PDF.', 500, 'one_time', '{}', '{}', 65)
on conflict (key) do nothing;

update addon_catalog
   set includes = array_append(includes, 'timeline'),
       blurb = case when blurb = 'All seven add-ons.' then 'All eight add-ons.' else blurb end
 where key = 'bundle_all' and not ('timeline' = any(includes));

-- Items ----------------------------------------------------------------------------------------
alter table timeline_events
  add column if not exists updated_at timestamptz not null default now(),
  add constraint timeline_title_len check (char_length(title) between 1 and 120),
  add constraint timeline_duration_max check (duration_min is null or duration_min <= 720);

-- Writes need the add-on; the couple can always read their own.
drop policy "couple manages own timeline" on timeline_events;
create policy "own timeline read" on timeline_events for select using (owns_project(project_id));
create policy "own timeline insert" on timeline_events for insert
  with check (owns_project(project_id) and has_addon(project_id, 'timeline'));
create policy "own timeline update" on timeline_events for update
  using (owns_project(project_id) and has_addon(project_id, 'timeline')) with check (owns_project(project_id));
create policy "own timeline delete" on timeline_events for delete
  using (owns_project(project_id) and has_addon(project_id, 'timeline'));

create function timeline_events_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from timeline_events where project_id = new.project_id) >= 80 then
    raise exception 'A timeline can have up to 80 items.';
  end if;
  return new;
end $$;
create trigger timeline_events_cap before insert on timeline_events
  for each row execute function timeline_events_cap();

-- Vendor contacts sheet ------------------------------------------------------------------------
create table timeline_contacts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references couple_projects on delete cascade,
  vendor_id uuid references vendors on delete cascade,        -- a Knotly vendor, or null for an outside one
  name text not null check (char_length(name) between 1 and 100),
  role text check (char_length(role) <= 60),
  contact_name text check (char_length(contact_name) <= 80),
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 120),
  arrival_time time,
  notes text check (char_length(notes) <= 500),               -- the couple's own; never shown to vendors
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (project_id, vendor_id)
);
create index on timeline_contacts (vendor_id) where vendor_id is not null;
alter table timeline_contacts enable row level security;

create policy "own contacts read" on timeline_contacts for select using (owns_project(project_id));
create policy "own contacts insert" on timeline_contacts for insert
  with check (owns_project(project_id) and has_addon(project_id, 'timeline'));
create policy "own contacts update" on timeline_contacts for update
  using (owns_project(project_id) and has_addon(project_id, 'timeline')) with check (owns_project(project_id));
create policy "own contacts delete" on timeline_contacts for delete
  using (owns_project(project_id) and has_addon(project_id, 'timeline'));

-- A Knotly vendor can be added only if the couple has talked with them (a thread on this wedding).
create function timeline_contacts_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.vendor_id is not null and not exists (
    select 1 from threads where project_id = new.project_id and vendor_id = new.vendor_id
  ) then
    raise exception 'You can add Knotly vendors you have a conversation with.';
  end if;
  if tg_op = 'INSERT' and (select count(*) from timeline_contacts where project_id = new.project_id) >= 40 then
    raise exception 'Up to 40 vendors on a timeline.';
  end if;
  return new;
end $$;
create trigger timeline_contacts_check before insert or update of vendor_id, project_id on timeline_contacts
  for each row execute function timeline_contacts_check();

-- Which vendors work each item -------------------------------------------------------------------
create table timeline_event_contacts (
  event_id uuid not null references timeline_events on delete cascade,
  contact_id uuid not null references timeline_contacts on delete cascade,
  primary key (event_id, contact_id)
);
create index on timeline_event_contacts (contact_id);
alter table timeline_event_contacts enable row level security;

-- Both sides must belong to the same wedding the caller owns.
create function owns_timeline_link(p_event uuid, p_contact uuid, p_write boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from timeline_events e
      join timeline_contacts c on c.id = p_contact and c.project_id = e.project_id
      join couple_projects p on p.id = e.project_id and p.couple_id = auth.uid()
     where e.id = p_event
       and (not p_write or has_addon(e.project_id, 'timeline')));
$$;
revoke execute on function owns_timeline_link(uuid, uuid, boolean) from public, anon;
grant execute on function owns_timeline_link(uuid, uuid, boolean) to authenticated;

create policy "own links read" on timeline_event_contacts for select using (owns_timeline_link(event_id, contact_id, false));
create policy "own links insert" on timeline_event_contacts for insert with check (owns_timeline_link(event_id, contact_id, true));
create policy "own links delete" on timeline_event_contacts for delete using (owns_timeline_link(event_id, contact_id, true));

-- "Updated" stamp for vendors: any change to items or contacts touches the items' updated_at.
create function timeline_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger timeline_events_touch before update on timeline_events
  for each row execute function timeline_touch();

-- Reads ------------------------------------------------------------------------------------------

-- Shared with the timeline until 90 days after the add-on lapses.
create function timeline_shared(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from couple_addons
                  where project_id = p_project and addon_key = 'timeline'
                    and active_until > now() - interval '90 days');
$$;
revoke execute on function timeline_shared(uuid) from public, anon, authenticated;

-- The day as everyone outside the couple sees it: no couple-only items, no contact notes.
create function timeline_public_json(p_project uuid, p_vendor uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'partner_names', p.partner_names,
    'wedding_date', p.wedding_date,
    'venue', p.venue,
    'updated_at', greatest((select max(e.updated_at) from timeline_events e where e.project_id = p.id),
                           (select max(c.created_at) from timeline_contacts c where c.project_id = p.id)),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'starts_at', e.starts_at, 'duration_min', e.duration_min, 'title', e.title,
               'location', e.location, 'notes', e.notes, 'visibility', e.visibility,
               'who', coalesce((select jsonb_agg(c.name order by c.sort, c.name)
                                  from timeline_event_contacts ec join timeline_contacts c on c.id = ec.contact_id
                                 where ec.event_id = e.id), '[]'),
               'mine', p_vendor is not null and exists (
                  select 1 from timeline_event_contacts ec join timeline_contacts c on c.id = ec.contact_id
                   where ec.event_id = e.id and c.vendor_id = p_vendor))
             order by e.starts_at, e.sort)
        from timeline_events e
       where e.project_id = p.id and e.visibility in ('everyone', 'party')), '[]'),
    'contacts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', c.name, 'role', c.role, 'contact_name', c.contact_name, 'phone', c.phone,
               'email', c.email, 'arrival_time', c.arrival_time,
               'mine', p_vendor is not null and c.vendor_id = p_vendor)
             order by c.arrival_time nulls last, c.sort, c.name)
        from timeline_contacts c where c.project_id = p.id), '[]'))
  from couple_projects p
  where p.id = p_project;
$$;
revoke execute on function timeline_public_json(uuid, uuid) from public, anon, authenticated;

-- The read-only link /t/{token}. Replaces the Oct 2026 version (events only, no add-on check).
create or replace function shared_timeline(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when timeline_shared(p.id) then timeline_public_json(p.id, null) end
    from couple_projects p
   where p.timeline_share_token = p_token;
$$;
grant execute on function shared_timeline(uuid) to anon, authenticated;

-- A Knotly vendor, from their conversation with the couple: only once the couple added them.
create function vendor_timeline(p_thread uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select timeline_public_json(t.project_id, t.vendor_id)
    from threads t
   where t.id = p_thread
     and t.vendor_id = auth.uid()
     and timeline_shared(t.project_id)
     and exists (select 1 from timeline_contacts c where c.project_id = t.project_id and c.vendor_id = t.vendor_id);
$$;
revoke execute on function vendor_timeline(uuid) from public, anon;
grant execute on function vendor_timeline(uuid) to authenticated;
