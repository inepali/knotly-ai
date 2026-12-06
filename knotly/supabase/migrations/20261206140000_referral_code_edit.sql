-- Vendors choose their own referral code ("Edit code" on Account → Refer a Friend).
--   * vendor_set_referral_code(code)  the vendor's own change, at most once every 30 days
--   * referral_code_aliases           every old code keeps pointing at the same vendor, so links
--                                     already shared (…/join?ref=OLDCODE) still work
--   * referrer_for_code(code)         one lookup (current code or old code) used everywhere
--   * codes may now use I and O too (0 and 1 stay out, so nothing reads ambiguously): BIGDAY
-- Additive: one table, one column, functions recreated with the same arguments, one widened check.

alter table vendors drop constraint if exists vendors_referral_code_check;
alter table vendors add constraint vendors_referral_code_check check (referral_code ~ '^[A-Z2-9]{4,10}$');

-- Same as 20261203180000_verified_badge_referrals.sql, with the wider code pattern.
create or replace function record_referral_intent(p_user uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_code is null or upper(trim(p_code)) !~ '^[A-Z2-9]{4,10}$' then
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

create table referral_code_aliases (
  code text primary key check (code ~ '^[A-Z2-9]{4,10}$'),
  vendor_id uuid not null references vendors on delete cascade,
  created_at timestamptz not null default now()
);
create index on referral_code_aliases (vendor_id);
alter table referral_code_aliases enable row level security;   -- server and functions only

alter table vendors add column referral_code_changed_at timestamptz;

-- Current code first, then an old one. Null when nobody has it.
create function referrer_for_code(p_code text) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select id from vendors where referral_code = upper(trim(p_code))),
    (select vendor_id from referral_code_aliases where code = upper(trim(p_code)))
  )
$$;
revoke execute on function referrer_for_code(text) from public, anon, authenticated;

-- Same as 20261203180000_verified_badge_referrals.sql; new codes also avoid old ones.
create or replace function make_referral_code(p_name text) returns text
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
    exit when referrer_for_code(v_code) is null;
    if i > 40 then
      raise exception 'could not make a referral code';
    end if;
  end loop;
  return v_code;
end $$;
revoke execute on function make_referral_code(text) from public, anon, authenticated;

-- Same as 20261203180000_verified_badge_referrals.sql, but an old code finds the referrer too.
create or replace function attach_vendor_referral(p_vendor uuid) returns boolean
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
  v_referrer := referrer_for_code(v_code);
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

-- Same as 20261203180000_verified_badge_referrals.sql, but an old code is accepted too.
create or replace function vendor_apply_referral_code(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_created timestamptz;
  v_referrer uuid;
begin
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
  v_referrer := referrer_for_code(p_code);
  if v_referrer is null or v_referrer = v_me then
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

-- The vendor picks a new code. Returns 'ok' or a message to show. The old code becomes an alias.
create function vendor_set_referral_code(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_new text := upper(trim(coalesce(p_code, '')));
  v_current text;
  v_changed timestamptz;
  v_owner uuid;
begin
  if v_new !~ '^[A-Z2-9]{4,10}$' then
    return 'Use 4 to 10 capital letters and numbers 2–9 (no 0 or 1).';
  end if;
  if v_new in ('KNOTLY', 'ADMIN', 'SUPPORT', 'HELP', 'TEST', 'STAFF', 'TEAM') then
    return 'That code is reserved. Try another.';
  end if;
  select referral_code, referral_code_changed_at into v_current, v_changed from vendors where id = v_me for update;
  if not found then
    return 'Save your business details first.';
  end if;
  if v_current = v_new then
    return 'ok';
  end if;
  if v_changed is not null and v_changed > now() - interval '30 days' then
    return 'You can change your code once every 30 days.';
  end if;
  v_owner := referrer_for_code(v_new);
  if v_owner is not null and v_owner <> v_me then
    return 'That code is taken. Try another.';
  end if;
  -- Taking back one of your own old codes is fine.
  delete from referral_code_aliases where code = v_new and vendor_id = v_me;
  if v_current is not null then
    insert into referral_code_aliases (code, vendor_id) values (v_current, v_me) on conflict (code) do nothing;
  end if;
  update vendors set referral_code = v_new, referral_code_changed_at = now() where id = v_me;
  return 'ok';
exception
  when unique_violation then
    return 'That code is taken. Try another.';
end $$;
revoke execute on function vendor_set_referral_code(text) from public, anon;
grant execute on function vendor_set_referral_code(text) to authenticated;
