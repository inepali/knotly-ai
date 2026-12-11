-- Tradition packs, step 5 (wedding-site-templates-admin-spec.md): review and publish.
-- tradition_pack_items is the admins' working copy. What couples (and templates) use is the
-- pack's published_snapshot, taken when a reviewer signs off. Editing a published pack moves it
-- back to "in review" while the last approved content stays live.
-- Additive, except the two read policies from 20261210170000, which are replaced: items are now
-- admin-only working copies, and a pack is readable while it has live content.

alter table tradition_packs add column if not exists published_snapshot jsonb;
alter table tradition_packs add column if not exists published_at timestamptz;
alter table tradition_packs add column if not exists published_by uuid references profiles on delete set null;

drop policy if exists "published packs readable" on tradition_packs;
drop policy if exists "published pack items readable" on tradition_pack_items;
create policy "live packs readable" on tradition_packs for select
  using (published_snapshot is not null and status <> 'archived');

-- Any change to the working copy of a published pack sends it back for review.
create function tradition_packs_needs_review() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'published' and new.status = 'published'
     and row(new.name, new.description) is distinct from row(old.name, old.description) then
    new.status := 'in_review';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger tradition_packs_needs_review before update on tradition_packs
  for each row execute function tradition_packs_needs_review();

create function tradition_pack_items_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := coalesce(new.pack_key, old.pack_key);
begin
  update tradition_packs set status = 'in_review' where key = k and status = 'published';
  return null;
end $$;
revoke all on function tradition_pack_items_changed() from public, anon, authenticated;
create trigger tradition_pack_items_changed after insert or update or delete on tradition_pack_items
  for each row execute function tradition_pack_items_changed();

-- Sign off a pack that's in review and make its current items the live content.
create function publish_tradition_pack(p_admin uuid, p_key text, p_reviewer text, p_reviewed_on date, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  p tradition_packs%rowtype;
  items jsonb;
begin
  perform assert_admin(p_admin);
  select * into p from tradition_packs where key = p_key for update;
  if not found then
    raise exception 'That pack doesn''t exist any more.' using errcode = 'KN404';
  end if;
  if p.status <> 'in_review' then
    raise exception 'Send the pack for review first.' using errcode = 'KN409';
  end if;
  if nullif(trim(coalesce(p_reviewer, '')), '') is null or nullif(trim(coalesce(p_note, '')), '') is null or p_reviewed_on is null then
    raise exception 'Add the reviewer''s name, the date and a note.' using errcode = 'KN422';
  end if;
  if p_reviewed_on > current_date then
    raise exception 'The review date can''t be in the future.' using errcode = 'KN422';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', kind, 'item_key', item_key, 'title', title, 'body', body, 'dress_code', dress_code,
           'default_visibility', default_visibility, 'vendor_categories', to_jsonb(vendor_categories)
         ) order by case kind when 'event' then 0 when 'explainer' then 1 else 2 end, sort, title), '[]')
    into items
    from tradition_pack_items
   where pack_key = p.key and not archived;
  if jsonb_array_length(items) = 0 then
    raise exception 'Add at least one item before publishing.' using errcode = 'KN422';
  end if;

  update tradition_packs
     set status = 'published',
         reviewed_by_name = left(trim(p_reviewer), 80),
         reviewed_at = p_reviewed_on::timestamptz,
         review_note = left(trim(p_note), 1000),
         published_snapshot = jsonb_build_object('name', p.name, 'description', p.description, 'items', items),
         published_at = now(),
         published_by = p_admin,
         updated_by = p_admin
   where key = p.key;

  perform admin_log(p_admin, 'tradition_pack_publish', 'tradition_pack', p.key, left(trim(p_note), 1000),
                    jsonb_build_object('published_at', p.published_at),
                    jsonb_build_object('reviewer', left(trim(p_reviewer), 80), 'items', jsonb_array_length(items)));
end $$;
revoke all on function publish_tradition_pack(uuid, text, text, date, text) from public, anon, authenticated;
grant execute on function publish_tradition_pack(uuid, text, text, date, text) to service_role;

-- Templates may only offer packs that have live content and aren't archived.
create or replace function publish_site_template(p_admin uuid, p_template uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  t site_templates%rowtype;
  v int;
  missing text;
begin
  perform assert_admin(p_admin);

  select * into t from site_templates where id = p_template for update;
  if not found then
    raise exception 'That template doesn''t exist any more.' using errcode = 'KN404';
  end if;
  if t.status = 'archived' then
    raise exception 'Restore this template from the archive before publishing.' using errcode = 'KN409';
  end if;

  select string_agg(distinct s.palette, ', ') into missing
    from wedding_sites s
   where s.template_id = t.id
     and s.palette is not null
     and not exists (select 1 from jsonb_array_elements(t.design -> 'palettes') p where p ->> 'key' = s.palette);
  if missing is not null then
    raise exception 'Sites still use these color sets: %. Keep them, or move those sites first.', missing using errcode = 'KN409';
  end if;

  select string_agg(k, ', ') into missing
    from jsonb_array_elements_text(coalesce(t.traditions -> 'packs', '[]')) k
   where not exists (select 1 from tradition_packs p where p.key = k and p.published_snapshot is not null and p.status <> 'archived');
  if missing is not null then
    raise exception 'These tradition packs aren''t published yet: %.', missing using errcode = 'KN409';
  end if;

  select coalesce(max(version), 0) + 1 into v from site_template_versions where template_id = t.id;

  insert into site_template_versions (template_id, version, snapshot, published_by)
  values (t.id, v, jsonb_build_object(
    'name', t.name, 'description', t.description, 'tags', to_jsonb(t.tags), 'design', t.design,
    'starter_sections', t.starter_sections, 'traditions', t.traditions, 'preview_path', t.preview_path
  ), p_admin);

  update site_templates
     set status = 'published', version = v, published_version = v, updated_by = p_admin
   where id = t.id;

  perform admin_log(p_admin, 'site_template_publish', 'site_template', t.id::text, null,
                    jsonb_build_object('version', t.published_version),
                    jsonb_build_object('version', v, 'key', t.key, 'name', t.name));
  return v;
end $$;

comment on column tradition_packs.published_snapshot is
  'The reviewed, live content of the pack ({name, description, items}). Couples and templates use this, never the working items.';
