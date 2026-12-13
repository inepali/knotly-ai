-- Founder Members v2 (founder-vendors-spec.md, Dec 13 2026). Replaces the automatic "first 100 to
-- sign up" rule from 20261212210000_founder_vendors.sql:
--   * An admin (owner or admin level) grants Founder Member by hand, from Vendor 360, once the vendor
--     has founder_bonus_referrals (default 3) verified referrals and a spot is left (founder_limit).
--   * The badge is permanent: once founder_at is set it can't be changed or cleared.
--   * The founder bonus (default $40) is paid with the badge and is never taken back.
--   * A Founder Member can't be marked as a test vendor (and a test vendor can't be granted).
--   * Referrals no longer expire (vendor-referrals-verification-spec.md): expires_at is cleared and
--     expired referrals go back to pending; those whose vendor is already verified are paid now.
-- Data fixes (approved by Sanjay): Wild Bloom Florals loses its v1 founder spot; Doko Test is a real
-- vendor, keeps its spot and is renamed Doko Solution. Its URL slug is stable and doesn't change.

-- 1. One-off data fixes (before the permanence guard exists) ----------------------------------------
do $$
declare
  r record;
begin
  for r in select id, founder_at, founder_bonus_paid_at from vendors
            where business_name = 'Wild Bloom Florals' and founder_at is not null loop
    update vendors set founder_at = null, founder_bonus_paid_at = null, founder_bonus_txn_id = null where id = r.id;
    insert into admin_audit_log (admin_id, admin_level, action, target_type, target_id, reason, before, after)
    values (null, 'system', 'revoke_founder', 'vendor', r.id::text, 'v1 backfill, not eligible',
            jsonb_build_object('founder_at', r.founder_at, 'founder_bonus_paid_at', r.founder_bonus_paid_at),
            jsonb_build_object('founder_at', null));
  end loop;

  for r in select id from vendors where business_name = 'Doko Test' loop
    update vendors set business_name = 'Doko Solution', updated_at = now() where id = r.id;
    insert into admin_audit_log (admin_id, admin_level, action, target_type, target_id, reason, before, after)
    values (null, 'system', 'update_business_name', 'vendor', r.id::text, 'Real vendor, renamed (founder-vendors-spec.md F11)',
            jsonb_build_object('business_name', 'Doko Test'), jsonb_build_object('business_name', 'Doko Solution'));
  end loop;
end $$;

-- 2. Columns ------------------------------------------------------------------------------------------
alter table vendors add column if not exists founder_granted_by uuid references profiles on delete set null;
comment on column vendors.founder_at is 'When an admin made the vendor a Founder Member. Permanent once set.';
comment on column vendors.founder_granted_by is 'Admin who granted Founder Member; null for v1 founders.';
comment on column pricing_config.founder_limit is 'How many Founder Member badges can be granted (default row only).';
comment on column pricing_config.founder_bonus_referrals is 'Verified referrals needed to become a Founder Member (and for the bonus).';
-- Users never write these (vendors uses column-level grants; they aren't granted).

-- 3. No more automatic founders --------------------------------------------------------------------
drop trigger if exists vendors_claim_founder on vendors;
drop function if exists vendors_claim_founder();
drop function if exists claim_founder_spot(uuid);
-- The v1 trigger that cleared founder_at when a vendor was marked as test. Now it's refused instead.
drop trigger if exists vendors_founder_test_flag on vendors;
drop function if exists vendors_founder_test_flag();

-- 4. Guards -----------------------------------------------------------------------------------------
-- Fails the migration if a founder is also a test vendor (spec: fix the data first).
alter table vendors add constraint vendors_founder_not_test
  check (not (founder_at is not null and coalesce(is_test, false)));

-- Permanent badge and bonus. Runs for every role, the service role included.
create function vendors_founder_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.founder_at is not null and (
       new.founder_at is distinct from old.founder_at
       or new.founder_granted_by is distinct from old.founder_granted_by) then
    raise exception 'Founder Member is permanent.' using errcode = 'KN409';
  end if;
  if old.founder_bonus_paid_at is not null and new.founder_bonus_paid_at is distinct from old.founder_bonus_paid_at then
    raise exception 'The Founder Member bonus is permanent.' using errcode = 'KN409';
  end if;
  if new.founder_at is not null and coalesce(new.is_test, false) and not coalesce(old.is_test, false) then
    raise exception 'Founder Members can''t be marked as test vendors.' using errcode = 'KN409';
  end if;
  return new;
end $$;
revoke execute on function vendors_founder_guard() from public, anon, authenticated;
create trigger vendors_founder_guard before update on vendors
  for each row execute function vendors_founder_guard();

-- 5. Counting -----------------------------------------------------------------------------------------
-- Verified referrals: the referred vendor is Verified (rewarded, or capped by the yearly limit).
create function vendor_verified_referral_count(p_vendor uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from vendor_referrals
   where referrer_vendor_id = p_vendor and status in ('rewarded', 'capped');
$$;
revoke execute on function vendor_verified_referral_count(uuid) from public, anon, authenticated;
grant execute on function vendor_verified_referral_count(uuid) to service_role;

-- 6. Grant ------------------------------------------------------------------------------------------
create function admin_grant_founder(p_admin uuid, p_vendor uuid, p_reason text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v vendors;
  s record;
  v_taken int;
  v_refs int;
begin
  perform assert_admin(p_admin); -- owners and admins both grant directly (spec F10)
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('knotly_founder_spots'));
  select * into v from vendors where id = p_vendor for update;
  if v.id is null then
    raise exception 'Vendor not found.' using errcode = 'P0002';
  end if;
  if v.founder_at is not null then
    raise exception 'Already a Founder Member since %.', to_char(v.founder_at at time zone 'America/New_York', 'Mon FMDD, YYYY') using errcode = 'KN409';
  end if;
  if coalesce(v.is_test, false) then
    raise exception 'Test vendors can''t be Founder Members.' using errcode = 'KN409';
  end if;
  select * into s from founder_settings();
  v_refs := vendor_verified_referral_count(p_vendor);
  if v_refs < s.bonus_referrals then
    raise exception 'Needs % verified referrals (has %).', s.bonus_referrals, v_refs using errcode = 'KN409';
  end if;
  select count(*) into v_taken from vendors where founder_at is not null;
  if v_taken >= s.spot_limit then
    raise exception 'No Founder Member spots left.' using errcode = 'KN409';
  end if;

  update vendors set founder_at = now(), founder_granted_by = p_admin where id = p_vendor;
  perform admin_log(p_admin, 'grant_founder', 'vendor', p_vendor::text, trim(p_reason),
                    jsonb_build_object('founder_at', null),
                    jsonb_build_object('founder_at', now(), 'verified_referrals', v_refs), null);
  return grant_founder_bonus(p_vendor);
end $$;
revoke execute on function admin_grant_founder(uuid, uuid, text) from public, anon, authenticated;
grant execute on function admin_grant_founder(uuid, uuid, text) to service_role;

-- Same as v1, with the new wallet label. Still idempotent; runs on grant and when a referral is
-- verified (that path covers v1 founders who reach the referral count later).
create or replace function grant_founder_bonus(p_vendor uuid) returns text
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
  v_done := vendor_verified_referral_count(p_vendor);
  if v_done < s.bonus_referrals then
    return 'not_yet';
  end if;
  if s.bonus_cents <= 0 then
    return 'no_bonus';
  end if;
  perform lock_wallet(p_vendor);
  insert into wallet_transactions (vendor_id, kind, amount_cents, note)
  values (p_vendor, 'promo', s.bonus_cents, 'Founder Member bonus')
  returning id into v_txn;
  update vendors set founder_bonus_paid_at = now(), founder_bonus_txn_id = v_txn where id = p_vendor;
  return 'granted';
end $$;
revoke execute on function grant_founder_bonus(uuid) from public, anon, authenticated;

-- 7. Reads ------------------------------------------------------------------------------------------
-- Admin: founder facts for every vendor that is a founder or has verified referrals. Server only.
-- third_verified_at: when the vendor reached the needed count (for "Founder reviews", oldest first).
create function admin_founder_facts(p_admin uuid)
returns table (vendor_id uuid, founder_at timestamptz, founder_granted_by uuid, verified_referrals int,
               qualified_at timestamptz, eligible boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  s record;
begin
  perform assert_admin(p_admin);
  select * into s from founder_settings();
  return query
  with refs as (
    select x.referrer_vendor_id as vid, x.rewarded_at,
           row_number() over (partition by x.referrer_vendor_id order by x.rewarded_at nulls last) as n,
           count(*) over (partition by x.referrer_vendor_id) as total
      from vendor_referrals x
     where x.status in ('rewarded', 'capped')
  ), agg as (
    select vid, max(total)::int as total, max(rewarded_at) filter (where n = s.bonus_referrals) as qualified_at
      from refs group by vid
  )
  select v.id, v.founder_at, v.founder_granted_by, coalesce(a.total, 0), a.qualified_at,
         v.founder_at is null and not coalesce(v.is_test, false) and coalesce(a.total, 0) >= s.bonus_referrals
    from vendors v
    left join agg a on a.vid = v.id
   where v.founder_at is not null or a.vid is not null;
end $$;
revoke execute on function admin_founder_facts(uuid) from public, anon, authenticated;
grant execute on function admin_founder_facts(uuid) to service_role;

-- The vendor's own status (Refer a Friend): adds spots left, so a non-founder sees how many remain.
drop function if exists vendor_founder_status();
create function vendor_founder_status()
returns table (is_founder boolean, onboarded int, needed int, bonus_cents int, bonus_paid_at timestamptz, spots_left int)
language sql stable security definer set search_path = public as $$
  select v.founder_at is not null,
         vendor_verified_referral_count(v.id),
         s.bonus_referrals, s.bonus_cents, v.founder_bonus_paid_at,
         greatest(s.spot_limit - (select count(*)::int from vendors f where f.founder_at is not null), 0)
    from vendors v, founder_settings() s
   where v.id = auth.uid();
$$;
revoke execute on function vendor_founder_status() from public, anon;
grant execute on function vendor_founder_status() to authenticated;

-- 8. Referrals don't expire (vendor-referrals-verification-spec.md, Dec 13) ---------------------------
alter table vendor_referrals alter column expires_at drop not null;
alter table vendor_referrals alter column expires_at drop default;
update vendor_referrals set status = 'pending', expires_at = null where status = 'expired';
update vendor_referrals set expires_at = null where status = 'pending';
comment on column vendor_referrals.expires_at is 'Unused since Dec 13 2026: referrals no longer expire.';
-- grant_referral_rewards() and expire_vendor_referrals() compare expires_at < now(); with null that is
-- never true, so neither expires anything any more.

-- Pay reopened referrals whose vendor is already verified (and any founder bonus that follows).
select grant_referral_rewards(x.referred_vendor_id)
  from vendor_referrals x join vendors v on v.id = x.referred_vendor_id
 where x.status = 'pending' and v.verified_at is not null;

-- 9. The saved (off) announcement promo: new name and the 3-referrals rule (spec §6) ---------------
update home_promos
   set headline = replace(headline, 'Founder Vendors', 'Founder Members'),
       body = 'Refer 3 vendors who get verified. Earn the Founder badge for good and $100 in credit.',
       updated_at = now()
 where headline like '%Founder Vendors%';
update home_promos
   set badge = replace(badge, 'Founder Vendor', 'Founder Member'),
       body = replace(body, 'Founder Vendor', 'Founder Member'),
       cta_label = replace(cta_label, 'Founder Vendor', 'Founder Member')
 where concat(badge, body, cta_label) like '%Founder Vendor%';
