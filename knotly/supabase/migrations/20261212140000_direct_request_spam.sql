-- Direct requests: spam reports and credits (client-direct-request-spec.md D13, §7).
-- A vendor can report a charged direct request within 14 days (same rules as estimate leads); an
-- admin approves (the request fee comes back) or rejects in the existing /admin/spam-reports queue.
-- Banning a couple as spam also credits their charged direct requests.
-- Additive: lead_spam_reports gets direct_request_id (quote_id becomes nullable; exactly one is set).

alter table lead_spam_reports alter column quote_id drop not null;
alter table lead_spam_reports add column direct_request_id uuid unique references direct_requests on delete cascade;
alter table lead_spam_reports add constraint lead_spam_reports_one_target
  check (num_nonnulls(quote_id, direct_request_id) = 1);

-- Give back what connecting through a direct request cost. Once per request. Returns cents credited.
create function credit_request_charge(p_request uuid, p_by uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
  v_amount int;
begin
  select vendor_id, amount_cents into v_vendor, v_amount
    from vendor_usage where kind = 'direct_request' and ref_id = p_request::text;
  if v_vendor is null or v_amount <= 0 then
    return 0;
  end if;
  perform lock_wallet(v_vendor);
  insert into wallet_transactions (vendor_id, kind, amount_cents, direct_request_id, note, created_by)
  values (v_vendor, 'lead_credit', v_amount, p_request, p_note, p_by)
  on conflict (direct_request_id) where kind = 'lead_credit' and direct_request_id is not null do nothing;
  return case when found then v_amount else 0 end;
end $$;
revoke execute on function credit_request_charge(uuid, uuid, text) from public, anon, authenticated;

-- Vendor: report a charged direct request as spam, within 14 days of the charge.
-- Paused after more than 5 rejected reports in 30 days (shared with estimate reports).
create function report_spam_request(p_request uuid, p_reason text, p_details text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_charged_at timestamptz;
  v_id uuid;
begin
  if v_me is null or not exists (select 1 from direct_requests where id = p_request and vendor_id = v_me) then
    raise exception 'not your request' using errcode = '42501';
  end if;
  select created_at into v_charged_at from vendor_usage
   where kind = 'direct_request' and ref_id = p_request::text and amount_cents > 0;
  if v_charged_at is null or v_charged_at < now() - interval '14 days' then
    raise exception 'this lead can no longer be reported';
  end if;
  if (select count(*) from lead_spam_reports
       where vendor_id = v_me and status = 'rejected' and reviewed_at > now() - interval '30 days') > 5 then
    raise exception 'spam reporting is paused for 30 days';
  end if;
  insert into lead_spam_reports (direct_request_id, vendor_id, reason, details)
  values (p_request, v_me, p_reason, nullif(trim(coalesce(p_details, '')), ''))
  on conflict (direct_request_id) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'already reported';
  end if;
  return v_id;
end $$;
revoke execute on function report_spam_request(uuid, text, text) from public, anon;
grant execute on function report_spam_request(uuid, text, text) to authenticated;

-- Admin queue: approving credits the estimate lead or the direct request. Returns cents credited.
create or replace function resolve_spam_report(p_report uuid, p_approve boolean, p_admin uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_quote uuid;
  v_request uuid;
  v_found boolean;
begin
  perform assert_admin(p_admin);
  update lead_spam_reports
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = p_admin, reviewed_at = now()
   where id = p_report and status = 'pending'
  returning quote_id, direct_request_id, true into v_quote, v_request, v_found;
  if v_found is null then
    raise exception 'report not found or already resolved';
  end if;
  if not p_approve then
    return 0;
  end if;
  if v_request is not null then
    return credit_request_charge(v_request, p_admin, 'spam report');
  end if;
  return credit_lead_charge(v_quote, p_admin, 'spam report');
end $$;

-- Ban flow: also credits charged direct requests on the couple's wedding.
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
  for r in
    select d.id from direct_requests d
      join couple_project_members m on m.project_id = d.project_id and m.user_id = p_couple
  loop
    if credit_request_charge(r.id, p_admin, 'spam couple') > 0 then
      n := n + 1;
    end if;
  end loop;
  update lead_spam_reports s set status = 'approved', reviewed_by = p_admin, reviewed_at = now()
    from quotes q join threads t on t.id = q.thread_id
    join couple_project_members m on m.project_id = t.project_id and m.user_id = p_couple
   where s.quote_id = q.id and s.status = 'pending';
  update lead_spam_reports s set status = 'approved', reviewed_by = p_admin, reviewed_at = now()
    from direct_requests d
    join couple_project_members m on m.project_id = d.project_id and m.user_id = p_couple
   where s.direct_request_id = d.id and s.status = 'pending';
  return n;
end $$;

-- Account → Activity: direct-request charges show under Leads, with the couple's first name and month.
create or replace function wallet_activity(p_kind text default null, p_limit int default 25, p_offset int default 0)
returns table (id bigint, kind text, amount_cents int, created_at timestamptz, note text,
               quote_id uuid, thread_id uuid, couple_first_name text, wedding_month text,
               has_receipt boolean, total_count bigint, can_report boolean, report_status text)
language sql stable security definer set search_path = public as $$
  select w.id, w.kind, w.amount_cents, w.created_at,
         case when w.kind in ('adjust', 'lead_credit', 'refund', 'page_lead') then w.note end,
         w.quote_id, coalesce(t.id, dr.thread_id),
         coalesce(nullif(split_part(trim(coalesce(cp.partner_names, '')), ' ', 1), ''),
                  nullif(split_part(trim(coalesce(vl.name, '')), ' ', 1), ''),
                  dr.couple_first_name),
         coalesce(to_char(cp.wedding_date, 'Mon YYYY'), to_char(vl.wedding_date, 'Mon YYYY'), to_char(dr.event_date, 'Mon YYYY')),
         w.kind = 'topup' and w.stripe_intent is not null,
         count(*) over (),
         -- Same window as report_spam_lead(): a charged lead, within 14 days, not reported or credited.
         -- Page leads and direct requests are reported from the Leads page instead.
         w.kind = 'estimate_view' and w.amount_cents < 0 and s.id is null
           and w.created_at > now() - interval '14 days'
           and not exists (select 1 from wallet_transactions c where c.kind = 'lead_credit' and c.quote_id = w.quote_id),
         coalesce(s.status, sr.status)
    from wallet_transactions w
    left join quotes q on q.id = w.quote_id
    left join threads t on t.id = q.thread_id
    left join couple_projects cp on cp.id = t.project_id
    left join vendor_leads vl on vl.id = w.lead_id and vl.status <> 'locked'
    left join direct_requests dr on dr.id = w.direct_request_id
    left join lead_spam_reports s on s.quote_id = w.quote_id and w.kind = 'estimate_view'
    left join lead_spam_reports sr on sr.direct_request_id = w.direct_request_id and w.kind = 'direct_request'
   where w.vendor_id = auth.uid()
     and (p_kind is null
          or (p_kind = 'leads' and w.kind in ('estimate_view', 'page_lead', 'direct_request'))
          or (p_kind = 'reloads' and w.kind in ('topup', 'refund'))
          or (p_kind = 'credits' and w.kind in ('promo', 'lead_credit', 'adjust'))
          or (p_kind = 'sms' and w.kind = 'sms')
          or (p_kind = 'ai' and w.kind = 'ai_usage'))
   order by w.created_at desc, w.id desc
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;
