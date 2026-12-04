-- Couple partner access (couple-partner-access-spec.md): two people per wedding.
-- couple_projects.couple_id stays as the owner (the account that created the wedding). Who can use a
-- wedding is now couple_project_members (owner + at most one partner). owns_project() and every check
-- that compared couple_id = auth.uid() now ask "is the caller a member?".

-- Members -----------------------------------------------------------------------------------------
create table couple_project_members (
  project_id uuid not null references couple_projects on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  role text not null check (role in ('owner', 'partner')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id),
  unique (user_id)                                             -- one wedding per person
);
create unique index couple_project_one_partner on couple_project_members (project_id) where role = 'partner';
create unique index couple_project_one_owner on couple_project_members (project_id) where role = 'owner';
alter table couple_project_members enable row level security;

insert into couple_project_members (project_id, user_id, role, joined_at)
select distinct on (couple_id) id, couple_id, 'owner', created_at
  from couple_projects where couple_id is not null
 order by couple_id, created_at
on conflict do nothing;

-- New wedding → its creator is the owner. Owner changes (guest → account merge) follow couple_id.
create function couple_projects_owner_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into couple_project_members (project_id, user_id, role) values (new.id, new.couple_id, 'owner');
  elsif new.couple_id is distinct from old.couple_id then
    update couple_project_members set user_id = new.couple_id where project_id = new.id and role = 'owner';
  end if;
  return new;
end $$;
create trigger couple_projects_owner_member after insert or update of couple_id on couple_projects
  for each row execute function couple_projects_owner_member();

-- Membership checks -------------------------------------------------------------------------------
create function is_project_member(p uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from couple_project_members where project_id = p and user_id = u);
$$;
revoke execute on function is_project_member(uuid, uuid) from public, anon;
grant execute on function is_project_member(uuid, uuid) to authenticated;

create or replace function owns_project(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from couple_project_members where project_id = p and user_id = auth.uid());
$$;

/** The caller's wedding (as owner or partner), or null. */
create function my_project_id() returns uuid
language sql stable security definer set search_path = public as $$
  select project_id from couple_project_members where user_id = auth.uid();
$$;
revoke execute on function my_project_id() from public, anon;
grant execute on function my_project_id() to authenticated;

-- Members can see who's on their wedding.
create policy "members see members" on couple_project_members for select using (owns_project(project_id));

-- Policies that compared couple_id directly ----------------------------------------------------
drop policy "own wedding" on couple_projects;
create policy "members read wedding" on couple_projects for select using (owns_project(id));
create policy "members update wedding" on couple_projects for update using (owns_project(id)) with check (owns_project(id));
-- Create: only for yourself, and only if you're not already on a wedding.
create policy "create own wedding" on couple_projects for insert
  with check (couple_id = auth.uid() and not exists (select 1 from couple_project_members where user_id = auth.uid()));
create policy "owner deletes wedding" on couple_projects for delete using (couple_id = auth.uid());

drop policy "couple manages own budget" on budget_items;
create policy "couple manages own budget" on budget_items for all using (owns_project(project_id)) with check (owns_project(project_id));

drop policy "own add-ons" on couple_addons;
create policy "own add-ons" on couple_addons for select using (owns_project(project_id));

drop policy "own payments" on couple_payments;
create policy "own payments" on couple_payments for select using (owns_project(project_id));

drop policy "couple manages own needs" on project_needs;
create policy "couple manages own needs" on project_needs for all using (owns_project(project_id)) with check (owns_project(project_id));

drop policy "couple sees review requests to them" on review_requests;
create policy "couple sees review requests to them" on review_requests for select
  using (couple_id = auth.uid() or (project_id is not null and owns_project(project_id)));

drop policy "couple starts thread" on threads;
create policy "couple starts thread" on threads for insert with check (owns_project(project_id));

drop policy "couple or vendor sees thread" on threads;
create policy "couple or vendor sees thread" on threads for select
  using (vendor_id = auth.uid() or (owns_project(project_id) and (origin = 'inquiry' or vendor_replied(id))));

-- Functions that compared couple_id directly ---------------------------------------------------
create or replace function couple_sees_thread(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from threads th
     where th.id = t and owns_project(th.project_id)
       and (th.origin = 'inquiry' or vendor_replied(th.id))
  );
$$;

create or replace function owns_thread(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from threads th where th.id = t and owns_project(th.project_id));
$$;

create or replace function owns_document(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from documents x where x.id = d and owns_project(x.project_id));
$$;

create or replace function owns_timeline_event(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from timeline_events t where t.id = e and owns_project(t.project_id));
$$;

create or replace function owns_timeline_link(p_event uuid, p_contact uuid, p_write boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from timeline_events e
      join timeline_contacts c on c.id = p_contact and c.project_id = e.project_id
     where e.id = p_event
       and owns_project(e.project_id)
       and (not p_write or has_addon(e.project_id, 'timeline')));
$$;

create or replace function can_assign_timeline_vendor(p_event uuid, p_vendor uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from timeline_events t
      join bookings b on b.project_id = t.project_id and b.vendor_id = p_vendor
     where t.id = p_event
       and owns_project(t.project_id)
       and b.status in ('held', 'contract_sent', 'signed', 'booked', 'completed'));
$$;

-- "This couple" = anyone on the same wedding as p_couple.
create or replace function couple_opened_vendor_estimate(p_couple uuid, p_vendor uuid, p_before timestamptz default now())
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from quotes q
      join threads t on t.id = q.thread_id
      join couple_project_members m on m.project_id = t.project_id and m.user_id = p_couple
     where t.vendor_id = p_vendor
       and q.first_viewed_at is not null and q.first_viewed_at <= p_before
  );
$$;

create or replace function credit_spam_couple(p_couple uuid, p_admin uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  perform assert_admin(p_admin);
  for r in
    select q.id from quotes q
      join threads t on t.id = q.thread_id
      join couple_project_members m on m.project_id = t.project_id and m.user_id = p_couple
  loop
    if credit_lead_charge(r.id, p_admin, 'spam couple') > 0 then
      n := n + 1;
    end if;
  end loop;
  update lead_spam_reports s set status = 'approved', reviewed_by = p_admin, reviewed_at = now()
    from quotes q join threads t on t.id = q.thread_id
    join couple_project_members m on m.project_id = t.project_id and m.user_id = p_couple
   where s.quote_id = q.id and s.status = 'pending';
  return n;
end $$;

-- Page-lead fee already paid by either partner counts for the couple.
create or replace function charge_estimate_view(p_quote uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
  v_plan text;
  v_project uuid;
  v_price int;
  v_hold wallet_holds;
  v_usage bigint;
begin
  select t.vendor_id, v.plan, t.project_id into v_vendor, v_plan, v_project
    from quotes q join threads t on t.id = q.thread_id join vendors v on v.id = t.vendor_id
   where q.id = p_quote;
  if v_vendor is null then
    raise exception 'quote not found';
  end if;

  update quotes set first_viewed_at = now() where id = p_quote and first_viewed_at is null;
  perform lock_wallet(v_vendor);

  select * into v_hold from wallet_holds where quote_id = p_quote;
  if v_plan <> 'payg' then
    v_price := 0;
  elsif v_hold.status = 'captured' then
    return;                                    -- already charged
  elsif exists (select 1 from vendor_leads l
                 where l.vendor_id = v_vendor
                   and l.couple_user_id in (select user_id from couple_project_members where project_id = v_project)
                   and l.fee_cents > 0 and l.charged_at > now() - interval '30 days'
                   and not exists (select 1 from wallet_transactions c
                                    where c.kind = 'lead_credit' and c.lead_id = l.id)) then
    v_price := 0;                              -- they already paid for this couple's page lead
  elsif v_hold.status = 'held' then
    v_price := v_hold.amount_cents;
  else
    v_price := coalesce((select lead_fee_cents from quotes where id = p_quote),
                        (vendor_pricing(v_vendor)).lead_fee_cents);
    if wallet_available(v_vendor) < v_price then
      v_price := 0;                            -- no hold and no funds: this lead is free
    end if;
  end if;

  insert into vendor_usage (vendor_id, kind, ref_id, amount_cents)
  values (v_vendor, 'estimate_view', p_quote::text, v_price)
  on conflict (kind, ref_id) do nothing
  returning id into v_usage;
  if v_usage is null then
    return;                                    -- already recorded
  end if;

  if v_price > 0 then
    insert into wallet_transactions (vendor_id, kind, amount_cents, usage_id, quote_id)
    values (v_vendor, 'estimate_view', -v_price, v_usage, p_quote);
  end if;
  if v_hold.status = 'held' then
    update wallet_holds set status = 'captured', resolved_at = now() where quote_id = p_quote;
  end if;
end $$;

-- Claiming a public-page chat lands on the user's wedding (as owner or partner).
create or replace function claim_vendor_chat(p_session uuid, p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s vendor_chat_sessions;
  v vendors;
  v_role text;
  v_project uuid;
  v_thread uuid;
  v_agent text;
  v_transcript text;
  l record;
begin
  select * into s from vendor_chat_sessions where id = p_session for update;
  if s.id is null then
    raise exception 'chat not found';
  end if;
  if s.couple_user_id is not null and s.couple_user_id <> p_user then
    raise exception 'chat belongs to someone else' using errcode = '42501';
  end if;
  if s.thread_id is not null then
    return s.thread_id;
  end if;
  select role into v_role from profiles where id = p_user;
  if v_role is distinct from 'couple' then
    return null;
  end if;
  select * into v from vendors where id = s.vendor_id;

  select project_id into v_project from couple_project_members where user_id = p_user;
  if v_project is null then
    insert into couple_projects (couple_id) values (p_user) returning id into v_project;
  end if;

  insert into threads (project_id, vendor_id, origin) values (v_project, v.id, 'inquiry')
  on conflict (project_id, vendor_id) do nothing;
  select id into v_thread from threads where project_id = v_project and vendor_id = v.id;

  v_agent := coalesce(vendor_agent_name(v.id), v.business_name);
  select string_agg(case when m.role = 'visitor' then 'You: ' else v_agent || ': ' end || m.body, E'\n\n' order by m.id)
    into v_transcript
    from vendor_chat_messages m where m.session_id = p_session;
  if v_transcript is not null then
    insert into messages (thread_id, sender, subject, body, payload, author_id)
    values (v_thread, 'system', 'Your chat on ' || v.business_name || '''s page', left(v_transcript, 20000),
            jsonb_build_object('type', 'public_chat_transcript', 'session_id', p_session), p_user);
  end if;

  update vendor_chat_sessions
     set couple_user_id = p_user, thread_id = v_thread, claim_token_hash = null, claim_expires_at = null
   where id = p_session;
  update vendor_leads set couple_user_id = p_user where session_id = p_session and couple_user_id is null;

  for l in select * from vendor_leads where session_id = p_session loop
    if coalesce(l.fee_cents, 0) > 0 and couple_opened_vendor_estimate(p_user, v.id, l.created_at) then
      perform credit_page_lead(l.id, 'Already connected on Knotly');
    end if;
    if l.wants_more_estimates then
      insert into project_needs (project_id, category) values (v_project, v.category)
      on conflict do nothing;
      update couple_projects
         set metro_slug = coalesce(metro_slug, v.metro_slug),
             wedding_date = coalesce(wedding_date, l.wedding_date)
       where id = v_project;
    end if;
  end loop;
  return v_thread;
end $$;

-- Guest → account merge: the account's wedding may be one they joined as partner.
create or replace function merge_guest_into_user(p_guest uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g couple_projects; u couple_projects;
  f text; conflicts jsonb := '[]'::jsonb;
begin
  select * into g from couple_projects where couple_id = p_guest limit 1;
  if g.id is null then return conflicts; end if;

  select p.* into u from couple_projects p join couple_project_members m on m.project_id = p.id
   where m.user_id = p_user limit 1;
  if u.id is null then                       -- no saved wedding: just take the guest's
    update couple_projects set couple_id = p_user where id = g.id;
    return conflicts;
  end if;

  foreach f in array array['wedding_date','metro_slug','guest_count','budget_total','style'] loop
    if to_jsonb(g)->>f is not null and to_jsonb(u)->>f is not null
       and to_jsonb(g)->>f <> to_jsonb(u)->>f then
      conflicts := conflicts || jsonb_build_object('field', f, 'saved', to_jsonb(u)->>f, 'today', to_jsonb(g)->>f);
    end if;
  end loop;

  update couple_projects set
    partner_names = coalesce(u.partner_names, g.partner_names),
    wedding_date  = coalesce(u.wedding_date,  g.wedding_date),
    metro_slug    = coalesce(u.metro_slug,    g.metro_slug),
    guest_count   = coalesce(u.guest_count,   g.guest_count),
    budget_total  = coalesce(u.budget_total,  g.budget_total),
    style         = coalesce(u.style,         g.style),
    needs         = (select array(select distinct unnest(u.needs || g.needs)))
  where id = u.id;
  delete from couple_projects where id = g.id;
  return conflicts;
end $$;

-- Who wrote a couple's message (either partner). Null for older messages and for vendor/system.
alter table messages add column if not exists author_id uuid references profiles on delete set null;

-- Invites -------------------------------------------------------------------------------------------
create table couple_partner_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references couple_projects on delete cascade,
  invited_by uuid not null references profiles on delete cascade,
  name text check (char_length(name) <= 80),
  email text not null check (char_length(email) <= 200),
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'cancelled', 'expired')),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references profiles on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index couple_partner_invites_one_pending on couple_partner_invites (project_id) where status = 'pending';
create index on couple_partner_invites (project_id, created_at desc);
alter table couple_partner_invites enable row level security;
create policy "members see invites" on couple_partner_invites for select using (owns_project(project_id));

-- Owner invites their partner (server action passes the token's hash; the token itself is only emailed).
create function partner_invite_create(p_name text, p_email text, p_token_hash text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_project uuid;
  v_id uuid;
  v_me text;
begin
  select id into v_project from couple_projects where couple_id = auth.uid();
  if v_project is null then
    raise exception 'Only the person who created the wedding can invite a partner.';
  end if;
  if exists (select 1 from couple_project_members where project_id = v_project and role = 'partner') then
    raise exception 'Your partner already has access.';
  end if;
  select email into v_me from profiles where id = auth.uid();
  if normalize_email(v_me) = normalize_email(p_email) then
    raise exception 'That''s your own email. Enter your partner''s.';
  end if;
  if (select count(*) from couple_partner_invites where project_id = v_project and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many invites today. Try again tomorrow.';
  end if;
  update couple_partner_invites set status = 'cancelled' where project_id = v_project and status = 'pending';
  insert into couple_partner_invites (project_id, invited_by, name, email, token_hash)
  values (v_project, auth.uid(), nullif(trim(p_name), ''), lower(trim(p_email)), p_token_hash)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function partner_invite_create(text, text, text) from public, anon;
grant execute on function partner_invite_create(text, text, text) to authenticated;

create function partner_invite_cancel() returns void
language sql security definer set search_path = public as $$
  update couple_partner_invites set status = 'cancelled'
   where status = 'pending' and project_id in (select id from couple_projects where couple_id = auth.uid());
$$;
revoke execute on function partner_invite_cancel() from public, anon;
grant execute on function partner_invite_cancel() to authenticated;

-- For the accept page (server only): what the invite is for, without revealing the full email.
create function partner_invite_peek(p_token_hash text)
returns table (status text, email text, invited_name text, inviter_name text, partner_names text, wedding_date date)
language sql stable security definer set search_path = public as $$
  select case when i.status = 'pending' and i.expires_at < now() then 'expired' else i.status end,
         i.email, i.name, coalesce(pr.full_name, split_part(pr.email, '@', 1)), p.partner_names, p.wedding_date
    from couple_partner_invites i
    join couple_projects p on p.id = i.project_id
    join profiles pr on pr.id = i.invited_by
   where i.token_hash = p_token_hash;
$$;
revoke execute on function partner_invite_peek(text) from public, anon, authenticated;
grant execute on function partner_invite_peek(text) to service_role;

-- Has this wedding got anything in it? (Deciding whether a joining partner's own wedding can be dropped.)
create function couple_project_is_empty(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from threads where project_id = p)
     and not exists (select 1 from guest_households where project_id = p)
     and not exists (select 1 from couple_addons where project_id = p)
     and not exists (select 1 from couple_payments where project_id = p)
     and not exists (select 1 from budget_items where project_id = p)
     and not exists (select 1 from timeline_events where project_id = p)
     and not exists (select 1 from documents where project_id = p)
     and not exists (select 1 from wedding_sites where project_id = p)
     and not exists (select 1 from registry_items where project_id = p)
     and not exists (select 1 from checklist_items where project_id = p and status = 'done');
$$;
revoke execute on function couple_project_is_empty(uuid) from public, anon, authenticated;

-- Accept (server only, after the server checked the signed-in user): join as partner.
-- Returns 'ok' or a reason code the app turns into a message.
create function partner_invite_accept(p_token_hash text, p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  i couple_partner_invites;
  v_role text;
  v_email text;
  v_mine uuid;
  v_mine_role text;
begin
  select * into i from couple_partner_invites where token_hash = p_token_hash for update;
  if i.id is null then return 'not_found'; end if;
  if i.status = 'accepted' and i.accepted_by = p_user then return 'ok'; end if;
  if i.status <> 'pending' then return i.status; end if;
  if i.expires_at < now() then
    update couple_partner_invites set status = 'expired' where id = i.id;
    return 'expired';
  end if;
  select role, email into v_role, v_email from profiles where id = p_user;
  if v_role is distinct from 'couple' then return 'not_couple'; end if;
  if normalize_email(v_email) <> normalize_email(i.email) then return 'wrong_email'; end if;
  if exists (select 1 from couple_project_members where project_id = i.project_id and role = 'partner') then
    return 'partner_exists';
  end if;

  select project_id, role into v_mine, v_mine_role from couple_project_members where user_id = p_user;
  if v_mine = i.project_id then return 'ok'; end if;
  if v_mine is not null then
    if v_mine_role <> 'owner'
       or exists (select 1 from couple_project_members where project_id = v_mine and role = 'partner')
       or not couple_project_is_empty(v_mine) then
      return 'has_wedding';
    end if;
    delete from couple_projects where id = v_mine;           -- their empty wedding (members cascade)
  end if;

  insert into couple_project_members (project_id, user_id, role) values (i.project_id, p_user, 'partner');
  update couple_partner_invites set status = 'accepted', accepted_by = p_user, accepted_at = now() where id = i.id;
  return 'ok';
end $$;
revoke execute on function partner_invite_accept(text, uuid) from public, anon, authenticated;
grant execute on function partner_invite_accept(text, uuid) to service_role;

-- Owner removes the partner, or the partner leaves.
create function partner_remove() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from couple_project_members m
   using couple_projects p
   where m.project_id = p.id and p.couple_id = auth.uid() and m.role = 'partner';
end $$;
revoke execute on function partner_remove() from public, anon;
grant execute on function partner_remove() to authenticated;

create function partner_leave() returns void
language sql security definer set search_path = public as $$
  delete from couple_project_members where user_id = auth.uid() and role = 'partner';
$$;
revoke execute on function partner_leave() from public, anon;
grant execute on function partner_leave() to authenticated;

-- Both partners' names and emails for the wedding the caller is on (Our Wedding card).
create function wedding_members()
returns table (user_id uuid, role text, full_name text, email text, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.role, pr.full_name, pr.email, m.joined_at
    from couple_project_members m join profiles pr on pr.id = m.user_id
   where m.project_id = my_project_id()
   order by (m.role = 'owner') desc;
$$;
revoke execute on function wedding_members() from public, anon;
grant execute on function wedding_members() to authenticated;

-- Couples write their own drafts through RLS: record which partner did, automatically.
alter table messages alter column author_id set default auth.uid();
