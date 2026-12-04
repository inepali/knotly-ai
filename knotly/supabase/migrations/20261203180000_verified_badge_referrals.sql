-- Vendor verification steps 3 + 4 (vendor-referrals-verification-spec.md):
--   3. The Verified badge: list_public_vendors returns verification_kind for verified vendors.
--   4. Referrals: each vendor has a code; a vendor who signs up with it is linked to the referrer;
--      when the new vendor becomes Verified, the referrer gets $20 and the new vendor is topped up
--      to $20 (their $10 signup credit counts toward it). 10 paid referrals per referrer per year,
--      90 days to get verified, and a clawback if the new vendor's verification is revoked within
--      90 days of the reward.

-- 3. Badge ----------------------------------------------------------------------------------------

drop function if exists list_public_vendors(text, boolean);
create function list_public_vendors(p_metro text default null, p_require_plan boolean default false)
returns table (
  listing_metro text,
  vendor_id uuid,
  slug text,
  business_name text,
  category text,
  bio text,
  home_metro text,
  service_radius_miles int,
  min_price int,
  updated_at timestamptz,
  cover_thumb_path text,
  rating_avg numeric,
  rating_count int,
  verification_kind text
)
language sql stable set search_path = public as $$
  select m.slug, v.id, v.slug, v.business_name, v.category, v.bio, v.metro_slug, v.service_radius_miles,
         (select min(vp.price)::int from vendor_packages vp where vp.vendor_id = v.id),
         v.updated_at,
         (select pi.thumb_path from vendor_portfolio_images pi where pi.vendor_id = v.id
           order by pi.is_cover desc, pi.sort_order, pi.created_at limit 1),
         r.avg, coalesce(r.n, 0),
         case when v.verified_at is not null then v.verification_kind end
  from metros m
  join vendors v
    on v.published
   and v.slug is not null
   and v.metro_slug is not null
   and (not p_require_plan or v.listed_until > now())
   and (
         v.metro_slug = m.slug
         or (v.location is not null and st_dwithin(
               v.location,
               st_setsrid(st_makepoint(m.lng, m.lat), 4326)::geography,
               coalesce(v.service_radius_miles, 50) * 1609.344
             ))
       )
  left join lateral (
    select round(avg(t.rating)::numeric, 1) as avg, count(*)::int as n
      from testimonials t
     where t.vendor_id = v.id
       and t.rating between 1 and 5
       and (t.verified or t.source in ('knotly_client', 'email_request'))
  ) r on true
  where p_metro is null or m.slug = p_metro;
$$;
revoke execute on function list_public_vendors(text, boolean) from public, anon, authenticated;
grant execute on function list_public_vendors(text, boolean) to service_role;

-- 4. Referral codes --------------------------------------------------------------------------------

alter table vendors add column if not exists referral_code text unique
  check (referral_code ~ '^[A-HJ-NP-Z2-9]{4,10}$');

-- GOLDEN7: up to 6 letters from the business name (no I or O, so it reads cleanly) plus one digit.
create function make_referral_code(p_name text) returns text
language plpgsql volatile set search_path = public as $$
declare
  v_base text;
  v_code text;
  i int := 0;
begin
  v_base := left(regexp_replace(upper(coalesce(p_name, '')), '[^A-HJ-NP-Z]', '', 'g'), 6);
  if length(v_base) < 3 then
    v_base := 'KNTLY';
  end if;
  loop
    i := i + 1;
    v_code := v_base || (2 + floor(random() * 8))::int::text;
    if i > 8 then
      v_code := v_base || (2 + floor(random() * 8))::int::text
                       || substr('ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random() * 24)::int, 1)
                       || (2 + floor(random() * 8))::int::text;
    end if;
    exit when not exists (select 1 from vendors where referral_code = v_code);
    if i > 40 then
      raise exception 'could not make a referral code';
    end if;
  end loop;
  return v_code;
end $$;
revoke execute on function make_referral_code(text) from public, anon, authenticated;

update vendors set referral_code = make_referral_code(business_name) where referral_code is null;

create function vendors_set_referral_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.referral_code is null then
    new.referral_code := make_referral_code(new.business_name);
  end if;
  return new;
end $$;
create trigger vendors_set_referral_code before insert on vendors
  for each row execute function vendors_set_referral_code();

-- 4. Referrals -------------------------------------------------------------------------------------

-- A code the new user arrived with, kept until their vendor row exists (created on first business save).
create table vendor_referral_intents (
  profile_id uuid primary key references profiles on delete cascade,
  code text not null,
  created_at timestamptz not null default now()
);
alter table vendor_referral_intents enable row level security;

create table vendor_referrals (
  referred_vendor_id uuid primary key references vendors on delete cascade,   -- one referrer per vendor
  referrer_vendor_id uuid not null references vendors on delete cascade,
  code text not null,
  status text not null default 'pending'
    check (status in ('pending', 'rewarded', 'expired', 'capped', 'blocked', 'reversed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  rewarded_at timestamptz,
  referrer_amount_cents int not null default 0,
  referred_amount_cents int not null default 0,
  referrer_txn_id bigint references wallet_transactions on delete set null,
  referred_txn_id bigint references wallet_transactions on delete set null,
  reward_email_sent_at timestamptz,
  note text,
  check (referred_vendor_id <> referrer_vendor_id)
);
create index on vendor_referrals (referrer_vendor_id, created_at desc);
alter table vendor_referrals enable row level security;   -- read through the functions below

-- Link a vendor to the referrer behind their saved code. Quietly does nothing when there's no
-- valid code, it's their own, they share an email or phone with the referrer, or they're already linked.
create function attach_vendor_referral(p_vendor uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_referrer uuid;
begin
  if exists (select 1 from vendor_referrals where referred_vendor_id = p_vendor) then
    return false;
  end if;
  select code into v_code from vendor_referral_intents where profile_id = p_vendor;
  if v_code is null then
    return false;
  end if;
  select id into v_referrer from vendors where referral_code = upper(v_code);
  if v_referrer is null or v_referrer = p_vendor then
    return false;
  end if;
  if exists (select 1 from vendors where id = p_vendor and verified_at is not null) then
    return false;                                -- already verified before the code arrived
  end if;
  -- Same person under two accounts (shared email or phone)?
  if exists (
    select 1 from profiles a, profiles b
     where a.id = p_vendor and b.id = v_referrer
       and ((a.email is not null and normalize_email(a.email) = normalize_email(b.email))
            or (a.phone is not null and regexp_replace(a.phone, '[^0-9]', '', 'g') = regexp_replace(coalesce(b.phone, ''), '[^0-9]', '', 'g')))
  ) then
    return false;
  end if;
  insert into vendor_referrals (referred_vendor_id, referrer_vendor_id, code)
  values (p_vendor, v_referrer, upper(v_code))
  on conflict do nothing;
  return found;
end $$;
revoke execute on function attach_vendor_referral(uuid) from public, anon, authenticated;

create function vendors_attach_referral() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform attach_vendor_referral(new.id);
  return null;
end $$;
create trigger vendors_attach_referral after insert on vendors
  for each row execute function vendors_attach_referral();

-- From sign-up (server only): the code from the /join link. First code wins.
create function record_referral_intent(p_user uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_code is null or upper(trim(p_code)) !~ '^[A-HJ-NP-Z2-9]{4,10}$' then
    return;
  end if;
  insert into vendor_referral_intents (profile_id, code) values (p_user, upper(trim(p_code)))
  on conflict (profile_id) do nothing;
  if exists (select 1 from vendors where id = p_user) then
    perform attach_vendor_referral(p_user);
  end if;
end $$;
revoke execute on function record_referral_intent(uuid, text) from public, anon, authenticated;
grant execute on function record_referral_intent(uuid, text) to service_role;

-- A vendor types a code they were given (within 14 days of joining, not yet verified, no referrer yet).
create function vendor_apply_referral_code(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_created timestamptz;
begin
  -- vendors has no created_at; the vendor id is the profile id.
  select p.created_at into v_created from vendors v join profiles p on p.id = v.id where v.id = v_me;
  if v_created is null then
    return 'Save your business details first.';
  end if;
  if exists (select 1 from vendor_referrals where referred_vendor_id = v_me) then
    return 'You already have a referral.';
  end if;
  if v_created < now() - interval '14 days' then
    return 'Referral codes can be added in your first 14 days.';
  end if;
  if not exists (select 1 from vendors where referral_code = upper(trim(p_code)) and id <> v_me) then
    return 'That code doesn''t match a Knotly vendor.';
  end if;
  delete from vendor_referral_intents where profile_id = v_me;
  insert into vendor_referral_intents (profile_id, code) values (v_me, upper(trim(p_code)));
  if attach_vendor_referral(v_me) then
    return 'ok';
  end if;
  return 'That code can''t be used for this account.';
end $$;
revoke execute on function vendor_apply_referral_code(text) from public, anon;
grant execute on function vendor_apply_referral_code(text) to authenticated;

-- Rewards ----------------------------------------------------------------------------------------

-- Pay a pending referral once the referred vendor is Verified. Idempotent: only 'pending' rows act.
create function grant_referral_rewards(p_referred uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  r vendor_referrals;
  v_referred_name text;
  v_referrer_name text;
  v_signup int;
  v_paid_this_year int;
  v_referred_amount int;
  v_txn bigint;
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

  -- The new vendor: topped up to $20 in total, counting the $10 signup credit (one credit at a time).
  select coalesce(sum(amount_cents), 0)::int into v_signup from wallet_transactions
   where vendor_id = r.referred_vendor_id and kind = 'promo' and note = 'signup';
  v_referred_amount := greatest(0, 2000 - v_signup);
  if v_referred_amount > 0 then
    perform lock_wallet(r.referred_vendor_id);
    insert into wallet_transactions (vendor_id, kind, amount_cents, note)
    values (r.referred_vendor_id, 'promo', v_referred_amount, left('Referral welcome (referred by ' || v_referrer_name || ')', 500))
    returning id into v_txn;
    update vendor_referrals set referred_txn_id = v_txn, referred_amount_cents = v_referred_amount
     where referred_vendor_id = p_referred;
  end if;

  -- The referrer: $20, up to 10 paid referrals a calendar year.
  if v_paid_this_year >= 10 then
    update vendor_referrals set status = 'capped', rewarded_at = now() where referred_vendor_id = p_referred;
    return 'capped';
  end if;
  perform lock_wallet(r.referrer_vendor_id);
  insert into wallet_transactions (vendor_id, kind, amount_cents, note)
  values (r.referrer_vendor_id, 'promo', 2000, left('Referral: ' || v_referred_name, 500))
  returning id into v_txn;
  update vendor_referrals
     set status = 'rewarded', rewarded_at = now(), referrer_txn_id = v_txn, referrer_amount_cents = 2000
   where referred_vendor_id = p_referred;
  return 'rewarded';
end $$;
revoke execute on function grant_referral_rewards(uuid) from public, anon, authenticated;

-- Take a referral's credits back after a revoke (within 90 days of the reward). Never below $0 available.
create function reverse_referral_rewards(p_referred uuid, p_admin uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r vendor_referrals;
  v_take int;
begin
  select * into r from vendor_referrals where referred_vendor_id = p_referred for update;
  if r.referred_vendor_id is null or r.status not in ('rewarded', 'capped')
     or r.rewarded_at < now() - interval '90 days' then
    return;
  end if;
  if r.referred_amount_cents > 0 then
    perform lock_wallet(r.referred_vendor_id);
    v_take := least(r.referred_amount_cents, greatest(wallet_available(r.referred_vendor_id), 0));
    if v_take > 0 then
      insert into wallet_transactions (vendor_id, kind, amount_cents, note, created_by)
      values (r.referred_vendor_id, 'adjust', -v_take, left('Referral credit reversed: ' || p_reason, 500), p_admin);
    end if;
  end if;
  if r.referrer_amount_cents > 0 then
    perform lock_wallet(r.referrer_vendor_id);
    v_take := least(r.referrer_amount_cents, greatest(wallet_available(r.referrer_vendor_id), 0));
    if v_take > 0 then
      insert into wallet_transactions (vendor_id, kind, amount_cents, note, created_by)
      values (r.referrer_vendor_id, 'adjust', -v_take, left('Referral credit reversed: ' || p_reason, 500), p_admin);
    end if;
  end if;
  update vendor_referrals set status = 'reversed', note = left(p_reason, 500) where referred_vendor_id = p_referred;
end $$;
revoke execute on function reverse_referral_rewards(uuid, uuid, text) from public, anon, authenticated;

-- Same as 20261203160000, plus: pay a pending referral the first time the vendor is verified.
create or replace function refresh_vendor_verification(p_vendor uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r vendor_verifications;
  v_ok boolean;
  v_was timestamptz;
begin
  select * into r from vendor_verifications where vendor_id = p_vendor;
  select verified_at into v_was from vendors where id = p_vendor;
  v_ok := r.vendor_id is not null
          and r.call_status = 'done'
          and r.identity_status = 'approved'
          and vendor_has_client_review(p_vendor);
  if v_ok and v_was is null then
    update vendors set verified_at = now(), verification_kind = r.identity_kind where id = p_vendor;
    insert into vendor_verification_events (vendor_id, kind) values (p_vendor, 'verified');
    perform grant_referral_rewards(p_vendor);
  elsif not v_ok and v_was is not null then
    update vendors set verified_at = null, verification_kind = null where id = p_vendor;
    insert into vendor_verification_events (vendor_id, kind) values (p_vendor, 'unverified');
  end if;
  return v_ok;
end $$;

-- Same as 20261203160000, plus the referral clawback.
create or replace function admin_revoke_verification(p_vendor uuid, p_admin uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason.';
  end if;
  update vendor_verifications
     set identity_status = 'rejected', identity_note = trim(p_reason), identity_reviewed_by = p_admin,
         identity_reviewed_at = now(), updated_at = now()
   where vendor_id = p_vendor;
  insert into vendor_verification_events (vendor_id, actor, kind, note) values (p_vendor, p_admin, 'revoked', trim(p_reason));
  perform refresh_vendor_verification(p_vendor);
  perform reverse_referral_rewards(p_vendor, p_admin, trim(p_reason));
end $$;

-- Nightly: referrals not verified in time.
create function expire_vendor_referrals() returns int
language sql security definer set search_path = public as $$
  with x as (
    update vendor_referrals set status = 'expired'
     where status = 'pending' and expires_at < now()
    returning 1
  )
  select count(*)::int from x;
$$;
revoke execute on function expire_vendor_referrals() from public, anon, authenticated;
grant execute on function expire_vendor_referrals() to service_role;

-- Reads -------------------------------------------------------------------------------------------

-- The vendor's Referrals page: their code, who referred them, and the vendors they referred.
create function vendor_referral_overview()
returns table (
  my_code text,
  referred_by text,
  referred_by_status text,
  referred_vendor text,
  status text,
  created_at timestamptz,
  expires_at timestamptz,
  rewarded_at timestamptz,
  referrer_amount_cents int,
  call_done boolean,
  has_client_review boolean,
  business_approved boolean
)
language sql stable security definer set search_path = public as $$
  with me as (
    select v.id, v.referral_code,
           (select rv.business_name from vendor_referrals x join vendors rv on rv.id = x.referrer_vendor_id
             where x.referred_vendor_id = v.id) as referred_by,
           (select x.status from vendor_referrals x where x.referred_vendor_id = v.id) as referred_by_status
      from vendors v where v.id = auth.uid()
  )
  select me.referral_code, me.referred_by, me.referred_by_status,
         rv.business_name, x.status, x.created_at, x.expires_at, x.rewarded_at, x.referrer_amount_cents,
         coalesce(vv.call_status = 'done', false),
         case when rv.id is null then null else vendor_has_client_review(rv.id) end,
         coalesce(vv.identity_status = 'approved', false)
    from me
    left join vendor_referrals x on x.referrer_vendor_id = me.id
    left join vendors rv on rv.id = x.referred_vendor_id
    left join vendor_verifications vv on vv.vendor_id = rv.id
   order by x.created_at desc nulls last;
$$;
revoke execute on function vendor_referral_overview() from public, anon;
grant execute on function vendor_referral_overview() to authenticated;

-- For the reward emails (server only): rewarded or capped referrals not yet emailed.
create function referral_rewards_to_email()
returns table (referred_vendor_id uuid, status text, referrer_email text, referrer_name text,
               referred_email text, referred_name text, referrer_amount_cents int, referred_amount_cents int)
language sql stable security definer set search_path = public as $$
  select x.referred_vendor_id, x.status, pa.email, va.business_name, pb.email, vb.business_name,
         x.referrer_amount_cents, x.referred_amount_cents
    from vendor_referrals x
    join vendors va on va.id = x.referrer_vendor_id join profiles pa on pa.id = va.id
    join vendors vb on vb.id = x.referred_vendor_id join profiles pb on pb.id = vb.id
   where x.status in ('rewarded', 'capped') and x.reward_email_sent_at is null
   limit 50;
$$;
revoke execute on function referral_rewards_to_email() from public, anon, authenticated;
grant execute on function referral_rewards_to_email() to service_role;
