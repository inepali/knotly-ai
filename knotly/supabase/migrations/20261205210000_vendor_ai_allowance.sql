-- vendor-ai-allowance-spec.md: each vendor gets included AI replies each month; replies past that are
-- charged to the prepaid wallet (same wallet, lock and "never negative" rule as leads and texts).
-- Every number is a pricing_config setting (default row + per-metro rows), editable in Admin → Pricing.

-- 1. Settings ---------------------------------------------------------------------------------------
alter table pricing_config
  add column if not exists ai_included_agent_replies int not null default 150 check (ai_included_agent_replies >= 0),
  add column if not exists ai_included_chat_replies int not null default 500 check (ai_included_chat_replies >= 0),
  -- millicents = 1/1000 of a cent: 2000 = 2¢, 200 = 0.2¢
  add column if not exists ai_agent_reply_price_millicents int not null default 2000 check (ai_agent_reply_price_millicents between 0 and 100000),
  add column if not exists ai_chat_reply_price_millicents int not null default 200 check (ai_chat_reply_price_millicents between 0 and 100000),
  add column if not exists ai_cost_floor_pct int not null default 120 check (ai_cost_floor_pct between 0 and 1000),
  add column if not exists ai_overage_free_until timestamptz,
  add column if not exists ai_free_period_cap_agent_replies int not null default 600 check (ai_free_period_cap_agent_replies >= 0);

-- Per-vendor exceptions (e.g. a pilot vendor with more included replies). Null = use pricing_config.
create table if not exists vendor_ai_overrides (
  vendor_id uuid primary key references vendors on delete cascade,
  included_agent_replies int check (included_agent_replies >= 0),
  included_chat_replies int check (included_chat_replies >= 0),
  note text not null default '' check (char_length(note) <= 300),
  expires_at timestamptz,
  set_by uuid,
  updated_at timestamptz not null default now()
);
alter table vendor_ai_overrides enable row level security; -- admin (service role) only

-- 2. Usage rows know whether they were a billable reply and how they were paid --------------------
alter table ai_usage
  add column if not exists counts_as_reply boolean not null default false,
  add column if not exists billed text check (billed in ('included', 'wallet', 'waived', 'not_billable')),
  add column if not exists charged_millicents int not null default 0;
create index if not exists ai_usage_replies_idx on ai_usage (vendor_id, period, feature) where counts_as_reply;

-- Fractions of a cent not charged yet (0.2¢ chat replies add up, then 1¢ is debited).
create table if not exists vendor_ai_carry (
  vendor_id uuid primary key references vendors on delete cascade,
  millicents int not null default 0 check (millicents between 0 and 999)
);
alter table vendor_ai_carry enable row level security;

alter table wallet_transactions drop constraint if exists wallet_transactions_kind_check;
alter table wallet_transactions add constraint wallet_transactions_kind_check
  check (kind in ('topup', 'estimate_view', 'sms', 'refund', 'adjust', 'promo', 'lead_credit', 'page_lead', 'ai_usage'));

-- 3. Functions ---------------------------------------------------------------------------------------
create or replace function ai_period() returns date
language sql stable as $$
  select date_trunc('month', now() at time zone 'America/New_York')::date
$$;

-- The vendor's AI allowance for this month, with any unexpired per-vendor override applied.
create or replace function vendor_ai_allowance(p_vendor uuid)
returns table (
  included_agent int, included_chat int, agent_price_millicents int, chat_price_millicents int,
  cost_floor_pct int, free_until timestamptz, free_cap_agent int,
  agent_used int, chat_used int, charged_cents int, waived_replies int
)
language sql stable security definer set search_path = public as $$
  with p as (select * from vendor_pricing(p_vendor)),
       o as (select * from vendor_ai_overrides where vendor_id = p_vendor and (expires_at is null or expires_at > now())),
       u as (
         select count(*) filter (where feature = 'vendor_agent')                 as agent_used,
                count(*) filter (where feature in ('public_chat', 'widget'))     as chat_used,
                count(*) filter (where billed = 'waived')                        as waived
           from ai_usage where vendor_id = p_vendor and period = ai_period() and counts_as_reply
       ),
       w as (
         select coalesce(-sum(amount_cents), 0) as cents from wallet_transactions
          where vendor_id = p_vendor and kind = 'ai_usage'
            and created_at >= (ai_period()::timestamp at time zone 'America/New_York')
       )
  select coalesce(o.included_agent_replies, p.ai_included_agent_replies),
         coalesce(o.included_chat_replies, p.ai_included_chat_replies),
         p.ai_agent_reply_price_millicents, p.ai_chat_reply_price_millicents,
         p.ai_cost_floor_pct, p.ai_overage_free_until, p.ai_free_period_cap_agent_replies,
         u.agent_used::int, u.chat_used::int, w.cents::int, u.waived::int
    from p cross join u cross join w left join o on true
   where auth.uid() is null or auth.uid() = p_vendor -- a vendor reads only their own; server code reads any
$$;
revoke execute on function vendor_ai_allowance(uuid) from public, anon;
grant execute on function vendor_ai_allowance(uuid) to authenticated, service_role;

-- May the assistant answer one more reply of this feature for this vendor? Called before the model.
-- p_billing = false (AI_BILLING_ENABLED off): always yes, replies are only counted.
create or replace function ai_can_spend(p_vendor uuid, p_feature text, p_billing boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare a record; v_agent boolean := p_feature = 'vendor_agent';
begin
  if not p_billing then return true; end if;
  select * into a from vendor_ai_allowance(p_vendor);
  if (v_agent and a.agent_used < a.included_agent) or (not v_agent and a.chat_used < a.included_chat) then
    return true;
  end if;
  if a.free_until is not null and now() < a.free_until then
    -- Launch period: overage is free, up to a safety cap on assistant replies.
    return not v_agent or a.agent_used < a.included_agent + a.free_cap_agent;
  end if;
  return wallet_available(p_vendor) >= 1;
end $$;
revoke execute on function ai_can_spend(uuid, text, boolean) from public, anon, authenticated;

-- Count one logged model call as a reply and pay for it: included first, then free (launch period or
-- billing off), then the wallet at max(price, cost × floor). Idempotent per ai_usage row.
create or replace function record_ai_reply(p_usage_id bigint, p_billing boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  r ai_usage;
  a record;
  v_agent boolean;
  v_price int;
  v_cost_millicents int;
  v_millicents int;
  v_carry int;
  v_cents int;
  v_billed text;
begin
  select * into r from ai_usage where id = p_usage_id;
  if not found then return null; end if;
  if r.counts_as_reply or r.billed is not null then return r.billed; end if;
  if r.vendor_id is null or not r.ok or r.feature not in ('vendor_agent', 'public_chat', 'widget') then
    update ai_usage set billed = 'not_billable' where id = p_usage_id;
    return 'not_billable';
  end if;

  perform lock_wallet(r.vendor_id);
  select * into a from vendor_ai_allowance(r.vendor_id);
  v_agent := r.feature = 'vendor_agent';

  if (v_agent and a.agent_used < a.included_agent) or (not v_agent and a.chat_used < a.included_chat) then
    v_billed := 'included';
    v_millicents := 0;
  elsif not p_billing or (a.free_until is not null and now() < a.free_until) then
    v_billed := 'waived';
    v_millicents := 0;
  else
    v_price := case when v_agent then a.agent_price_millicents else a.chat_price_millicents end;
    v_cost_millicents := ceil(coalesce(r.cost_micros, 0) * a.cost_floor_pct / 1000.0); -- micros/10 × pct/100
    v_millicents := greatest(v_price, v_cost_millicents);
    v_billed := 'wallet';

    insert into vendor_ai_carry (vendor_id) values (r.vendor_id) on conflict (vendor_id) do nothing;
    select millicents into v_carry from vendor_ai_carry where vendor_id = r.vendor_id;
    v_carry := v_carry + v_millicents;
    v_cents := v_carry / 1000;
    v_carry := v_carry % 1000;
    update vendor_ai_carry set millicents = v_carry where vendor_id = r.vendor_id;
    if v_cents > 0 then
      -- Never below zero: ai_can_spend checked first; a race only loses the part that can't be covered.
      v_cents := least(v_cents, greatest(wallet_available(r.vendor_id), 0));
      if v_cents > 0 then
        insert into wallet_transactions (vendor_id, kind, amount_cents) values (r.vendor_id, 'ai_usage', -v_cents);
      end if;
    end if;
  end if;

  update ai_usage set counts_as_reply = true, billed = v_billed, charged_millicents = v_millicents where id = p_usage_id;
  return v_billed;
end $$;
revoke execute on function record_ai_reply(bigint, boolean) from public, anon, authenticated;

-- 4. Account activity: an "AI assistant" filter (same as 20261128200000 plus ai_usage) --------------
create or replace function wallet_activity(p_kind text default null, p_limit int default 25, p_offset int default 0)
returns table (id bigint, kind text, amount_cents int, created_at timestamptz, note text,
               quote_id uuid, thread_id uuid, couple_first_name text, wedding_month text,
               has_receipt boolean, total_count bigint, can_report boolean, report_status text)
language sql stable security definer set search_path = public as $$
  select w.id, w.kind, w.amount_cents, w.created_at,
         case when w.kind in ('adjust', 'lead_credit', 'refund', 'page_lead') then w.note end,
         w.quote_id, t.id,
         coalesce(nullif(split_part(trim(coalesce(cp.partner_names, '')), ' ', 1), ''),
                  nullif(split_part(trim(coalesce(vl.name, '')), ' ', 1), '')),
         coalesce(to_char(cp.wedding_date, 'Mon YYYY'), to_char(vl.wedding_date, 'Mon YYYY')),
         w.kind = 'topup' and w.stripe_intent is not null,
         count(*) over (),
         -- Same window as report_spam_lead(): a charged lead, within 14 days, not reported or credited.
         -- Page leads are reported from the Leads list instead.
         w.kind = 'estimate_view' and w.amount_cents < 0 and s.id is null
           and w.created_at > now() - interval '14 days'
           and not exists (select 1 from wallet_transactions c where c.kind = 'lead_credit' and c.quote_id = w.quote_id),
         s.status
    from wallet_transactions w
    left join quotes q on q.id = w.quote_id
    left join threads t on t.id = q.thread_id
    left join couple_projects cp on cp.id = t.project_id
    left join vendor_leads vl on vl.id = w.lead_id and vl.status <> 'locked'
    left join lead_spam_reports s on s.quote_id = w.quote_id and w.kind = 'estimate_view'
   where w.vendor_id = auth.uid()
     and (p_kind is null
          or (p_kind = 'leads' and w.kind in ('estimate_view', 'page_lead'))
          or (p_kind = 'reloads' and w.kind in ('topup', 'refund'))
          or (p_kind = 'credits' and w.kind in ('promo', 'lead_credit', 'adjust'))
          or (p_kind = 'sms' and w.kind = 'sms')
          or (p_kind = 'ai' and w.kind = 'ai_usage'))
   order by w.created_at desc, w.id desc
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

-- 5. Admin overview: this month's AI use per vendor (service role only) --------------------------------
create or replace function admin_ai_usage_month()
returns table (vendor_id uuid, business_name text, agent_replies int, chat_replies int,
               overage_replies int, cost_cents numeric, charged_cents numeric, has_override boolean)
language sql stable security definer set search_path = public as $$
  select u.vendor_id, v.business_name,
         (count(*) filter (where u.feature = 'vendor_agent' and u.counts_as_reply))::int,
         (count(*) filter (where u.feature in ('public_chat', 'widget') and u.counts_as_reply))::int,
         (count(*) filter (where u.billed in ('wallet', 'waived')))::int,
         round(coalesce(sum(u.cost_micros), 0) / 10000.0, 2),
         round(coalesce(sum(u.charged_millicents), 0) / 1000.0, 2),
         exists (select 1 from vendor_ai_overrides o where o.vendor_id = u.vendor_id)
    from ai_usage u join vendors v on v.id = u.vendor_id
   where u.period = ai_period()
   group by u.vendor_id, v.business_name
   order by 4 desc, 3 desc
   limit 200
$$;
revoke execute on function admin_ai_usage_month() from public, anon, authenticated;
