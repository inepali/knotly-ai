-- Photo Shot List (couple add-on, photo-shot-list-spec.md). Additive only.
-- The couple lists the moments and people to capture, grouped by part of the day, each with a
-- priority and a Photo / Video / Both tag. Shared with their Knotly photographer/videographer in the
-- conversation, and with anyone else by a read-only link (/s/{token}) or PDF. No tick-off.

-- Catalog ------------------------------------------------------------------------------------
-- Starting price only; Admin → Pricing changes it (addon_catalog). In Everything, not Essentials.
insert into addon_catalog (key, name, blurb, price_cents, kind, includes, requires, sort)
values ('shot_list', 'Photo Shot List', 'Every moment and person you want captured, as a list your photographer and videographer can download.', 900, 'one_time', '{}', '{}', 67)
on conflict (key) do nothing;

update addon_catalog
   set includes = array_append(includes, 'shot_list'),
       blurb = case when blurb = 'All eight add-ons.' then 'All nine add-ons.' else blurb end
 where key = 'bundle_all' and not ('shot_list' = any(includes));

-- Settings (one row per wedding) ----------------------------------------------------------------
create table shot_list_settings (
  project_id uuid primary key references couple_projects on delete cascade,
  share_token uuid not null unique default gen_random_uuid(),
  first_look boolean not null default false,
  formals_point_person text check (char_length(formals_point_person) <= 120),
  packs text[] not null default '{}' check (cardinality(packs) <= 10),  -- cultural packs turned on
  seeded_at timestamptz,                                                 -- starter list applied
  updated_at timestamptz not null default now()
);
alter table shot_list_settings enable row level security;
revoke all on shot_list_settings from anon;

create policy "own shot settings read" on shot_list_settings for select using (owns_project(project_id));
create policy "own shot settings insert" on shot_list_settings for insert
  with check (owns_project(project_id) and has_addon(project_id, 'shot_list'));
create policy "own shot settings update" on shot_list_settings for update
  using (owns_project(project_id) and has_addon(project_id, 'shot_list')) with check (owns_project(project_id));

-- Shots ------------------------------------------------------------------------------------------
create table shot_list_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references couple_projects on delete cascade,
  -- A core group or a cultural-pack group; the app validates it against the groups in use.
  group_key text not null check (group_key ~ '^[a-z][a-z0-9_]{1,39}$'),
  pack_key text check (pack_key ~ '^[a-z][a-z0-9_]{1,39}$'),            -- null for core rows
  template_key text check (char_length(template_key) <= 80),             -- null for the couple's own rows
  description text not null check (char_length(trim(description)) between 1 and 200),
  priority text not null default 'important' check (priority in ('must', 'important', 'nice')),
  media text not null default 'both' check (media in ('photo', 'video', 'both')),
  notes text check (char_length(notes) <= 500),
  hidden boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, template_key)
);
create index shot_list_items_project on shot_list_items (project_id, sort);
alter table shot_list_items enable row level security;
revoke all on shot_list_items from anon;

create policy "own shots read" on shot_list_items for select using (owns_project(project_id));
create policy "own shots insert" on shot_list_items for insert
  with check (owns_project(project_id) and has_addon(project_id, 'shot_list'));
create policy "own shots update" on shot_list_items for update
  using (owns_project(project_id) and has_addon(project_id, 'shot_list')) with check (owns_project(project_id));
-- Starter and pack rows are hidden, not deleted; the app only deletes the couple's own rows.
create policy "own shots delete" on shot_list_items for delete
  using (owns_project(project_id) and has_addon(project_id, 'shot_list') and template_key is null);

create function shot_list_items_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from shot_list_items where project_id = new.project_id) >= 400 then
    raise exception 'A shot list can have up to 400 shots.';
  end if;
  return new;
end $$;
create trigger shot_list_items_cap before insert on shot_list_items
  for each row execute function shot_list_items_cap();

create function shot_list_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger shot_list_items_touch before update on shot_list_items
  for each row execute function shot_list_touch();
create trigger shot_list_settings_touch before update on shot_list_settings
  for each row execute function shot_list_touch();

-- People in a shot ------------------------------------------------------------------------------
create table shot_list_people (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references shot_list_items on delete cascade,
  guest_id uuid references guests on delete set null,
  party_member_id uuid references wedding_party_members on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 120),  -- snapshot, so it still prints
  sort int not null default 0
);
create index shot_list_people_item on shot_list_people (item_id, sort);
alter table shot_list_people enable row level security;
revoke all on shot_list_people from anon;

create function owns_shot_item(p_item uuid, p_write boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from shot_list_items i
     where i.id = p_item
       and owns_project(i.project_id)
       and (not p_write or has_addon(i.project_id, 'shot_list')));
$$;
revoke execute on function owns_shot_item(uuid, boolean) from public, anon;
grant execute on function owns_shot_item(uuid, boolean) to authenticated;

create policy "own shot people read" on shot_list_people for select using (owns_shot_item(item_id, false));
create policy "own shot people insert" on shot_list_people for insert with check (owns_shot_item(item_id, true));
create policy "own shot people delete" on shot_list_people for delete using (owns_shot_item(item_id, true));

-- A linked guest or party member must belong to the same wedding; at most 20 people per shot.
create function shot_list_people_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_project uuid;
begin
  select project_id into v_project from shot_list_items where id = new.item_id;
  if new.guest_id is not null and not exists (
    select 1 from guests g join guest_households h on h.id = g.household_id
     where g.id = new.guest_id and h.project_id = v_project) then
    raise exception 'That guest isn''t on this wedding''s guest list.';
  end if;
  if new.party_member_id is not null and not exists (
    select 1 from wedding_party_members m where m.id = new.party_member_id and m.project_id = v_project) then
    raise exception 'That person isn''t in this wedding party.';
  end if;
  if (select count(*) from shot_list_people where item_id = new.item_id) >= 20 then
    raise exception 'Up to 20 people per shot.';
  end if;
  return new;
end $$;
create trigger shot_list_people_check before insert on shot_list_people
  for each row execute function shot_list_people_check();

-- Shared with which Knotly vendors ---------------------------------------------------------------
create table shot_list_shares (
  project_id uuid not null references couple_projects on delete cascade,
  vendor_id uuid not null references vendors on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (project_id, vendor_id)
);
create index shot_list_shares_vendor on shot_list_shares (vendor_id);
alter table shot_list_shares enable row level security;
revoke all on shot_list_shares from anon;

create policy "own shot shares read" on shot_list_shares for select using (owns_project(project_id));
create policy "own shot shares insert" on shot_list_shares for insert
  with check (owns_project(project_id) and has_addon(project_id, 'shot_list'));
create policy "own shot shares delete" on shot_list_shares for delete
  using (owns_project(project_id) and has_addon(project_id, 'shot_list'));

-- Only a photographer or videographer the couple has a conversation with.
create function shot_list_shares_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from threads where project_id = new.project_id and vendor_id = new.vendor_id) then
    raise exception 'You can share with Knotly vendors you have a conversation with.';
  end if;
  if not exists (select 1 from vendors where id = new.vendor_id and category in ('photographer', 'videographer')) then
    raise exception 'Shot lists are shared with photographers and videographers.';
  end if;
  return new;
end $$;
create trigger shot_list_shares_check before insert on shot_list_shares
  for each row execute function shot_list_shares_check();

-- Reads ------------------------------------------------------------------------------------------

-- Shared until 90 days after the add-on lapses.
create function shot_list_shared(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from couple_addons
                  where project_id = p_project and addon_key = 'shot_list'
                    and active_until > now() - interval '90 days');
$$;
revoke execute on function shot_list_shared(uuid) from public, anon, authenticated;

-- The list as anyone outside the couple sees it: visible shots, people names, notes.
create function shot_list_public_json(p_project uuid, p_vendor uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'partner_names', p.partner_names,
    'wedding_date', p.wedding_date,
    'venue', p.venue,
    'point_person', s.formals_point_person,
    'first_look', coalesce(s.first_look, false),
    'packs', coalesce(to_jsonb(s.packs), '[]'),
    'viewer_media', (select case v.category when 'photographer' then 'photo' when 'videographer' then 'video' end
                       from vendors v where v.id = p_vendor),
    'updated_at', greatest(s.updated_at, (select max(i.updated_at) from shot_list_items i where i.project_id = p.id)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'group_key', i.group_key, 'pack_key', i.pack_key, 'description', i.description,
               'priority', i.priority, 'media', i.media, 'notes', i.notes, 'sort', i.sort,
               'people', coalesce((select jsonb_agg(sp.name order by sp.sort, sp.name)
                                     from shot_list_people sp where sp.item_id = i.id), '[]'))
             order by i.sort, i.created_at)
        from shot_list_items i
       where i.project_id = p.id and not i.hidden), '[]'))
  from couple_projects p
  left join shot_list_settings s on s.project_id = p.id
  where p.id = p_project;
$$;
revoke execute on function shot_list_public_json(uuid, uuid) from public, anon, authenticated;

-- The read-only link /s/{token}.
create function shared_shot_list(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when shot_list_shared(s.project_id) then shot_list_public_json(s.project_id, null) end
    from shot_list_settings s
   where s.share_token = p_token;
$$;
grant execute on function shared_shot_list(uuid) to anon, authenticated;

-- A Knotly vendor, from their conversation with the couple: only once the couple shared it.
create function vendor_shot_list(p_thread uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select shot_list_public_json(t.project_id, t.vendor_id)
    from threads t
   where t.id = p_thread
     and t.vendor_id = auth.uid()
     and shot_list_shared(t.project_id)
     and exists (select 1 from shot_list_shares sh where sh.project_id = t.project_id and sh.vendor_id = t.vendor_id);
$$;
revoke execute on function vendor_shot_list(uuid) from public, anon;
grant execute on function vendor_shot_list(uuid) to authenticated;
