-- Founder Vendors (founder-vendors-spec.md). Additive.
--   1. The first N real vendors (default 100, test vendors don't count) become Founder Vendors when
--      their vendor row is created. Marking a vendor as a test vendor frees its spot.
--   2. Founders get a badge next to the business name (read by the app from vendors.founder_at).
--   3. Founders get a one-time bonus (default $40) once N of their referrals (default 3) are fully
--      onboarded (rewarded or capped, i.e. the referred vendor is Verified). On top of the usual
--      referral reward ($20 each today) — 3 × $20 + $40 = $100. No deadline; credit doesn't expire.
-- Limit, bonus and referral count live on the default pricing_config row (owner-editable).

-- 1. Settings ------------------------------------------------------------------------------------
alter table pricing_config add column if not exists founder_limit int not null default 100
  check (founder_limit between 0 and 10000);
alter table pricing_config add column if not exists founder_bonus_cents int not null default 4000
  check (founder_bonus_cents between 0 and 100000);
alter table pricing_config add column if not exists founder_bonus_referrals int not null default 3
  check (founder_bonus_referrals between 1 and 50);
comment on column pricing_config.founder_limit is 'How many Founder Vendor spots there are (default row only).';
comment on column pricing_config.founder_bonus_cents is 'One-time founder bonus once founder_bonus_referrals referrals are onboarded.';

create function founder_settings() returns table (spot_limit int, bonus_cents int, bonus_referrals int)
language sql stable security definer set search_path = public as $$
  select coalesce(p.founder_limit, 100), coalesce(p.founder_bonus_cents, 4000), coalesce(p.founder_bonus_referrals, 3)
    from (select 1) one
    left join pricing_config p on p.metro_slug is null
   limit 1;
$$;
revoke execute on function founder_settings() from public, anon, authenticated;

-- 2. Founder spots -------------------------------------------------------------------------------
alter table vendors add column if not exists founder_at timestamptz;
alter table vendors add column if not exists founder_bonus_paid_at timestamptz;
alter table vendors add column if not exists founder_bonus_txn_id bigint references wallet_transactions on delete set null;
comment on column vendors.founder_at is 'Set when the vendor took one of the Founder Vendor spots; null otherwise.';
create index if not exists vendors_founder on vendors (founder_at) where founder_at is not null;

-- Give the vendor a spot if one is left. Serialized so two sign-ups can't take the last spot.
create function claim_founder_spot(p_vendor uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_limit int;
  v_taken int;
begin
  perform pg_advisory_xact_lock(hashtext('knotly_founder_spots'));
  if exists (select 1 from vendors where id = p_vendor and (founder_at is not null or coalesce(is_test, false))) then
    return false;
  end if;
  select spot_limit into v_limit from founder_settings();
  select count(*) into v_taken from vendors where founder_at is not null;
  if v_taken >= v_limit then
    return false;
  end if;
  update vendors set founder_at = now() where id = p_vendor;
  return found;
end $$;
revoke execute on function claim_founder_spot(uuid) from public, anon, authenticated;

create function vendors_claim_founder() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform claim_founder_spot(new.id);
  return null;
end $$;
create trigger vendors_claim_founder after insert on vendors
  for each row execute function vendors_claim_founder();

-- A vendor marked as a test vendor gives its spot back.
create function vendors_founder_test_flag() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(new.is_test, false) and not coalesce(old.is_test, false) then
    new.founder_at := null;
  end if;
  return new;
end $$;
create trigger vendors_founder_test_flag before update of is_test on vendors
  for each row execute function vendors_founder_test_flag();

-- Backfill: real vendors that exist today, in sign-up order.
with ranked as (
  select v.id, p.created_at, row_number() over (order by p.created_at, v.id) as n
    from vendors v join profiles p on p.id = v.id
   where not coalesce(v.is_test, false) and v.founder_at is null
)
update vendors v set founder_at = r.created_at
  from ranked r, founder_settings() s
 where v.id = r.id and r.n <= s.spot_limit;

-- 3. Founder bonus -------------------------------------------------------------------------------
-- Pay the bonus once the founder has enough onboarded referrals. Idempotent.
create function grant_founder_bonus(p_vendor uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v vendors;
  s record;
  v_done int;
  v_txn bigint;
begin
  select * into v from vendors where id = p_vendor for update;
  if v.id is null or v.founder_at is null then
    return 'not_founder';
  end if;
  if v.founder_bonus_paid_at is not null then
    return 'paid';
  end if;
  select * into s from founder_settings();
  select count(*) into v_done from vendor_referrals
   where referrer_vendor_id = p_vendor and status in ('rewarded', 'capped');
  if v_done < s.bonus_referrals then
    return 'not_yet';
  end if;
  if s.bonus_cents <= 0 then
    return 'no_bonus';
  end if;
  perform lock_wallet(p_vendor);
  insert into wallet_transactions (vendor_id, kind, amount_cents, note)
  values (p_vendor, 'promo', s.bonus_cents, 'Founder Vendor bonus: ' || s.bonus_referrals || ' referrals onboarded')
  returning id into v_txn;
  update vendors set founder_bonus_paid_at = now(), founder_bonus_txn_id = v_txn where id = p_vendor;
  return 'granted';
end $$;
revoke execute on function grant_founder_bonus(uuid) from public, anon, authenticated;

create function vendor_referrals_founder_bonus() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('rewarded', 'capped') and old.status is distinct from new.status then
    perform grant_founder_bonus(new.referrer_vendor_id);
  end if;
  return null;
end $$;
create trigger vendor_referrals_founder_bonus after update of status on vendor_referrals
  for each row execute function vendor_referrals_founder_bonus();

-- Founders who already qualify (none expected today).
select grant_founder_bonus(id) from vendors where founder_at is not null and founder_bonus_paid_at is null;

-- 4. Reads ---------------------------------------------------------------------------------------
-- Home page promo ("{founder_spots_left} of {founder_limit} spots left"). Server only.
create function founder_spots() returns table (spot_limit int, taken int, spots_left int)
language sql stable security definer set search_path = public as $$
  select s.spot_limit, t.n, greatest(s.spot_limit - t.n, 0)
    from founder_settings() s,
         (select count(*)::int as n from vendors where founder_at is not null) t;
$$;
revoke execute on function founder_spots() from public, anon, authenticated;
grant execute on function founder_spots() to service_role;

-- The vendor's own founder status, for Refer a Friend.
create function vendor_founder_status()
returns table (is_founder boolean, onboarded int, needed int, bonus_cents int, bonus_paid_at timestamptz)
language sql stable security definer set search_path = public as $$
  select v.founder_at is not null,
         (select count(*)::int from vendor_referrals x where x.referrer_vendor_id = v.id and x.status in ('rewarded', 'capped')),
         s.bonus_referrals, s.bonus_cents, v.founder_bonus_paid_at
    from vendors v, founder_settings() s
   where v.id = auth.uid();
$$;
revoke execute on function vendor_founder_status() from public, anon;
grant execute on function vendor_founder_status() to authenticated;
