-- Tasks & Checklist: assign a task to someone from the Guest List (maid of honor, a parent…).
-- A task has at most one assignee: a couple member (assignee_id) or a guest (assignee_guest_id).
-- RLS unchanged: checklist_items stays owner/partner only; guests are names, not accounts, and see nothing.
alter table checklist_items
  add column if not exists assignee_guest_id uuid references guests on delete set null;
alter table checklist_items
  add constraint checklist_items_one_assignee check (assignee_id is null or assignee_guest_id is null);
create index if not exists checklist_items_guest on checklist_items (assignee_guest_id) where assignee_guest_id is not null;

-- The guest must be on this wedding's guest list (same check style as members, KN422).
create or replace function checklist_items_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and not exists (
    select 1 from couple_project_members where project_id = new.project_id and user_id = new.assignee_id
  ) then
    raise exception 'Assign the task to someone on your wedding.' using errcode = 'KN422';
  end if;
  if new.assignee_guest_id is not null and not exists (
    select 1 from guests g join guest_households h on h.id = g.household_id
     where g.id = new.assignee_guest_id and h.project_id = new.project_id
  ) then
    raise exception 'Assign the task to someone on your guest list.' using errcode = 'KN422';
  end if;
  new.updated_at := now();
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then new.done_at := now(); end if;
  if new.status <> 'done' then new.done_at := null; end if;
  return new;
end;
$$;
revoke execute on function checklist_items_check() from public, anon, authenticated;

-- Weekly email: tasks given to a guest still go to the couple (they're the ones following up),
-- labelled with the guest's name.
create or replace function checklist_reminder_batch(p_limit int default 200)
returns table (project_id uuid, user_id uuid, email text, full_name text, partner_names text, wedding_date date, tasks jsonb)
language sql stable security definer set search_path = public as $$
  select m.project_id, m.user_id, pr.email, pr.full_name, cp.partner_names, cp.wedding_date,
         jsonb_agg(jsonb_build_object(
                     'title', i.title, 'due', i.due_date,
                     'mine', coalesce(i.assignee_id = m.user_id, false),
                     'helper', nullif(trim(g.first_name || ' ' || g.last_name), ''))
                   order by i.due_date, i.title)
    from couple_project_members m
    join profiles pr on pr.id = m.user_id
    join couple_projects cp on cp.id = m.project_id
    join checklist_items i on i.project_id = m.project_id
    left join guests g on g.id = i.assignee_guest_id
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
revoke execute on function checklist_reminder_batch(int) from public, anon, authenticated;
grant execute on function checklist_reminder_batch(int) to service_role;
