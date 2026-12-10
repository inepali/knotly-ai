-- Wedding website templates, step 1 (wedding-site-templates-admin-spec.md): data + switch-over.
--   1. site_templates (the admin's working copy) and site_template_versions (published snapshots).
--   2. tradition_packs and tradition_pack_items (edited in Admin → Traditions, later step).
--   3. wedding_sites.template_id / palette. The five existing themes are seeded as published
--      templates with the same colors, and every site is pointed at its theme's template.
--      A trigger keeps template_id in step with `theme` while the couple editor still saves the
--      theme key; `theme` is dropped in a later, approved migration.
-- Additive only. Writes to the template tables happen only in admin server actions (service role).

-- 1. Templates ------------------------------------------------------------------------------------

create table site_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9](?:[a-z0-9_]{1,38}[a-z0-9])$'),
  name text not null check (char_length(name) between 1 and 40),
  description text not null default '' check (char_length(description) <= 200),
  tags text[] not null default '{}' check (cardinality(tags) <= 8),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  design jsonb not null,             -- design tokens; validated by Zod (src/lib/site-templates.ts) on every write
  starter_sections jsonb not null default '[]' check (jsonb_typeof(starter_sections) = 'array'),
  traditions jsonb not null default '{"mode":"none","packs":[]}' check (jsonb_typeof(traditions) = 'object'),
  preview_path text check (char_length(preview_path) <= 200),
  sort int not null default 0,
  version int not null default 1 check (version >= 1),
  published_version int,
  created_by uuid references profiles on delete set null,
  updated_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(design) = 'object' and pg_column_size(design) <= 32000),
  check (pg_column_size(starter_sections) <= 64000),
  check (status = 'draft' or published_version is not null)
);
create index site_templates_status_sort on site_templates (status, sort);

create table site_template_versions (
  template_id uuid not null references site_templates on delete cascade,
  version int not null check (version >= 1),
  snapshot jsonb not null,           -- { name, description, tags, design, starter_sections, traditions, preview_path }
  published_at timestamptz not null default now(),
  published_by uuid references profiles on delete set null,
  primary key (template_id, version)
);

alter table site_templates enable row level security;
alter table site_template_versions enable row level security;

-- Couples (and the public site) may read published templates and their published snapshot.
-- Admins read and write through server actions with the service role, which bypasses RLS.
create policy "published templates readable" on site_templates for select
  using (status = 'published');
create policy "published snapshots readable" on site_template_versions for select
  using (exists (
    select 1 from site_templates t
     where t.id = template_id and t.status in ('published', 'archived') and t.published_version = version
  ));

-- Versions are a history: never edited.
create function site_template_versions_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'site_template_versions rows are insert-only' using errcode = 'KN422';
end $$;
create trigger site_template_versions_no_update before update on site_template_versions
  for each row execute function site_template_versions_immutable();

-- 2. Tradition packs ------------------------------------------------------------------------------

create table tradition_packs (
  key text primary key check (key ~ '^[a-z0-9](?:[a-z0-9_]{1,38}[a-z0-9])$'),
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'published', 'archived')),
  reviewed_by_name text check (char_length(reviewed_by_name) <= 80),
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  updated_by uuid references profiles on delete set null,
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (reviewed_by_name is not null and reviewed_at is not null))
);

create table tradition_pack_items (
  id uuid primary key default gen_random_uuid(),
  pack_key text not null references tradition_packs on delete cascade,
  kind text not null check (kind in ('event', 'explainer', 'faq')),
  item_key text not null check (item_key ~ '^[a-z0-9](?:[a-z0-9_]{0,48}[a-z0-9])?$'),
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 1000),
  dress_code text check (char_length(dress_code) <= 200),
  default_visibility text not null default 'everyone' check (default_visibility in ('everyone', 'invited')),
  vendor_categories text[] not null default '{}',
  sort int not null default 0,
  archived boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (pack_key, item_key)
);
create index tradition_pack_items_pack on tradition_pack_items (pack_key, kind, sort);

alter table tradition_packs enable row level security;
alter table tradition_pack_items enable row level security;

create policy "published packs readable" on tradition_packs for select using (status = 'published');
create policy "published pack items readable" on tradition_pack_items for select
  using (not archived and exists (select 1 from tradition_packs p where p.key = pack_key and p.status = 'published'));

-- 3. Seed the existing themes as published templates ----------------------------------------------
-- Same colors as THEMES in src/lib/wedding-site.ts; system fonts and the current plain layout, so
-- every existing site renders exactly as before.

with seed (key, name, sort, font, bg, ink, accent, soft) as (
  values
    ('classic',  'Classic',  10, 'system_serif', '#fbf8f3', '#2b2622', '#8a6a3b', '#efe7da'),
    ('garden',   'Garden',   20, 'system_serif', '#f5f7f2', '#26302a', '#5d7a5c', '#e3eadf'),
    ('modern',   'Modern',   30, 'system_sans',  '#ffffff', '#111111', '#111111', '#f1f1f1'),
    ('blush',    'Blush',    40, 'system_serif', '#fdf6f5', '#3a2a2c', '#b46a72', '#f6e3e3'),
    ('midnight', 'Midnight', 50, 'system_sans',  '#14182b', '#eef0f7', '#d6b36a', '#21284a')
),
ins as (
  insert into site_templates (key, name, description, tags, status, design, sort, version, published_version)
  select key, name, '', array['Classic'], 'published',
         jsonb_build_object(
           'palettes', jsonb_build_array(jsonb_build_object(
             'key', 'default', 'name', name, 'bg', bg, 'ink', ink, 'accent', accent, 'soft', soft)),
           'defaultPalette', 'default',
           'fonts', jsonb_build_object('display', font, 'body', font, 'headingWeight', 400, 'headingCase', 'normal'),
           'layout', jsonb_build_object('hero', 'photo_full', 'sections', 'plain', 'divider', 'none',
                                        'radius', 'soft', 'photoFrame', 'none'),
           'pattern', jsonb_build_object('kind', 'none', 'opacity', 0.06),
           'motif', '{}'::jsonb),
         sort, 1, 1
    from seed
  returning id, key, name, description, tags, design, starter_sections, traditions, preview_path
)
insert into site_template_versions (template_id, version, snapshot)
select id, 1, jsonb_build_object('name', name, 'description', description, 'tags', to_jsonb(tags),
                                 'design', design, 'starter_sections', starter_sections,
                                 'traditions', traditions, 'preview_path', preview_path)
  from ins;

-- 4. Couple sites point at a template ---------------------------------------------------------------

alter table wedding_sites add column if not exists template_id uuid references site_templates on delete restrict;
alter table wedding_sites add column if not exists palette text check (char_length(palette) <= 40);

update wedding_sites s set template_id = t.id
  from site_templates t
 where t.key = s.theme and s.template_id is null;

-- While the couple editor still saves `theme`, keep template_id matching it. A theme key that is
-- not a template key leaves template_id as it is.
create function wedding_sites_sync_template() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if tg_op = 'INSERT' or new.theme is distinct from old.theme then
    select id into t from site_templates where key = new.theme;
    if t is not null then
      new.template_id := t;
      new.palette := null;
    end if;
  end if;
  return new;
end $$;
revoke all on function wedding_sites_sync_template() from public, anon, authenticated;

create trigger wedding_sites_sync_template before insert or update of theme on wedding_sites
  for each row execute function wedding_sites_sync_template();

-- 5. Published design for a site (public page, invitations). Definer so the public page can read
--    an archived template's last snapshot, which RLS hides from new couples.
create function site_template_design(p_template uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select v.snapshot -> 'design'
    from site_templates t
    join site_template_versions v on v.template_id = t.id and v.version = t.published_version
   where t.id = p_template and t.status in ('published', 'archived')
$$;
revoke all on function site_template_design(uuid) from public;
grant execute on function site_template_design(uuid) to anon, authenticated;

comment on table site_templates is
  'Wedding website templates (wedding-site-templates-admin-spec.md). Admin working copy; couples see published_version.';
comment on table site_template_versions is 'Insert-only published snapshots of site_templates.';
comment on table tradition_packs is 'Tradition packs: events, explainers and FAQs couples can apply to their site.';
