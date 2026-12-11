-- Wedding website templates, step 4 (wedding-site-templates-admin-spec.md): publishing.
-- publish_site_template() snapshots the admin's working copy as the next version and points
-- couples at it, in one transaction, so two admins publishing at once can't lose or skip a
-- version. The server checks the template first (contrast, preview, packs, palettes in use);
-- this function re-checks what only the database can see reliably.
-- Additive only.

create function publish_site_template(p_admin uuid, p_template uuid) returns int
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

  -- A color set that sites already use can't disappear from the published design.
  select string_agg(distinct s.palette, ', ') into missing
    from wedding_sites s
   where s.template_id = t.id
     and s.palette is not null
     and not exists (select 1 from jsonb_array_elements(t.design -> 'palettes') p where p ->> 'key' = s.palette);
  if missing is not null then
    raise exception 'Sites still use these color sets: %. Keep them, or move those sites first.', missing using errcode = 'KN409';
  end if;

  -- Every tradition pack the template offers must be published.
  select string_agg(k, ', ') into missing
    from jsonb_array_elements_text(coalesce(t.traditions -> 'packs', '[]')) k
   where not exists (select 1 from tradition_packs p where p.key = k and p.status = 'published');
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

revoke all on function publish_site_template(uuid, uuid) from public, anon, authenticated;
grant execute on function publish_site_template(uuid, uuid) to service_role;

-- Keep updated_at honest (the "Unpublished changes" flag compares it with the published version's
-- time): it moves only when something that goes into a published snapshot changes. Publishing,
-- archiving and the display order don't count as edits.
create function site_templates_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := old.updated_at;
  if new.published_version is distinct from old.published_version then
    null;
  elsif row(new.name, new.key, new.description, new.tags, new.design, new.starter_sections, new.traditions, new.preview_path)
        is distinct from
        row(old.name, old.key, old.description, old.tags, old.design, old.starter_sections, old.traditions, old.preview_path) then
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger site_templates_touch before update on site_templates
  for each row execute function site_templates_touch();
