-- Knotly prices that admins can change without a deploy (Admin → Pricing).
--   1. pricing_config.referral_credit_cents (default row): the referral reward, was a hard-coded $20.
--      grant_referral_rewards() now reads it.
--   2. addon_catalog gets updated_at / updated_by so admins can edit couple add-on prices.
-- Additive only.

alter table pricing_config add column if not exists referral_credit_cents int not null default 2000
  check (referral_credit_cents between 0 and 100000);
comment on column pricing_config.referral_credit_cents is
  'Referral reward (default row only): the referrer gets this, and the referred vendor is topped up to it counting their signup credit.';

alter table addon_catalog add column if not exists updated_at timestamptz not null default now();
alter table addon_catalog add column if not exists updated_by uuid references profiles(id) on delete set null;

-- The referral reward amount, from the default pricing row (2000 if it can't be read).
create or replace function referral_credit_cents() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select referral_credit_cents from pricing_config where metro_slug is null limit 1), 2000);
$$;
revoke execute on function referral_credit_cents() from public, anon, authenticated;

-- Pay a pending referral once the referred vendor is Verified. Idempotent: only 'pending' rows act.
create or replace function grant_referral_rewards(p_referred uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  r vendor_referrals;
  v_referred_name text;
  v_referrer_name text;
  v_signup int;
  v_paid_this_year int;
  v_referred_amount int;
  v_txn bigint;
  v_reward int := referral_credit_cents();
begin
  select * into r from vendor_referrals where referred_vendor_id = p_referred for update;
  if r.referred_vendor_id is null or r.status <> 'pending' then
    return coalesce(r.status, 'none');
  end if;
  if r.expires_at < now() then
    update vendor_referrals set status = 'expired' where referred_vendor_id = p_referred;
    return 'expired';
  end if;
  -- One business, two accounts: the same EIN fingerprint on both.
  if exists (
    select 1 from vendor_verifications a join vendor_verifications b on a.ein_hash = b.ein_hash
     where a.vendor_id = r.referred_vendor_id and b.vendor_id = r.referrer_vendor_id and a.ein_hash is not null
  ) then
    update vendor_referrals set status = 'blocked', note = 'same business' where referred_vendor_id = p_referred;
    return 'blocked';
  end if;

  select business_name into v_referred_name from vendors where id = r.referred_vendor_id;
  select business_name into v_referrer_name from vendors where id = r.referrer_vendor_id;
  select count(*) into v_paid_this_year from vendor_referrals
   where referrer_vendor_id = r.referrer_vendor_id and status = 'rewarded'
     and rewarded_at >= date_trunc('year', now());

  -- The new vendor: topped up to the referral reward in total, counting the signup credit (one credit at a time).
  select coalesce(sum(amount_cents), 0)::int into v_signup from wallet_transactions
   where vendor_id = r.referred_vendor_id and kind = 'promo' and note = 'signup';
  v_referred_amount := greatest(0, v_reward - v_signup);
  if v_referred_amount > 0 then
    perform lock_wallet(r.referred_vendor_id);
    insert into wallet_transactions (vendor_id, kind, amount_cents, note)
    values (r.referred_vendor_id, 'promo', v_referred_amount, left('Referral welcome (referred by ' || v_referrer_name || ')', 500))
    returning id into v_txn;
    update vendor_referrals set referred_txn_id = v_txn, referred_amount_cents = v_referred_amount
     where referred_vendor_id = p_referred;
  end if;

  -- The referrer: the referral reward, up to 10 paid referrals a calendar year.
  if v_paid_this_year >= 10 then
    update vendor_referrals set status = 'capped', rewarded_at = now() where referred_vendor_id = p_referred;
    return 'capped';
  end if;
  perform lock_wallet(r.referrer_vendor_id);
  insert into wallet_transactions (vendor_id, kind, amount_cents, note)
  values (r.referrer_vendor_id, 'promo', v_reward, left('Referral: ' || v_referred_name, 500))
  returning id into v_txn;
  update vendor_referrals
     set status = 'rewarded', rewarded_at = now(), referrer_txn_id = v_txn, referrer_amount_cents = v_reward
   where referred_vendor_id = p_referred;
  return 'rewarded';
end $$;
revoke execute on function grant_referral_rewards(uuid) from public, anon, authenticated;
