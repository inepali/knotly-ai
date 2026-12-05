-- vendor-website-widget-spec.md (unparked Dec 5, 2026): Website Assistant, a $19/month add-on (14-day
-- trial) that puts the vendor's assistant on their own website. Includes 1,000 website replies a month
-- on top of the normal AI allowance; leads from the vendor's own site are free. Google Meet booking
-- comes in a later migration.

-- 1. Prices (pricing_config: default + per metro, Admin → Pricing) --------------------------------
alter table pricing_config
  add column if not exists website_assistant_cents int not null default 1900 check (website_assistant_cents between 0 and 100000),
  add column if not exists website_assistant_trial_days int not null default 14 check (website_assistant_trial_days between 0 and 90),
  add column if not exists ai_included_widget_replies int not null default 1000 check (ai_included_widget_replies >= 0);

-- 2. Add-on subscriptions (Stripe) -------------------------------------------------------------------
create table if not exists vendor_subscriptions (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors on delete cascade,
  product text not null check (product in ('website_assistant')),
  stripe_subscription_id text unique not null,
  stripe_customer_id text not null,
  status text not null, -- Stripe's: trialing, active, past_due, canceled, incomplete, unpaid…
  current_period_end timestamptz,
  trial_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists vendor_subscriptions_vendor_idx on vendor_subscriptions (vendor_id, product);
alter table vendor_subscriptions enable row level security;
drop policy if exists "vendor reads own subscriptions" on vendor_subscriptions;
create policy "vendor reads own subscriptions" on vendor_subscriptions for select using (vendor_id = auth.uid());
revoke insert, update, delete on vendor_subscriptions from anon, authenticated; -- webhook writes

-- Active, trialing, or past_due while Stripe retries (it cancels when it gives up).
create or replace function has_vendor_addon(p_vendor uuid, p_product text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from vendor_subscriptions
     where vendor_id = p_vendor and product = p_product
       and status in ('active', 'trialing', 'past_due')
       and (current_period_end is null or current_period_end > now() - interval '1 day')
  )
$$;
revoke execute on function has_vendor_addon(uuid, text) from public, anon;
grant execute on function has_vendor_addon(uuid, text) to authenticated, service_role;

-- 3. The widget --------------------------------------------------------------------------------------
create table if not exists vendor_widgets (
  vendor_id uuid primary key references vendors on delete cascade,
  key text unique not null check (key ~ '^vw_[A-Za-z0-9]{24}$'), -- public, rotatable
  allowed_domains text[] not null default '{}' check (cardinality(allowed_domains) <= 3),
  color text not null default '#5037C3' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  position text not null default 'right' check (position in ('right', 'left')),
  greeting text check (char_length(greeting) <= 200),
  last_seen_at timestamptz,
  last_seen_domain text,
  updated_at timestamptz not null default now()
);
alter table vendor_widgets enable row level security;
drop policy if exists "vendor reads own widget" on vendor_widgets;
create policy "vendor reads own widget" on vendor_widgets for select using (vendor_id = auth.uid());
revoke insert, update, delete on vendor_widgets from anon, authenticated; -- server actions write

-- Where a chat and its lead came from.
alter table vendor_chat_sessions
  add column if not exists channel text not null default 'page' check (channel in ('page', 'website')),
  add column if not exists origin_domain text;
alter table vendor_leads
  add column if not exists source text not null default 'page' check (source in ('page', 'website'));

-- 4. Leads from the vendor's own website are free (same as 20261204170000 plus the website branch).
create or replace function submit_page_lead(
  p_session uuid, p_name text, p_email text, p_phone text, p_wedding_date date, p_need text,
  p_wants_more boolean, p_consent text, p_flagged boolean, p_couple uuid,
  p_location_place_id text, p_location_label text, p_lng double precision, p_lat double precision
) returns table (lead_id uuid, lead_status text, duplicate boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_vendor uuid;
  v_channel text;
  v_id uuid;
  v_status text;
  v_point geography;
  v_miles numeric;
  v_radius int;
begin
  select vendor_id, channel into v_vendor, v_channel from vendor_chat_sessions where id = p_session;
  if v_vendor is null then
    raise exception 'chat not found';
  end if;
  if p_couple is not null then
    update vendor_chat_sessions set couple_user_id = p_couple where id = p_session and couple_user_id is null;
  end if;

  select l.id, l.status into v_id, v_status from vendor_leads l
   where l.vendor_id = v_vendor and lower(l.email) = lower(trim(p_email))
     and l.created_at > now() - interval '30 days'
   order by l.created_at limit 1;
  if v_id is not null then
    return query select v_id, v_status, true;
    return;
  end if;

  if p_lng is not null and p_lat is not null
     and p_lng between -180 and 180 and p_lat between -90 and 90 then
    v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
    select round((st_distance(v.location, v_point) / 1609.344)::numeric, 1), coalesce(v.service_radius_miles, 50)
      into v_miles, v_radius
      from vendors v where v.id = v_vendor and v.location is not null;
  end if;

  insert into vendor_leads (vendor_id, session_id, couple_user_id, name, email, phone, wedding_date, need,
                            wants_more_estimates, consent_text, consented_at, status, fee_cents, charged_at,
                            location_place_id, location_label, location_point, distance_miles, in_area, source)
  values (v_vendor, p_session, p_couple, trim(p_name), lower(trim(p_email)), nullif(trim(coalesce(p_phone, '')), ''),
          p_wedding_date, trim(p_need), coalesce(p_wants_more, false), p_consent, now(),
          'locked', null, null,
          left(p_location_place_id, 300), left(p_location_label, 200), v_point, v_miles,
          case when v_miles is null then null else v_miles <= v_radius end,
          case when v_channel = 'website' then 'website' else 'page' end)
  returning id into v_id;

  if p_flagged then
    update vendor_leads set status = 'flagged', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'flagged';
  elsif v_channel = 'website' then
    -- The vendor's own traffic, and they pay for the add-on: never a lead fee.
    update vendor_leads set status = 'new', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'new';
  elsif p_couple is not null and couple_opened_vendor_estimate(p_couple, v_vendor) then
    update vendor_leads set status = 'new', fee_cents = 0, charged_at = now() where id = v_id;
    v_status := 'new';
  elsif v_miles is not null and v_miles > v_radius then
    update vendor_leads set status = 'out_of_area' where id = v_id;
    v_status := 'out_of_area';
  else
    v_status := charge_page_lead(v_id);
  end if;
  return query select v_id, v_status, false;
end $$;

-- 5. AI allowance with website replies (replaces 20261205210000's versions) ------------------------
drop function if exists vendor_ai_allowance(uuid);
create function vendor_ai_allowance(p_vendor uuid)
returns table (
  included_agent int, included_chat int, included_widget int,
  agent_price_millicents int, chat_price_millicents int,
  cost_floor_pct int, free_until timestamptz, free_cap_agent int,
  agent_used int, chat_used int, widget_used int, charged_cents int, waived_replies int
)
language sql stable security definer set search_path = public as $$
  with p as (select * from vendor_pricing(p_vendor)),
       o as (select * from vendor_ai_overrides where vendor_id = p_vendor and (expires_at is null or expires_at > now())),
       u as (
         select count(*) filter (where feature = 'vendor_agent') as agent_used,
                count(*) filter (where feature = 'public_chat')  as chat_used,
                count(*) filter (where feature = 'widget')       as widget_used,
                count(*) filter (where billed = 'waived')        as waived
           from ai_usage where vendor_id = p_vendor and period = ai_period() and counts_as_reply
       ),
       w as (
         select coalesce(-sum(amount_cents), 0) as cents from wallet_transactions
          where vendor_id = p_vendor and kind = 'ai_usage'
            and created_at >= (ai_period()::timestamp at time zone 'America/New_York')
       )
  select coalesce(o.included_agent_replies, p.ai_included_agent_replies),
         coalesce(o.included_chat_replies, p.ai_included_chat_replies),
         case when has_vendor_addon(p_vendor, 'website_assistant') then p.ai_included_widget_replies else 0 end,
         p.ai_agent_reply_price_millicents, p.ai_chat_reply_price_millicents,
         p.ai_cost_floor_pct, p.ai_overage_free_until, p.ai_free_period_cap_agent_replies,
         u.agent_used::int, u.chat_used::int, u.widget_used::int, w.cents::int, u.waived::int
    from p cross join u cross join w left join o on true
   where auth.uid() is null or auth.uid() = p_vendor
$$;
revoke execute on function vendor_ai_allowance(uuid) from public, anon;
grant execute on function vendor_ai_allowance(uuid) to authenticated, service_role;

create or replace function ai_can_spend(p_vendor uuid, p_feature text, p_billing boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare a record;
begin
  if not p_billing then return true; end if;
  select * into a from vendor_ai_allowance(p_vendor);
  if (p_feature = 'vendor_agent' and a.agent_used < a.included_agent)
     or (p_feature = 'public_chat' and a.chat_used < a.included_chat)
     or (p_feature = 'widget' and a.widget_used < a.included_widget) then
    return true;
  end if;
  if a.free_until is not null and now() < a.free_until then
    return p_feature <> 'vendor_agent' or a.agent_used < a.included_agent + a.free_cap_agent;
  end if;
  return wallet_available(p_vendor) >= 1;
end $$;
revoke execute on function ai_can_spend(uuid, text, boolean) from public, anon, authenticated;

create or replace function record_ai_reply(p_usage_id bigint, p_billing boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  r ai_usage;
  a record;
  v_included boolean;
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
  v_included := (r.feature = 'vendor_agent' and a.agent_used < a.included_agent)
             or (r.feature = 'public_chat' and a.chat_used < a.included_chat)
             or (r.feature = 'widget' and a.widget_used < a.included_widget);

  if v_included then
    v_billed := 'included';
    v_millicents := 0;
  elsif not p_billing or (a.free_until is not null and now() < a.free_until) then
    v_billed := 'waived';
    v_millicents := 0;
  else
    v_price := case when r.feature = 'vendor_agent' then a.agent_price_millicents else a.chat_price_millicents end;
    v_cost_millicents := ceil(coalesce(r.cost_micros, 0) * a.cost_floor_pct / 1000.0);
    v_millicents := greatest(v_price, v_cost_millicents);
    v_billed := 'wallet';

    insert into vendor_ai_carry (vendor_id) values (r.vendor_id) on conflict (vendor_id) do nothing;
    select millicents into v_carry from vendor_ai_carry where vendor_id = r.vendor_id;
    v_carry := v_carry + v_millicents;
    v_cents := v_carry / 1000;
    v_carry := v_carry % 1000;
    update vendor_ai_carry set millicents = v_carry where vendor_id = r.vendor_id;
    if v_cents > 0 then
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

-- ai_usage.feature already allows 'widget'? Make sure (20261205160000 didn't list it).
alter table ai_usage drop constraint if exists ai_usage_feature_check;
alter table ai_usage add constraint ai_usage_feature_check check (feature in (
  'vendor_agent', 'public_chat', 'widget', 'help', 'vendor_help', 'kb_ingest', 'kb_pdf', 'kb_search', 'vendor_profile'
));
