-- Vendor category lock (vendor-category-lock-spec.md).
--   1. vendors.category_locked_at: "What you do" is locked once saved. The database refuses a
--      change while it's locked, whichever client writes it.
--   2. threads.category: the category a post was sent for, so a lead stays in its category even if
--      the vendor later changes theirs (the couple's per-category cap and estimate cards use it).
--   3. A category change marks the vendor's unanswered old-category leads 'category_changed':
--      still visible to the vendor, read-only, and out of the couple's slots.
--   4. vendor_category_change_requests + vendor request/cancel functions.
--   5. Admin: list, release/decline, direct release; "Needs you" count; assignments.
-- Additive except two check constraints that grow (admin_assignments.target_type).

-- 1. Lock -----------------------------------------------------------------------------------------

alter table vendors add column if not exists category_locked_at timestamptz;
comment on column vendors.category_locked_at is
  'Set when the vendor saves a category. While set, the category cannot change; a Knotly admin clears it (release) so the vendor can choose again.';

-- Every vendor that already has a category is locked (D4).
update vendors set category_locked_at = coalesce(updated_at, now())
 where category is not null and category_locked_at is null;

-- Users can't write category_locked_at (it isn't in the column grants); this trigger sets it.
-- Fires only when category is in the insert/update, so other saves (publish, prices) never lock or
-- unlock it, and an admin release (category_locked_at only) passes through.
create function vendors_category_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.category is not null then
      new.category_locked_at := now();
    end if;
    return new;
  end if;
  if old.category_locked_at is not null and new.category is distinct from old.category then
    raise exception 'Your category is locked. Request a change instead.' using errcode = 'KN409';
  end if;
  if old.category_locked_at is null and new.category is not null then
    new.category_locked_at := now();
  end if;
  return new;
end $$;
revoke execute on function vendors_category_lock() from public, anon, authenticated;
create trigger vendors_category_lock before insert or update of category on vendors
  for each row execute function vendors_category_lock();

-- 2. threads.category -----------------------------------------------------------------------------

alter table threads add column if not exists category text;
comment on column threads.category is
  'For posts: the category the couple asked for when this vendor was matched. Kept when the vendor changes category.';

update threads t set category = v.category
  from vendors v
 where v.id = t.vendor_id and t.origin = 'post' and t.category is null;

create function threads_fill_category() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.category is null and new.origin = 'post' then
    select category into new.category from vendors where id = new.vendor_id;
  end if;
  return new;
end $$;
revoke execute on function threads_fill_category() from public, anon, authenticated;
create trigger threads_fill_category before insert on threads
  for each row execute function threads_fill_category();

create index if not exists threads_vendor_category on threads (vendor_id, category) where origin = 'post';

-- 3. Old-category leads after a change ------------------------------------------------------------
-- Unanswered posts (no estimate yet) in the old category: read-only for the vendor and no longer one
-- of the couple's slots (posting.ts counts only queued/open). Threads with an estimate, and
-- connected conversations, stay as they are (D7). Lead fees are never refunded (D8).

create function vendors_category_switched() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.category is not null and new.category is distinct from old.category then
    update threads t set status = 'category_changed'
     where t.vendor_id = new.id
       and t.origin = 'post'
       and t.category = old.category
       and t.status in ('queued', 'open', 'locked', 'waiting_credits')
       and not exists (select 1 from quotes q where q.thread_id = t.id);
  end if;
  return null;
end $$;
revoke execute on function vendors_category_switched() from public, anon, authenticated;
create trigger vendors_category_switched after update of category on vendors
  for each row execute function vendors_category_switched();

-- No estimate and no vendor message (by hand or by the agent) on such a lead. SQLSTATE KN403.
create function guard_thread_category_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'messages' and new.sender not in ('vendor', 'vendor_agent') then
    return new;
  end if;
  if exists (select 1 from threads where id = new.thread_id and status = 'category_changed') then
    raise exception 'You changed your category, so you can''t respond to this lead.' using errcode = 'KN403';
  end if;
  return new;
end $$;
revoke execute on function guard_thread_category_changed() from public, anon, authenticated;
create trigger quotes_thread_category_changed before insert on quotes
  for each row execute function guard_thread_category_changed();
create trigger messages_thread_category_changed before insert on messages
  for each row execute function guard_thread_category_changed();

-- Pass on a read-only lead: hides it from Leads. Free, and the couple isn't told.
create function vendor_pass_category_changed_lead(p_thread uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update threads set status = 'passed'
   where id = p_thread and vendor_id = auth.uid() and status = 'category_changed';
  if not found then
    raise exception 'lead not found' using errcode = '42501';
  end if;
end $$;
revoke execute on function vendor_pass_category_changed_lead(uuid) from public, anon;
grant execute on function vendor_pass_category_changed_lead(uuid) to authenticated;

-- 4. Change requests ------------------------------------------------------------------------------

create table vendor_category_change_requests (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors on delete cascade,
  from_category text not null references vendor_categories (slug),
  to_category text not null references vendor_categories (slug),
  vendor_note text check (char_length(vendor_note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'released', 'declined', 'cancelled')),
  decided_by uuid references profiles on delete set null,
  decided_at timestamptz,
  admin_note text check (char_length(admin_note) <= 1000),
  created_at timestamptz not null default now(),
  check (from_category <> to_category)
);
create unique index vendor_category_one_pending
  on vendor_category_change_requests (vendor_id) where status = 'pending';
create index on vendor_category_change_requests (status, created_at);
alter table vendor_category_change_requests enable row level security;

-- Vendors read their own; every write goes through the functions below.
create policy "vendor reads own category requests" on vendor_category_change_requests
  for select to authenticated using (vendor_id = auth.uid());

create function vendor_request_category_change(p_to text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v vendors;
  v_id uuid;
begin
  select * into v from vendors where id = auth.uid();
  if v.id is null then
    raise exception 'Save your business first.' using errcode = '42501';
  end if;
  if v.category_locked_at is null then
    raise exception 'Your category isn''t locked. Choose it on the Business page.';
  end if;
  if p_to is null or p_to = v.category then
    raise exception 'Choose a different category.';
  end if;
  if not exists (select 1 from vendor_categories where slug = p_to and active) then
    raise exception 'That category isn''t available.';
  end if;
  if exists (select 1 from vendor_category_change_requests where vendor_id = v.id and status = 'pending') then
    raise exception 'You already have a request waiting.' using errcode = 'KN409';
  end if;
  insert into vendor_category_change_requests (vendor_id, from_category, to_category, vendor_note)
  values (v.id, v.category, p_to, nullif(left(trim(coalesce(p_note, '')), 500), ''))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function vendor_request_category_change(text, text) from public, anon;
grant execute on function vendor_request_category_change(text, text) to authenticated;

create function vendor_cancel_category_change(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update vendor_category_change_requests set status = 'cancelled'
   where id = p_request and vendor_id = auth.uid() and status = 'pending';
  if not found then
    raise exception 'That request isn''t waiting anymore.';
  end if;
end $$;
revoke execute on function vendor_cancel_category_change(uuid) from public, anon;
grant execute on function vendor_cancel_category_change(uuid) to authenticated;

-- 5. Admin ----------------------------------------------------------------------------------------

alter table admin_assignments drop constraint if exists admin_assignments_target_type_check;
alter table admin_assignments add constraint admin_assignments_target_type_check
  check (target_type in ('meeting', 'identity_review', 'followup', 'approval', 'category_request'));

-- Requests with what a change would touch (open leads, estimates, fees in the current category).
create function admin_category_requests(p_admin uuid, p_status text default 'pending')
returns table (
  id uuid, vendor_id uuid, business_name text, vendor_email text, slug text, metro_slug text,
  current_category text, from_category text, to_category text, vendor_note text, status text,
  created_at timestamptz, decided_at timestamptz, decided_by_name text, admin_note text,
  signed_up_at timestamptz, website text, is_test boolean,
  open_leads int, estimates int, lead_fee_cents bigint, packages int, assignee_id uuid
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform assert_admin(p_admin);
  return query
    select r.id, r.vendor_id, v.business_name, p.email, v.slug, v.metro_slug,
           v.category, r.from_category, r.to_category, r.vendor_note, r.status,
           r.created_at, r.decided_at, coalesce(d.full_name, d.email), r.admin_note,
           p.created_at, v.website, v.is_test,
           (select count(*)::int from threads t
             where t.vendor_id = r.vendor_id and t.origin = 'post' and t.category = v.category
               and t.status in ('queued', 'open', 'locked', 'waiting_credits')
               and not exists (select 1 from quotes q where q.thread_id = t.id)),
           (select count(*)::int from quotes q join threads t on t.id = q.thread_id where t.vendor_id = r.vendor_id),
           (select coalesce(-sum(w.amount_cents), 0)::bigint from wallet_transactions w
             where w.vendor_id = r.vendor_id and w.kind in ('estimate_view', 'page_lead')),
           (select count(*)::int from vendor_packages k where k.vendor_id = r.vendor_id),
           a.admin_id
      from vendor_category_change_requests r
      join vendors v on v.id = r.vendor_id
      join profiles p on p.id = r.vendor_id
      left join profiles d on d.id = r.decided_by
      left join admin_assignments a on a.target_type = 'category_request' and a.target_id = r.id::text
     where p_status is null or r.status = p_status
     order by case when r.status = 'pending' then r.created_at end asc nulls last, r.created_at desc
     limit 500;
end $$;
revoke execute on function admin_category_requests(uuid, text) from public, anon, authenticated;
grant execute on function admin_category_requests(uuid, text) to service_role;

-- Release or decline a pending request. Decided once: two admins at once → the second gets an error.
-- Release clears the lock; the vendor then chooses the category themselves (D1).
create function admin_decide_category_request(p_admin uuid, p_request uuid, p_release boolean, p_note text)
returns uuid -- the vendor
language plpgsql security definer set search_path = public as $$
declare
  r vendor_category_change_requests;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 1000), '');
begin
  perform assert_admin(p_admin);
  if not p_release and v_note is null then
    raise exception 'Add a note for the vendor.';
  end if;
  update vendor_category_change_requests
     set status = case when p_release then 'released' else 'declined' end,
         decided_by = p_admin, decided_at = now(), admin_note = v_note
   where id = p_request and status = 'pending'
  returning * into r;
  if r.id is null then
    raise exception 'This request was already decided.' using errcode = 'KN409';
  end if;
  if p_release then
    update vendors set category_locked_at = null where id = r.vendor_id;
  end if;
  delete from admin_assignments where target_type = 'category_request' and target_id = r.id::text;
  perform admin_log(p_admin,
                    case when p_release then 'category_release' else 'category_decline' end,
                    'vendor', r.vendor_id::text, v_note,
                    jsonb_build_object('category', r.from_category, 'request', r.id),
                    jsonb_build_object('requested', r.to_category, 'locked', not p_release));
  return r.vendor_id;
end $$;
revoke execute on function admin_decide_category_request(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function admin_decide_category_request(uuid, uuid, boolean, text) to service_role;

-- Release without a request (e.g. after a call). Closes a pending request as released, if any.
create function admin_release_vendor_category(p_admin uuid, p_vendor uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_note text := nullif(left(trim(coalesce(p_note, '')), 1000), '');
  v_cat text;
begin
  perform assert_admin(p_admin);
  if v_note is null then
    raise exception 'Add a note saying why.';
  end if;
  update vendors set category_locked_at = null
   where id = p_vendor and category_locked_at is not null
  returning category into v_cat;
  if v_cat is null then
    raise exception 'This vendor''s category isn''t locked.';
  end if;
  update vendor_category_change_requests
     set status = 'released', decided_by = p_admin, decided_at = now(), admin_note = v_note
   where vendor_id = p_vendor and status = 'pending';
  perform admin_log(p_admin, 'category_release', 'vendor', p_vendor::text, v_note,
                    jsonb_build_object('category', v_cat), jsonb_build_object('locked', false));
end $$;
revoke execute on function admin_release_vendor_category(uuid, uuid, text) from public, anon, authenticated;
grant execute on function admin_release_vendor_category(uuid, uuid, text) to service_role;

-- "Needs you": same as 20261208160000_admin_dashboard.sql, plus category change requests.
create or replace function admin_queue_counts(p_admin uuid, p_include_test boolean default false)
returns table (item text, total int, unassigned int, mine int, oldest_at timestamptz, red boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_owner boolean := is_owner(p_admin);
begin
  perform assert_admin(p_admin);
  return query
  with tv as (select id from vendors where is_test and not p_include_test),
  asg as (select target_type, target_id, admin_id from admin_assignments),
  calls_req as (
    select m.id, m.requested_at as at from admin_meetings m
     where m.status = 'requested' and m.vendor_id not in (select id from tv)),
  calls_nohost as (
    select m.id, m.scheduled_at as at from admin_meetings m
     where m.status = 'scheduled' and m.host_admin_id is null and m.vendor_id not in (select id from tv)),
  calls_today as (
    select m.id, m.scheduled_at as at from admin_meetings m
     where m.status = 'scheduled' and m.vendor_id not in (select id from tv)
       and (m.scheduled_at at time zone 'America/New_York')::date <= (now() at time zone 'America/New_York')::date),
  docs as (
    select r.vendor_id as id, r.submitted_at as at from vendor_verifications r
     where r.identity_status = 'in_review' and r.vendor_id not in (select id from tv)),
  held as (
    select l.id, l.created_at as at from vendor_leads l
     where l.status = 'held' and l.vendor_id not in (select id from tv)),
  spam as (
    select s.id, s.created_at as at from lead_spam_reports s where s.status = 'pending'),
  appr as (
    select a.id, a.created_at as at from owner_approval_requests a where a.status = 'pending' and v_owner),
  catreq as (
    select c.id, c.created_at as at from vendor_category_change_requests c
     where c.status = 'pending' and c.vendor_id not in (select id from tv))
  select 'calls_requested', count(*)::int,
         count(*) filter (where not exists (select 1 from asg where target_type = 'meeting' and target_id = c.id::text))::int,
         count(*) filter (where exists (select 1 from asg where target_type = 'meeting' and target_id = c.id::text and admin_id = p_admin))::int,
         min(c.at), coalesce(min(c.at) < now() - interval '2 days', false)
    from calls_req c
  union all
  select 'calls_no_host', count(*)::int, count(*)::int, 0, min(c.at),
         coalesce(min(c.at) < now() + interval '24 hours', false)
    from calls_nohost c
  union all
  select 'calls_today', count(*)::int,
         count(*) filter (where not exists (select 1 from asg where target_type = 'meeting' and target_id = c.id::text))::int,
         count(*) filter (where exists (select 1 from asg where target_type = 'meeting' and target_id = c.id::text and admin_id = p_admin))::int,
         min(c.at), coalesce(min(c.at) < now() - interval '1 hour', false)
    from calls_today c
  union all
  select 'documents', count(*)::int,
         count(*) filter (where not exists (select 1 from asg where target_type = 'identity_review' and target_id = d.id::text))::int,
         count(*) filter (where exists (select 1 from asg where target_type = 'identity_review' and target_id = d.id::text and admin_id = p_admin))::int,
         min(d.at), coalesce(min(d.at) < now() - interval '2 days', false)
    from docs d
  union all
  select 'held_leads', count(*)::int, count(*)::int, 0, min(h.at), coalesce(min(h.at) < now() - interval '3 days', false)
    from held h
  union all
  select 'spam_reports', count(*)::int, count(*)::int, 0, min(s.at), coalesce(min(s.at) < now() - interval '2 days', false)
    from spam s
  union all
  select 'approvals', count(*)::int,
         count(*) filter (where not exists (select 1 from asg where target_type = 'approval' and target_id = a.id::text))::int,
         count(*) filter (where exists (select 1 from asg where target_type = 'approval' and target_id = a.id::text and admin_id = p_admin))::int,
         min(a.at), coalesce(min(a.at) < now() - interval '1 day', false)
    from appr a
  union all
  select 'category_requests', count(*)::int,
         count(*) filter (where not exists (select 1 from asg where target_type = 'category_request' and target_id = c.id::text))::int,
         count(*) filter (where exists (select 1 from asg where target_type = 'category_request' and target_id = c.id::text and admin_id = p_admin))::int,
         min(c.at), coalesce(min(c.at) < now() - interval '2 days', false)
    from catreq c;
end $$;
revoke execute on function admin_queue_counts(uuid, boolean) from public, anon, authenticated;
grant execute on function admin_queue_counts(uuid, boolean) to service_role;
