-- Wedding website templates, step 7 (wedding-site-templates-admin-spec.md): couples choose a
-- template. The couple editor now saves wedding_sites.template_id and palette directly, so the
-- theme → template sync from 20261210170000 must not override that choice. A couple may only
-- pick a published template (keeping an archived one they already have is fine) and only one of
-- its published color sets.
-- Additive only (replaces one trigger function).

create or replace function wedding_sites_sync_template() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
  st text;
  design jsonb;
  chose boolean := tg_op = 'INSERT' and new.template_id is not null
                   or tg_op = 'UPDATE' and new.template_id is distinct from old.template_id;
begin
  -- Older clients still send only `theme`: map it to the template with that key, but only for a
  -- site that's still following its theme (not one that picked a design like Gathbandhan).
  if not chose and (
       tg_op = 'INSERT'
       or new.theme is distinct from old.theme
          and (old.template_id is null or old.template_id = (select id from site_templates where key = old.theme))
     ) then
    select id into t from site_templates where key = new.theme;
    if t is not null then
      new.template_id := t;
      new.palette := null;
    end if;
  end if;

  if new.template_id is null then
    new.palette := null;
    return new;
  end if;

  select s.status, v.snapshot -> 'design' into st, design
    from site_templates s
    left join site_template_versions v on v.template_id = s.id and v.version = s.published_version
   where s.id = new.template_id;

  -- A new choice must be a published template (an archived one is only kept, never picked).
  if chose and coalesce(st, '') <> 'published' and not (tg_op = 'UPDATE' and new.template_id = old.template_id) then
    raise exception 'That design isn''t available. Pick another one.' using errcode = 'KN422';
  end if;

  -- The color set must be one the published design has; otherwise use the default.
  if new.palette is not null
     and not exists (select 1 from jsonb_array_elements(coalesce(design -> 'palettes', '[]')) p where p ->> 'key' = new.palette) then
    new.palette := null;
  end if;
  return new;
end $$;
revoke all on function wedding_sites_sync_template() from public, anon, authenticated;

-- Now also runs when the template or color set changes (Postgres 14+: replace in place).
create or replace trigger wedding_sites_sync_template before insert or update of theme, template_id, palette on wedding_sites
  for each row execute function wedding_sites_sync_template();
