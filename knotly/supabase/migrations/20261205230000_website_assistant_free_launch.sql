-- vendor-website-widget-spec.md (Dec 5, 2026): the Website Assistant is free until Knotly's public
-- launch. One switch on the default pricing row (Admin → Pricing). While it's on:
--   * every vendor has the add-on (no Stripe checkout, no card),
--   * website replies are never charged (past the included 1,000 they're 'waived').
-- Turning it off: vendors without a paid subscription lose the widget and see the trial offer.

alter table pricing_config
  add column if not exists website_assistant_free_launch boolean not null default false;
update pricing_config set website_assistant_free_launch = true where metro_slug is null;

create or replace function website_assistant_free() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select website_assistant_free_launch from pricing_config where metro_slug is null limit 1), false)
$$;
grant execute on function website_assistant_free() to anon, authenticated, service_role;

create or replace function has_vendor_addon(p_vendor uuid, p_product text) returns boolean
language sql stable security definer set search_path = public as $$
  select (p_product = 'website_assistant' and website_assistant_free())
      or exists (
        select 1 from vendor_subscriptions
         where vendor_id = p_vendor and product = p_product
           and status in ('active', 'trialing', 'past_due')
           and (current_period_end is null or current_period_end > now() - interval '1 day')
      )
$$;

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
  if p_feature = 'widget' and website_assistant_free() then return true; end if; -- free during launch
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
  elsif not p_billing or (a.free_until is not null and now() < a.free_until)
        or (r.feature = 'widget' and website_assistant_free()) then -- website replies free during launch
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

