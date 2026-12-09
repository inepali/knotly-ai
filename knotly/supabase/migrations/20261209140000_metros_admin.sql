-- Metro areas, managed by Knotly admins (metro-areas-spec.md).
--   1. metros gets the admin's display label, the towns it covers, a radius, sort order and an
--      active flag. Existing rows keep today's display ("Charlotte, NC").
--   2. slug never changes once created (SEO URLs and three foreign keys use it). No deletes.
-- Writes come only from admin server actions with the service-role client (no client write
-- policies); every change is recorded with admin_log. Additive only.

alter table metros add column if not exists label text;
update metros set label = name || ', ' || state where label is null;
alter table metros alter column label set not null;
alter table metros add constraint metros_label_len check (char_length(trim(label)) between 1 and 40);

alter table metros add column if not exists covers text[] not null default '{}';
alter table metros add constraint metros_covers_max check (coalesce(array_length(covers, 1), 0) <= 12);
alter table metros add column if not exists center_place_id text;
alter table metros add column if not exists radius_miles int not null default 60;
alter table metros add constraint metros_radius_range check (radius_miles between 10 and 150);
alter table metros add column if not exists sort_order int not null default 100;
alter table metros add column if not exists active boolean not null default true;
alter table metros add column if not exists created_at timestamptz not null default now();
alter table metros add column if not exists updated_at timestamptz not null default now();
alter table metros add column if not exists updated_by uuid references profiles(id) on delete set null;

alter table metros add constraint metros_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$') not valid;

comment on column metros.label is 'Shown in every Metro Area dropdown exactly as the admin typed it.';
comment on column metros.covers is 'Towns the metro covers, shown under the option (display only).';
comment on column metros.active is 'Inactive metros are hidden from dropdowns and listing pages go noindex. Rows that use one keep it.';

-- 2. Slug is permanent; metros are never deleted (deactivate instead).
create function metros_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Metros are not deleted. Deactivate it instead.';
  end if;
  if new.slug <> old.slug then
    raise exception 'A metro''s slug can''t change.';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger metros_guard before update or delete on metros
  for each row execute function metros_guard();

create index if not exists metros_active_order on metros (active, sort_order, label);
