-- Admin dashboard, steps 1–8 (admin-dashboard-spec.md).
--   1. Admin levels: admin (day-to-day) and owner (also wallet adjustments over $20, revoking
--      verification, test-vendor flag, settings, team). assert_owner() next to assert_admin().
--   2. admin_audit_log: insert-only record of every admin action.
--   3. admin_assignments: "Take it" / "Assign to…" for meetings, document reviews, follow-ups.
--   4. owner_approval_requests: an admin asks an owner to run an owner-only action.
--   5. admin_meetings: owner calls (created when a vendor clicks "I've booked").
--   6. vendor_onboarding_events: first time each onboarding step was done (funnel timings).
--   7. admin_notes, nudge_sends, onboarding email opt-out.
--   8. Read functions for the admin home (vendor facts, needs-you counts, money summary).
-- Additive only. Every function checks the admin itself; the app calls them with the service role.

-- 1. Admin levels ---------------------------------------------------------------------------------

alter table profiles
  add column if not exists admin_level text check (admin_level in ('admin', 'owner')),
  add column if not exists admin_digest_opt_out boolean not null default false,
  add column if not exists onboarding_emails_opt_out boolean not null default false;
comment on column profiles.admin_level is
  'For role = admin only. owner can also adjust wallets over $20, revoke verification, set test vendors, change settings and manage admins. Null = admin.';

-- Today's admins: if there is exactly one, they become the owner. With more than one, nobody is
-- promoted automatically (set the owner by hand: docs/human-input/db.md).
update profiles set admin_level = 'owner'
 where role = 'admin'
   and admin_level is null
   and (select count(*) from profiles where role = 'admin') = 1;
update profiles set admin_level = 'admin' where role = 'admin' and admin_level is null;

create function is_owner(p_admin uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = p_admin and role = 'admin' and admin_level = 'owner');
$$;
revoke execute on function is_owner(uuid) from public, anon, authenticated;
grant execute on function is_owner(uuid) to service_role;

create function assert_owner(p_admin uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_owner(p_admin) then
    raise exception 'Only a Knotly owner can do this.' using errcode = '42501';
  end if;
end $$;
revoke execute on function assert_owner(uuid) from public, anon, authenticated;

-- 2. Audit log ------------------------------------------------------------------------------------

create table admin_audit_log (
  id bigserial primary key,
  admin_id uuid references profiles on delete set null,
  admin_level text,
  action text not null check (char_length(action) between 2 and 60),
  target_type text check (char_length(target_type) <= 40),
  target_id text check (char_length(target_id) <= 80),
  reason text check (char_length(reason) <= 2000),
  approved_by uuid references profiles on delete set null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index on admin_audit_log (created_at desc);
create index on admin_audit_log (target_type, target_id, created_at desc);
create index on admin_audit_log (admin_id, created_at desc);
alter table admin_audit_log enable row level security; -- no policies: server only

-- Insert-only, even for the service role.
create function admin_audit_log_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'admin_audit_log is insert-only';
end $$;
create trigger admin_audit_log_no_update before update or delete on admin_audit_log
  for each row execute function admin_audit_log_immutable();

create function admin_log(
  p_admin uuid, p_action text, p_target_type text, p_target_id text,
  p_reason text default null, p_before jsonb default null, p_after jsonb default null, p_approved_by uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  insert into admin_audit_log (admin_id, admin_level, action, target_type, target_id, reason, before, after, approved_by)
  select p_admin, coalesce(admin_level, 'admin'), p_action, p_target_type, p_target_id,
         nullif(trim(coalesce(p_reason, '')), ''), p_before, p_after, p_approved_by
    from profiles where id = p_admin;
end $$;
revoke execute on function admin_log(uuid, text, text, text, text, jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function admin_log(uuid, text, text, text, text, jsonb, jsonb, uuid) to service_role;

-- 3. Team -----------------------------------------------------------------------------------------

create function admin_team(p_admin uuid)
returns table (id uuid, full_name text, email text, admin_level text, digest_opt_out boolean, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
#variable_conflict use_column
begin
  perform assert_admin(p_admin);
  return query
    select p.id, p.full_name, p.email, coalesce(p.admin_level, 'admin'), p.admin_digest_opt_out, u.last_sign_in_at
      from profiles p left join auth.users u on u.id = p.id
     where p.role = 'admin'
     order by (p.admin_level = 'owner') desc, coalesce(p.full_name, p.email);
end $$;
revoke execute on function admin_team(uuid) from public, anon, authenticated;
grant execute on function admin_team(uuid) to service_role;

-- Make an existing Knotly account an admin. The account must be empty: no business saved and no
-- wedding (a working vendor or couple account is never turned into an admin).
create function owner_add_admin(p_owner uuid, p_email text, p_level text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_role text;
begin
  perform assert_owner(p_owner);
  if p_level not in ('admin', 'owner') then raise exception 'Pick admin or owner.'; end if;
  select id, role into v_id, v_role from profiles where lower(email) = lower(trim(p_email)) limit 1;
  if v_id is null then
    raise exception 'No Knotly account uses that email. Ask them to sign up first.';
  end if;
  if v_role = 'admin' then raise exception 'They are already an admin.'; end if;
  if exists (select 1 from vendors where id = v_id) or exists (select 1 from couple_projects where couple_id = v_id) then
    raise exception 'That account already has a business or a wedding. Use a separate email for admin work.';
  end if;
  update profiles set role = 'admin', admin_level = p_level, is_guest = false where id = v_id;
  perform admin_log(p_owner, 'team_add', 'profile', v_id::text, null,
                    jsonb_build_object('role', v_role), jsonb_build_object('role', 'admin', 'admin_level', p_level));
  return v_id;
end $$;
revoke execute on function owner_add_admin(uuid, text, text) from public, anon, authenticated;
grant execute on function owner_add_admin(uuid, text, text) to service_role;

-- Change level, or remove (back to guest). There is always at least one owner.
create function owner_set_admin(p_owner uuid, p_target uuid, p_level text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
begin
  perform assert_owner(p_owner);
  select coalesce(admin_level, 'admin') into v_old from profiles where id = p_target and role = 'admin';
  if v_old is null then raise exception 'Not an admin.'; end if;
  if p_level not in ('admin', 'owner', 'removed') then raise exception 'Unknown level.'; end if;
  if v_old = 'owner' and p_level <> 'owner'
     and (select count(*) from profiles where role = 'admin' and admin_level = 'owner') <= 1 then
    raise exception 'Knotly needs at least one owner. Make someone else an owner first.';
  end if;
  if p_level = 'removed' then
    update profiles set role = 'guest', admin_level = null where id = p_target;
    delete from admin_assignments where admin_id = p_target;
  else
    update profiles set admin_level = p_level where id = p_target;
  end if;
  perform admin_log(p_owner, case when p_level = 'removed' then 'team_remove' else 'team_level' end,
                    'profile', p_target::text, null,
                    jsonb_build_object('admin_level', v_old), jsonb_build_object('admin_level', p_level));
end $$;
revoke execute on function owner_set_admin(uuid, uuid, text) from public, anon, authenticated;
grant execute on function owner_set_admin(uuid, uuid, text) to service_role;

create function admin_set_digest(p_admin uuid, p_opt_out boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  update profiles set admin_digest_opt_out = p_opt_out where id = p_admin;
end $$;
revoke execute on function admin_set_digest(uuid, boolean) from public, anon, authenticated;
grant execute on function admin_set_digest(uuid, boolean) to service_role;

-- 4. Assignments ----------------------------------------------------------------------------------
-- target_type: meeting (admin_meetings.id), identity_review (vendor id), followup (vendor id),
-- approval (owner_approval_requests.id).

create table admin_assignments (
  target_type text not null check (target_type in ('meeting', 'identity_review', 'followup', 'approval')),
  target_id text not null check (char_length(target_id) <= 80),
  admin_id uuid not null references profiles on delete cascade,
  assigned_by uuid references profiles on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (target_type, target_id)
);
create index on admin_assignments (admin_id);
alter table admin_assignments enable row level security; -- server only

-- "Take it": only if nobody has it. Returns who has it now (me, or whoever got there first).
create function admin_take(p_admin uuid, p_type text, p_id text)
returns table (admin_id uuid, assigned_at timestamptz, mine boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform assert_admin(p_admin);
  insert into admin_assignments (target_type, target_id, admin_id, assigned_by)
  values (p_type, p_id, p_admin, p_admin)
  on conflict (target_type, target_id) do nothing;
  if found then
    perform admin_log(p_admin, 'take', p_type, p_id);
    -- Taking a call makes you its host.
    if p_type = 'meeting' then
      update admin_meetings set host_admin_id = p_admin, updated_at = now()
       where id::text = p_id and status in ('requested', 'scheduled');
    end if;
  end if;
  return query
    select a.admin_id, a.assigned_at, a.admin_id = p_admin
      from admin_assignments a where a.target_type = p_type and a.target_id = p_id;
end $$;
revoke execute on function admin_take(uuid, text, text) from public, anon, authenticated;
grant execute on function admin_take(uuid, text, text) to service_role;

-- "Assign to…" (or null to unassign). Overrides whoever had it; logged with before/after.
create function admin_assign(p_admin uuid, p_type text, p_id text, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old uuid;
begin
  perform assert_admin(p_admin);
  if p_to is not null and not exists (select 1 from profiles where id = p_to and role = 'admin') then
    raise exception 'That person is not an admin.';
  end if;
  if p_type = 'approval' and p_to is not null and not is_owner(p_to) then
    raise exception 'Approvals go to an owner.';
  end if;
  select a.admin_id into v_old from admin_assignments a where a.target_type = p_type and a.target_id = p_id;
  if p_to is null then
    delete from admin_assignments where target_type = p_type and target_id = p_id;
  else
    insert into admin_assignments (target_type, target_id, admin_id, assigned_by)
    values (p_type, p_id, p_to, p_admin)
    on conflict (target_type, target_id) do update
      set admin_id = excluded.admin_id, assigned_by = excluded.assigned_by, assigned_at = now();
  end if;
  -- A call's assignee is its host.
  if p_type = 'meeting' then
    update admin_meetings set host_admin_id = p_to, updated_at = now()
     where id::text = p_id and status in ('requested', 'scheduled');
  end if;
  perform admin_log(p_admin, 'assign', p_type, p_id, null,
                    jsonb_build_object('admin_id', v_old), jsonb_build_object('admin_id', p_to));
end $$;
revoke execute on function admin_assign(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function admin_assign(uuid, text, text, uuid) to service_role;

-- 5. Owner approvals ------------------------------------------------------------------------------
-- The app runs the action itself once an owner approves (so it goes through the same code as a
-- direct owner action). Deciding is atomic: a request is decided once.

create table owner_approval_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references profiles on delete cascade,
  action text not null check (action in ('wallet_adjust', 'revoke_verification', 'set_test_vendor')),
  vendor_id uuid not null references vendors on delete cascade,
  payload jsonb not null default '{}',
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'failed')),
  decided_by uuid references profiles on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  created_at timestamptz not null default now()
);
create index on owner_approval_requests (status, created_at);
alter table owner_approval_requests enable row level security; -- server only

create function admin_request_approval(p_admin uuid, p_action text, p_vendor uuid, p_payload jsonb, p_reason text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  perform assert_admin(p_admin);
  insert into owner_approval_requests (requested_by, action, vendor_id, payload, reason)
  values (p_admin, p_action, p_vendor, coalesce(p_payload, '{}'), trim(p_reason))
  returning id into v_id;
  perform admin_log(p_admin, 'approval_requested', 'vendor', p_vendor::text, p_reason, null,
                    jsonb_build_object('request', v_id, 'action', p_action, 'payload', p_payload));
  return v_id;
end $$;
revoke execute on function admin_request_approval(uuid, text, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function admin_request_approval(uuid, text, uuid, jsonb, text) to service_role;

-- Claim the decision. Returns the request when this call decided it; nothing if it was already decided.
create function owner_decide_approval(p_owner uuid, p_request uuid, p_approve boolean, p_note text)
returns setof owner_approval_requests
language plpgsql security definer set search_path = public as $$
declare
  r owner_approval_requests;
begin
  perform assert_owner(p_owner);
  update owner_approval_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = p_owner, decided_at = now(), decision_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_request and status = 'pending'
  returning * into r;
  if r.id is null then return; end if;
  delete from admin_assignments where target_type = 'approval' and target_id = p_request::text;
  if not p_approve then
    perform admin_log(p_owner, 'approval_rejected', 'vendor', r.vendor_id::text, p_note, null,
                      jsonb_build_object('request', r.id, 'requested_by', r.requested_by));
  end if;
  return next r;
end $$;
revoke execute on function owner_decide_approval(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function owner_decide_approval(uuid, uuid, boolean, text) to service_role;

-- The action failed after approval (e.g. the balance changed): mark it so it doesn't look done.
create function owner_mark_approval_failed(p_owner uuid, p_request uuid, p_error text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_owner(p_owner);
  update owner_approval_requests set status = 'failed', decision_note = left(p_error, 1000)
   where id = p_request and status = 'approved';
end $$;
revoke execute on function owner_mark_approval_failed(uuid, uuid, text) from public, anon, authenticated;
grant execute on function owner_mark_approval_failed(uuid, uuid, text) to service_role;

-- Wallet adjustment with the $20 limit for admins. p_approved_by: the owner who approved an
-- admin's request (then the limit doesn't apply and both are in the log).
create function admin_wallet_adjust(p_admin uuid, p_vendor uuid, p_cents int, p_note text, p_approved_by uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_owner boolean := is_owner(p_admin) or (p_approved_by is not null and is_owner(p_approved_by));
begin
  perform assert_admin(p_admin);
  if abs(coalesce(p_cents, 0)) > 2000 and not v_owner then
    raise exception 'Adjustments over $20 need an owner. Request owner approval.' using errcode = '42501';
  end if;
  perform admin_adjust_wallet(p_vendor, p_cents, p_note, p_admin);
  perform admin_log(p_admin, 'wallet_adjust', 'vendor', p_vendor::text, p_note, null,
                    jsonb_build_object('cents', p_cents), p_approved_by);
end $$;
revoke execute on function admin_wallet_adjust(uuid, uuid, int, text, uuid) from public, anon, authenticated;
grant execute on function admin_wallet_adjust(uuid, uuid, int, text, uuid) to service_role;

-- Test-vendor flag (owner only, or an owner-approved request).
create function owner_set_test_vendor(p_admin uuid, p_vendor uuid, p_is_test boolean, p_reason text, p_approved_by uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old boolean;
begin
  perform assert_admin(p_admin);
  if not is_owner(p_admin) and not (p_approved_by is not null and is_owner(p_approved_by)) then
    raise exception 'Only a Knotly owner can do this.' using errcode = '42501';
  end if;
  select is_test into v_old from vendors where id = p_vendor;
  if v_old is null then raise exception 'Vendor not found.'; end if;
  update vendors set is_test = p_is_test where id = p_vendor;
  perform admin_log(p_admin, 'set_test_vendor', 'vendor', p_vendor::text, p_reason,
                    jsonb_build_object('is_test', v_old), jsonb_build_object('is_test', p_is_test), p_approved_by);
end $$;
revoke execute on function owner_set_test_vendor(uuid, uuid, boolean, text, uuid) from public, anon, authenticated;
grant execute on function owner_set_test_vendor(uuid, uuid, boolean, text, uuid) to service_role;

-- 6. Meetings -------------------------------------------------------------------------------------

create table admin_meetings (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors on delete cascade,
  type text not null default 'owner_call' check (type in ('owner_call', 'onboarding_help', 'demo')),
  status text not null default 'requested'
    check (status in ('requested', 'scheduled', 'completed', 'no_show', 'cancelled')),
  requested_at timestamptz not null default now(),
  scheduled_at timestamptz,
  duration_min int not null default 15 check (duration_min between 5 and 180),
  meet_url text check (meet_url ~ '^https://meet\.google\.com/[a-z0-9-]+$' or meet_url is null),
  host_admin_id uuid references profiles on delete set null,
  outcome_notes text check (char_length(outcome_notes) <= 2000),
  completed_by uuid references profiles on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on admin_meetings (status, scheduled_at);
create index on admin_meetings (vendor_id, created_at desc);
-- One open owner call per vendor.
create unique index admin_meetings_one_open on admin_meetings (vendor_id, type)
  where status in ('requested', 'scheduled');
alter table admin_meetings enable row level security; -- server only

-- The vendor's "I've booked" (vendor_mark_call_booked) and the admin's "Mark call done"
-- (admin_mark_call_done) keep working as before; this trigger keeps admin_meetings in step.
create function vendor_verifications_meetings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.call_status = 'booked' and (tg_op = 'INSERT' or old.call_status is distinct from 'booked') then
    insert into admin_meetings (vendor_id, type, status, requested_at)
    values (new.vendor_id, 'owner_call', 'requested', coalesce(new.call_booked_at, now()))
    on conflict (vendor_id, type) where status in ('requested', 'scheduled') do nothing;
  elsif new.call_status = 'done' and (tg_op = 'INSERT' or old.call_status is distinct from 'done') then
    update admin_meetings
       set status = 'completed', completed_at = coalesce(new.call_done_at, now()), completed_by = new.call_done_by,
           outcome_notes = coalesce(outcome_notes, new.call_notes), updated_at = now()
     where vendor_id = new.vendor_id and type = 'owner_call' and status in ('requested', 'scheduled');
    if not found then
      insert into admin_meetings (vendor_id, type, status, requested_at, completed_at, completed_by, outcome_notes)
      values (new.vendor_id, 'owner_call', 'completed', coalesce(new.call_booked_at, new.call_done_at, now()),
              coalesce(new.call_done_at, now()), new.call_done_by, new.call_notes);
    end if;
  end if;
  return new;
end $$;
revoke execute on function vendor_verifications_meetings() from public, anon, authenticated;
create trigger vendor_verifications_meetings after insert or update of call_status on vendor_verifications
  for each row execute function vendor_verifications_meetings();

-- Backfill from today's verification rows.
insert into admin_meetings (vendor_id, type, status, requested_at)
select vendor_id, 'owner_call', 'requested', coalesce(call_booked_at, updated_at)
  from vendor_verifications where call_status = 'booked';
insert into admin_meetings (vendor_id, type, status, requested_at, completed_at, completed_by, outcome_notes)
select vendor_id, 'owner_call', 'completed', coalesce(call_booked_at, call_done_at, updated_at),
       coalesce(call_done_at, updated_at), call_done_by, call_notes
  from vendor_verifications where call_status = 'done';

-- Enter the time (and Meet link) from Google Calendar. Taking the call makes you the host unless
-- someone else already is.
create function admin_schedule_meeting(p_admin uuid, p_meeting uuid, p_at timestamptz, p_duration int, p_meet_url text, p_host uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  m admin_meetings;
begin
  perform assert_admin(p_admin);
  select * into m from admin_meetings where id = p_meeting for update;
  if m.id is null then raise exception 'Meeting not found.'; end if;
  if m.status not in ('requested', 'scheduled') then raise exception 'This call is already closed.'; end if;
  if p_at is null then raise exception 'Enter the call time.'; end if;
  if p_host is not null and not exists (select 1 from profiles where id = p_host and role = 'admin') then
    raise exception 'The host must be an admin.';
  end if;
  update admin_meetings
     set status = 'scheduled', scheduled_at = p_at, duration_min = coalesce(p_duration, duration_min),
         meet_url = nullif(trim(coalesce(p_meet_url, '')), ''),
         host_admin_id = coalesce(p_host, host_admin_id, p_admin), updated_at = now()
   where id = p_meeting;
  insert into admin_assignments (target_type, target_id, admin_id, assigned_by)
  values ('meeting', p_meeting::text, coalesce(p_host, m.host_admin_id, p_admin), p_admin)
  on conflict (target_type, target_id) do update set admin_id = excluded.admin_id, assigned_by = excluded.assigned_by, assigned_at = now();
  perform admin_log(p_admin, 'meeting_scheduled', 'meeting', p_meeting::text, null,
                    jsonb_build_object('status', m.status, 'scheduled_at', m.scheduled_at, 'host', m.host_admin_id),
                    jsonb_build_object('scheduled_at', p_at, 'host', coalesce(p_host, m.host_admin_id, p_admin)));
end $$;
revoke execute on function admin_schedule_meeting(uuid, uuid, timestamptz, int, text, uuid) from public, anon, authenticated;
grant execute on function admin_schedule_meeting(uuid, uuid, timestamptz, int, text, uuid) to service_role;

-- No-show or cancelled. The vendor can book again ("I've booked" works once more).
-- Completing goes through admin_mark_call_done (the trigger closes the meeting).
create function admin_close_meeting(p_admin uuid, p_meeting uuid, p_status text, p_notes text) returns int
language plpgsql security definer set search_path = public as $$
declare
  m admin_meetings;
  v_no_shows int;
begin
  perform assert_admin(p_admin);
  if p_status not in ('no_show', 'cancelled') then raise exception 'Use Mark call done to complete a call.'; end if;
  select * into m from admin_meetings where id = p_meeting for update;
  if m.id is null then raise exception 'Meeting not found.'; end if;
  if m.status not in ('requested', 'scheduled') then raise exception 'This call is already closed.'; end if;
  update admin_meetings
     set status = p_status, outcome_notes = nullif(trim(coalesce(p_notes, '')), ''),
         completed_by = p_admin, completed_at = now(), updated_at = now()
   where id = p_meeting;
  delete from admin_assignments where target_type = 'meeting' and target_id = p_meeting::text;
  if m.type = 'owner_call' then
    update vendor_verifications set call_status = 'not_started', call_booked_at = null, updated_at = now()
     where vendor_id = m.vendor_id and call_status = 'booked';
    insert into vendor_verification_events (vendor_id, actor, kind, note)
    values (m.vendor_id, p_admin, 'call_' || p_status, nullif(trim(coalesce(p_notes, '')), ''));
  end if;
  perform admin_log(p_admin, 'meeting_' || p_status, 'meeting', p_meeting::text, p_notes);
  select count(*) into v_no_shows from admin_meetings where vendor_id = m.vendor_id and status = 'no_show';
  return v_no_shows;
end $$;
revoke execute on function admin_close_meeting(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function admin_close_meeting(uuid, uuid, text, text) to service_role;

-- 7. Onboarding events, notes, nudges --------------------------------------------------------------

-- First time each step was done. 'record' = an exact time from existing data; 'sync' = noticed by
-- the admin home or the nightly digest (accurate to about a day); 'backfill' = the step was already
-- done before this migration, so its time is unknown and it's left out of the median-days figures.
create table vendor_onboarding_events (
  vendor_id uuid not null references profiles on delete cascade,
  step text not null check (char_length(step) between 2 and 40),
  at timestamptz not null default now(),
  source text not null default 'sync' check (source in ('record', 'sync', 'backfill')),
  primary key (vendor_id, step)
);
create index on vendor_onboarding_events (step, at);
alter table vendor_onboarding_events enable row level security; -- server only

insert into app_settings (key, value) values ('onboarding_events_since', now()::text)
on conflict (key) do nothing;

-- Exact times we already have.
insert into vendor_onboarding_events (vendor_id, step, at, source)
select id, 'signed_up', created_at, 'record' from profiles where role = 'vendor' and created_at is not null
on conflict do nothing;
insert into vendor_onboarding_events (vendor_id, step, at, source)
select vendor_id, 'verification_started', least(call_booked_at, submitted_at, call_done_at), 'record'
  from vendor_verifications where coalesce(call_booked_at, submitted_at, call_done_at) is not null
on conflict do nothing;
insert into vendor_onboarding_events (vendor_id, step, at, source)
select vendor_id, 'call_done', call_done_at, 'record' from vendor_verifications where call_done_at is not null
on conflict do nothing;
insert into vendor_onboarding_events (vendor_id, step, at, source)
select vendor_id, 'identity_approved', identity_reviewed_at, 'record'
  from vendor_verifications where identity_status = 'approved' and identity_reviewed_at is not null
on conflict do nothing;
insert into vendor_onboarding_events (vendor_id, step, at, source)
select id, 'verified', verified_at, 'record' from vendors where verified_at is not null
on conflict do nothing;

-- New vendors get 'signed_up' as they become vendors.
create function profiles_onboarding_signed_up() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'vendor' and (tg_op = 'INSERT' or old.role is distinct from 'vendor') then
    insert into vendor_onboarding_events (vendor_id, step, at, source)
    values (new.id, 'signed_up', now(), 'record') on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function profiles_onboarding_signed_up() from public, anon, authenticated;
create trigger profiles_onboarding_signed_up after insert or update of role on profiles
  for each row execute function profiles_onboarding_signed_up();

-- The app computes the steps (with src/lib/readiness.ts, so the funnel and the readiness card
-- agree) and records the ones seen for the first time.
-- p_steps: [{"vendor_id": "...", "step": "...", "at": "<optional exact time>"}].
create function admin_record_onboarding_steps(p_admin uuid, p_steps jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_since timestamptz := (select value::timestamptz from app_settings where key = 'onboarding_events_since');
  v_count int;
begin
  perform assert_admin(p_admin);
  insert into vendor_onboarding_events (vendor_id, step, at, source)
  select (s->>'vendor_id')::uuid, s->>'step', coalesce((s->>'at')::timestamptz, now()),
         case when s ? 'at' then 'record'
              when p.created_at < coalesce(v_since, now()) then 'backfill'
              else 'sync' end
    from jsonb_array_elements(coalesce(p_steps, '[]')) s
    join profiles p on p.id = (s->>'vendor_id')::uuid
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function admin_record_onboarding_steps(uuid, jsonb) from public, anon, authenticated;
grant execute on function admin_record_onboarding_steps(uuid, jsonb) to service_role;

create table admin_notes (
  id bigserial primary key,
  vendor_id uuid not null references profiles on delete cascade,
  admin_id uuid references profiles on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on admin_notes (vendor_id, created_at desc);
alter table admin_notes enable row level security; -- server only

create function admin_add_note(p_admin uuid, p_vendor uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  if coalesce(trim(p_body), '') = '' then raise exception 'Write a note.'; end if;
  insert into admin_notes (vendor_id, admin_id, body) values (p_vendor, p_admin, trim(p_body));
  perform admin_log(p_admin, 'note', 'vendor', p_vendor::text);
end $$;
revoke execute on function admin_add_note(uuid, uuid, text) from public, anon, authenticated;
grant execute on function admin_add_note(uuid, uuid, text) to service_role;

create table nudge_sends (
  id bigserial primary key,
  vendor_id uuid not null references profiles on delete cascade,
  step text not null,
  admin_id uuid references profiles on delete set null,
  resend_id text,
  sent_at timestamptz not null default now()
);
create index on nudge_sends (vendor_id, sent_at desc);
alter table nudge_sends enable row level security; -- server only

-- Reserve a nudge: checks the caps (1 per 5 days, 4 before Activated, opt-out) and records it.
-- Returns false when the vendor can't be nudged now. The app sends the email after this.
create function admin_reserve_nudge(p_admin uuid, p_vendor uuid, p_step text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
begin
  perform assert_admin(p_admin);
  perform pg_advisory_xact_lock(hashtext('nudge:' || p_vendor::text));
  if exists (select 1 from profiles where id = p_vendor and (onboarding_emails_opt_out or role <> 'vendor')) then
    return null;
  end if;
  if exists (select 1 from nudge_sends where vendor_id = p_vendor and sent_at > now() - interval '5 days') then
    return null;
  end if;
  if (select count(*) from nudge_sends where vendor_id = p_vendor) >= 4 then
    return null;
  end if;
  insert into nudge_sends (vendor_id, step, admin_id) values (p_vendor, p_step, p_admin) returning id into v_id;
  perform admin_log(p_admin, 'nudge', 'vendor', p_vendor::text, null, null, jsonb_build_object('step', p_step));
  return v_id;
end $$;
revoke execute on function admin_reserve_nudge(uuid, uuid, text) from public, anon, authenticated;
grant execute on function admin_reserve_nudge(uuid, uuid, text) to service_role;

-- The email didn't go out: give the slot back.
create function admin_release_nudge(p_admin uuid, p_nudge bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  delete from nudge_sends where id = p_nudge and resend_id is null;
end $$;
revoke execute on function admin_release_nudge(uuid, bigint) from public, anon, authenticated;
grant execute on function admin_release_nudge(uuid, bigint) to service_role;

-- Unsubscribe link in nudge emails (the route checks an HMAC first).
create function set_onboarding_email_opt_out(p_user uuid) returns void
language sql security definer set search_path = public as $$
  update profiles set onboarding_emails_opt_out = true where id = p_user;
$$;
revoke execute on function set_onboarding_email_opt_out(uuid) from public, anon, authenticated;
grant execute on function set_onboarding_email_opt_out(uuid) to service_role;

-- Owners can edit nudge templates: keys nudge_template:<step>, JSON {"subject":"…","body":"…"}.
-- admin_set_setting already exists for admins; templates are owner-only.
create function owner_set_nudge_template(p_owner uuid, p_step text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_owner(p_owner);
  if p_step !~ '^[a-z_]{2,40}$' then raise exception 'Unknown step.'; end if;
  if p_value is null then
    delete from app_settings where key = 'nudge_template:' || p_step;
  else
    perform (p_value::jsonb);
    insert into app_settings (key, value, updated_by) values ('nudge_template:' || p_step, p_value, p_owner)
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform admin_log(p_owner, 'nudge_template', 'setting', p_step);
end $$;
revoke execute on function owner_set_nudge_template(uuid, text, text) from public, anon, authenticated;
grant execute on function owner_set_nudge_template(uuid, text, text) to service_role;

-- 8. Read functions for the admin pages -------------------------------------------------------------

-- One row per vendor account (role = vendor), with the facts the readiness card uses plus what the
-- admin lists show. The app turns these into steps with src/lib/readiness.ts.
create function admin_vendor_facts(p_admin uuid, p_vendor uuid default null)
returns table (
  vendor_id uuid, email text, full_name text, signed_up_at timestamptz, last_sign_in_at timestamptz,
  provider text, has_vendor_row boolean, business_name text, category text, metro_slug text,
  home_city_label text, bio_length int, has_avatar boolean, home_city_set boolean,
  packages int, portfolio_images int, knowledge_ready int, faqs int, agent_named boolean,
  contact_verified boolean, in_launch_area boolean, is_test boolean, published boolean,
  call_status text, call_booked_at timestamptz, call_done_at timestamptz,
  identity_status text, submitted_at timestamptz, has_client_review boolean, verified_at timestamptz,
  referral_code text, referrer_name text, held_leads int, no_shows int, nudges int, last_nudge_at timestamptz,
  wallet_cents int
)
language plpgsql stable security definer set search_path = public, auth as $$
#variable_conflict use_column
begin
  perform assert_admin(p_admin);
  return query
    select p.id, p.email, p.full_name, p.created_at, u.last_sign_in_at,
           coalesce(u.raw_app_meta_data->>'provider', 'email'),
           v.id is not null, v.business_name, v.category, v.metro_slug, v.home_city_label,
           coalesce(char_length(trim(v.bio)), 0), p.avatar_path is not null, v.home_place_id is not null,
           (select count(*)::int from vendor_packages x where x.vendor_id = p.id),
           (select count(*)::int from vendor_portfolio_images x where x.vendor_id = p.id),
           (select count(*)::int from vendor_knowledge x where x.vendor_id = p.id and x.kind <> 'faq' and x.status = 'ready'),
           (select count(*)::int from vendor_knowledge x where x.vendor_id = p.id and x.kind = 'faq'),
           coalesce(nullif(trim(s.agent_display_name), ''), null) is not null,
           p.email is not null or p.phone_verified,
           coalesce(v.in_launch_area, true), coalesce(v.is_test, false), coalesce(v.published, false),
           coalesce(r.call_status, 'not_started'), r.call_booked_at, r.call_done_at,
           coalesce(r.identity_status, 'not_started'), r.submitted_at,
           case when v.id is null then false else vendor_has_client_review(v.id) end,
           v.verified_at,
           ref.code, rv.business_name,
           (select count(*)::int from vendor_leads l where l.vendor_id = p.id and l.status = 'held'),
           (select count(*)::int from admin_meetings m where m.vendor_id = p.id and m.status = 'no_show'),
           (select count(*)::int from nudge_sends n where n.vendor_id = p.id),
           (select max(n.sent_at) from nudge_sends n where n.vendor_id = p.id),
           case when v.id is null then 0 else coalesce((select sum(w.amount_cents)::int from wallet_transactions w where w.vendor_id = p.id), 0) end
      from profiles p
      left join auth.users u on u.id = p.id
      left join vendors v on v.id = p.id
      left join vendor_agent_settings s on s.vendor_id = p.id
      left join vendor_verifications r on r.vendor_id = p.id
      left join vendor_referrals ref on ref.referred_vendor_id = p.id
      left join vendors rv on rv.id = ref.referrer_vendor_id
     where p.role = 'vendor'
       and (p_vendor is null or p.id = p_vendor)
     order by p.created_at desc;
end $$;
revoke execute on function admin_vendor_facts(uuid, uuid) from public, anon, authenticated;
grant execute on function admin_vendor_facts(uuid, uuid) to service_role;

-- Queue counts that don't depend on readiness (stuck vendors are counted in the app).
-- red: the oldest item is past its limit (see admin-dashboard-spec.md §2).
create function admin_queue_counts(p_admin uuid, p_include_test boolean default false)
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
    select a.id, a.created_at as at from owner_approval_requests a where a.status = 'pending' and v_owner)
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
    from appr a;
end $$;
revoke execute on function admin_queue_counts(uuid, boolean) from public, anon, authenticated;
grant execute on function admin_queue_counts(uuid, boolean) to service_role;

-- Money and other tiles for a date range.
create function admin_money_summary(p_admin uuid, p_from timestamptz, p_to timestamptz, p_include_test boolean default false)
returns table (
  topup_cents bigint, lead_fee_cents bigint, lead_credit_cents bigint, promo_cents bigint,
  wa_active int, wa_trialing int, waitlist_couples int, waitlist_vendors int
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform assert_admin(p_admin);
  return query
  with w as (
    select t.* from wallet_transactions t join vendors v on v.id = t.vendor_id
     where t.created_at >= p_from and t.created_at < p_to and (p_include_test or not v.is_test))
  select coalesce(sum(amount_cents) filter (where kind = 'topup'), 0)::bigint,
         coalesce(-sum(amount_cents) filter (where kind in ('estimate_view', 'page_lead')), 0)::bigint,
         coalesce(sum(amount_cents) filter (where kind = 'lead_credit'), 0)::bigint,
         coalesce(sum(amount_cents) filter (where kind = 'promo'), 0)::bigint,
         (select count(*)::int from vendor_subscriptions s join vendors v on v.id = s.vendor_id
           where s.status = 'active' and (p_include_test or not v.is_test)),
         (select count(*)::int from vendor_subscriptions s join vendors v on v.id = s.vendor_id
           where s.status = 'trialing' and (p_include_test or not v.is_test)),
         (select count(*)::int from waitlist where kind = 'couple' and created_at >= p_from and created_at < p_to),
         (select count(*)::int from waitlist where kind = 'vendor' and created_at >= p_from and created_at < p_to)
    from w;
end $$;
revoke execute on function admin_money_summary(uuid, timestamptz, timestamptz, boolean) from public, anon, authenticated;
grant execute on function admin_money_summary(uuid, timestamptz, timestamptz, boolean) to service_role;

-- Meetings with vendor and host names.
create function admin_meeting_list(p_admin uuid, p_vendor uuid default null)
returns table (
  id uuid, vendor_id uuid, business_name text, vendor_email text, type text, status text,
  requested_at timestamptz, scheduled_at timestamptz, duration_min int, meet_url text,
  host_admin_id uuid, host_name text, assignee_id uuid, outcome_notes text, completed_at timestamptz,
  in_launch_area boolean, is_test boolean
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform assert_admin(p_admin);
  return query
    select m.id, m.vendor_id, v.business_name, p.email, m.type, m.status,
           m.requested_at, m.scheduled_at, m.duration_min, m.meet_url,
           m.host_admin_id, coalesce(h.full_name, h.email), a.admin_id, m.outcome_notes, m.completed_at,
           v.in_launch_area, v.is_test
      from admin_meetings m
      join vendors v on v.id = m.vendor_id
      join profiles p on p.id = m.vendor_id
      left join profiles h on h.id = m.host_admin_id
      left join admin_assignments a on a.target_type = 'meeting' and a.target_id = m.id::text
     where p_vendor is null or m.vendor_id = p_vendor
     order by coalesce(m.scheduled_at, m.requested_at) desc
     limit 500;
end $$;
revoke execute on function admin_meeting_list(uuid, uuid) from public, anon, authenticated;
grant execute on function admin_meeting_list(uuid, uuid) to service_role;
