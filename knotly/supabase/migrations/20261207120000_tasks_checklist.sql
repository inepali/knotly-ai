-- Tasks & Checklist for couples (CO-2, tasks-checklist-spec.md). Additive only.
-- checklist_templates (43 starter tasks) and checklist_items already exist (20261005130300_organize.sql);
-- this adds notes, subtasks, an assignee, links into Knotly and weekly reminder emails, and the
-- database rules: seed each wedding's list, re-date open tasks when the date moves, and tick
-- "Book a [vendor]" when that vendor type is booked.
-- RLS: checklist_items stays "couple manages own checklist" (owns_project = owner or partner).
-- checklist_subtasks: readable/writable only by members of the item's wedding. Nobody else.

-- 1. Links from starter tasks into Knotly ------------------------------------------------------
alter table checklist_templates add column if not exists href text;
update checklist_templates t set href = v.href
  from (values
    ('Set your total budget', '/client/dashboard/budget'),
    ('Draft your guest list estimate', '/client/dashboard/guests'),
    ('Choose your wedding date', '/client/dashboard/our-wedding'),
    ('Start your wedding website', '/client/dashboard/website'),
    ('Send save-the-dates', '/client/dashboard/invitations'),
    ('Set up your gift registry', '/client/dashboard/registry'),
    ('Order invitations', '/client/dashboard/invitations'),
    ('Send invitations', '/client/dashboard/invitations'),
    ('Draft the wedding day timeline', '/client/dashboard/timeline'),
    ('Chase outstanding RSVPs', '/client/dashboard/rsvp'),
    ('Send final guest count to your caterer and venue', '/client/dashboard/guests'),
    ('Make the seating chart', '/client/dashboard/seating'),
    ('Confirm timeline and arrival times with every vendor', '/inbox'),
    ('Send thank-you notes', '/client/dashboard/thank-you'),
    ('Leave reviews for your vendors', '/client/dashboard/reviews')
  ) as v(title, href)
 where t.title = v.title;

-- 2. Task details ----------------------------------------------------------------------------
alter table checklist_items
  add column if not exists notes text,
  add column if not exists assignee_id uuid references profiles on delete set null,
  add column if not exists months_before numeric,
  add column if not exists updated_at timestamptz not null default now();
alter table checklist_items
  add constraint checklist_items_title_len check (char_length(title) between 1 and 200),
  add constraint checklist_items_notes_len check (notes is null or char_length(notes) <= 2000);
-- Each starter task at most once per wedding (seeding is safe to repeat).
create unique index if not exists checklist_items_template_once
  on checklist_items (project_id, template_id) where template_id is not null;

create table checklist_subtasks (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references checklist_items on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  done boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index on checklist_subtasks (item_id, sort);
alter table checklist_subtasks enable row level security;
revoke all on checklist_subtasks from anon;
create policy "couple manages own subtasks" on checklist_subtasks for all to authenticated
  using (exists (select 1 from checklist_items i where i.id = checklist_subtasks.item_id and owns_project(i.project_id)))
  with check (exists (select 1 from checklist_items i where i.id = checklist_subtasks.item_id and owns_project(i.project_id)));

-- A task can be assigned only to someone on that wedding (owner or partner).
create function checklist_items_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and not exists (
    select 1 from couple_project_members where project_id = new.project_id and user_id = new.assignee_id
  ) then
    raise exception 'Assign the task to someone on your wedding.' using errcode = 'KN422';
  end if;
  new.updated_at := now();
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then new.done_at := now(); end if;
  if new.status <> 'done' then new.done_at := null; end if;
  return new;
end;
$$;
create trigger checklist_items_check before insert or update on checklist_items
  for each row execute function checklist_items_check();

-- 3. Seeding and dates -----------------------------------------------------------------------
-- Due date: months before the wedding (negative = after). Null without a wedding date.
create function checklist_due(d date, m numeric) returns date
language sql immutable as $$
  select case when d is null or m is null then null else d - round(m * 30.4375)::int end;
$$;

-- "Book a photographer", "Book an officiant"… from the vendor type's name.
create function checklist_book_title(slug text, name text) returns text
language sql immutable as $$
  select case slug
    when 'dj' then 'Book a DJ'
    when 'transportation' then 'Book transportation'
    when 'event_rental' then 'Book event rentals'
    when 'tuxedo_rental' then 'Book tuxedo rentals'
    else 'Book ' || case when lower(name) ~ '^[aeiou]' then 'an ' else 'a ' end || lower(name)
  end;
$$;

-- Add the starter tasks a wedding doesn't have yet. "Book a [type]" only for the vendor types it
-- needs (project_needs); other starter tasks always. Safe to run again.
create function seed_checklist(p uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  d date;
  n int;
begin
  select wedding_date into d from couple_projects where id = p;
  insert into checklist_items (project_id, template_id, title, category, months_before, due_date)
  select p, t.id,
         case when t.title = 'Book a {{category}}' then checklist_book_title(t.category, vc.name) else t.title end,
         t.category, t.months_before, checklist_due(d, t.months_before)
    from checklist_templates t
    left join vendor_categories vc on vc.slug = t.category
   where t.title <> 'Book a {{category}}'
      or exists (select 1 from project_needs n where n.project_id = p and n.category = t.category)
  on conflict (project_id, template_id) where template_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

create function couple_projects_seed_checklist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform seed_checklist(new.id);
  return new;
end;
$$;
create trigger couple_projects_seed_checklist after insert on couple_projects
  for each row execute function couple_projects_seed_checklist();

-- New wedding date: open starter tasks get new due dates; the couple's own tasks move by the same
-- number of days (when both dates are known). Done tasks keep their dates.
create function couple_projects_redate_checklist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update checklist_items
     set due_date = checklist_due(new.wedding_date, months_before)
   where project_id = new.id and status <> 'done' and months_before is not null;
  if old.wedding_date is not null and new.wedding_date is not null then
    update checklist_items
       set due_date = due_date + (new.wedding_date - old.wedding_date)
     where project_id = new.id and status <> 'done' and months_before is null and due_date is not null;
  end if;
  return new;
end;
$$;
create trigger couple_projects_redate_checklist after update of wedding_date on couple_projects
  for each row when (old.wedding_date is distinct from new.wedding_date)
  execute function couple_projects_redate_checklist();

-- 4. Auto-complete: booking a vendor type ticks its tasks -----------------------------------
create function checklist_complete_category(p uuid, cat text) returns void
language sql security definer set search_path = public as $$
  update checklist_items set status = 'done'
   where project_id = p and category = cat and status = 'open' and template_id is not null;
$$;

-- A new need adds its "Book a…" task; a need marked booked ticks it.
create function project_needs_checklist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then perform seed_checklist(new.project_id); end if;
  if new.status = 'booked' then perform checklist_complete_category(new.project_id, new.category); end if;
  return new;
end;
$$;
create trigger project_needs_checklist after insert or update of status on project_needs
  for each row execute function project_needs_checklist();

-- Booked on the Budget page ("mark a vendor as booked") counts too.
create function budget_items_checklist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.booked, 0) > 0 then perform checklist_complete_category(new.project_id, new.category); end if;
  return new;
end;
$$;
create trigger budget_items_checklist after insert or update of booked on budget_items
  for each row execute function budget_items_checklist();

-- 5. Weekly reminder emails ------------------------------------------------------------------
alter table couple_project_members
  add column if not exists task_reminders boolean not null default true,
  add column if not exists task_reminded_at timestamptz;

-- The signed-in person turns their own weekly email on or off.
create function set_task_reminders(p_on boolean) returns void
language sql security definer set search_path = public as $$
  update couple_project_members set task_reminders = p_on
   where project_id = my_project_id() and user_id = auth.uid();
$$;

-- For the weekly cron: each person who wants reminders and hasn't had one in 6 days, with their
-- open tasks (theirs or unassigned) that are overdue or due in the next 14 days, not snoozed.
create function checklist_reminder_batch(p_limit int default 200)
returns table (project_id uuid, user_id uuid, email text, full_name text, partner_names text, wedding_date date, tasks jsonb)
language sql stable security definer set search_path = public as $$
  select m.project_id, m.user_id, pr.email, pr.full_name, cp.partner_names, cp.wedding_date,
         jsonb_agg(jsonb_build_object('title', i.title, 'due', i.due_date, 'mine', coalesce(i.assignee_id = m.user_id, false))
                   order by i.due_date, i.title)
    from couple_project_members m
    join profiles pr on pr.id = m.user_id
    join couple_projects cp on cp.id = m.project_id
    join checklist_items i on i.project_id = m.project_id
   where m.task_reminders
     and pr.email is not null
     and (m.task_reminded_at is null or m.task_reminded_at < now() - interval '6 days')
     and i.status = 'open'
     and i.due_date is not null and i.due_date <= current_date + 14
     and (i.snoozed_until is null or i.snoozed_until <= current_date)
     and (i.assignee_id is null or i.assignee_id = m.user_id)
   group by m.project_id, m.user_id, pr.email, pr.full_name, cp.partner_names, cp.wedding_date
   limit p_limit;
$$;

create function mark_task_reminded(p_project uuid, p_user uuid) returns void
language sql security definer set search_path = public as $$
  update couple_project_members set task_reminded_at = now() where project_id = p_project and user_id = p_user;
$$;

-- Grants: helpers are internal; the toggle is for signed-in couples; the batch is server-only.
revoke execute on function checklist_items_check() from public, anon, authenticated;
revoke execute on function seed_checklist(uuid) from public, anon, authenticated;
revoke execute on function couple_projects_seed_checklist() from public, anon, authenticated;
revoke execute on function couple_projects_redate_checklist() from public, anon, authenticated;
revoke execute on function checklist_complete_category(uuid, text) from public, anon, authenticated;
revoke execute on function project_needs_checklist() from public, anon, authenticated;
revoke execute on function budget_items_checklist() from public, anon, authenticated;
revoke execute on function set_task_reminders(boolean) from public, anon;
grant execute on function set_task_reminders(boolean) to authenticated;
revoke execute on function checklist_reminder_batch(int) from public, anon, authenticated;
revoke execute on function mark_task_reminded(uuid, uuid) from public, anon, authenticated;
grant execute on function seed_checklist(uuid) to service_role;
grant execute on function checklist_reminder_batch(int) to service_role;
grant execute on function mark_task_reminded(uuid, uuid) to service_role;

-- 6. Backfill: every existing wedding gets its list now.
select seed_checklist(id) from couple_projects;
