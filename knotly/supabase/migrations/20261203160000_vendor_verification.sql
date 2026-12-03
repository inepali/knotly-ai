-- Vendor verification, step 1 (vendor-referrals-verification-spec.md): the three checks, the vendor's
-- checklist and the admin review queue. Sole-proprietor identity (Stripe Identity), the badge and
-- referrals come in later steps.
--
-- A vendor is Verified when:
--   1. the Knotly team has had the owner call (admin marks it done),
--   2. at least one review was written by a client (not added by the vendor), and
--   3. their business identity is approved (registered business: EIN + legal name + address, checked
--      by an admin against an IRS letter or state registration).
-- The full EIN is never stored: only its last 4 digits and an HMAC (computed on the server with
-- EIN_HASH_KEY) to stop one business verifying two accounts.

alter table vendors
  add column if not exists verified_at timestamptz,
  add column if not exists verification_kind text check (verification_kind in ('business', 'sole_prop'));

-- Small app-wide settings admins can change without a deploy.
create table if not exists app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles on delete set null
);
alter table app_settings enable row level security;
-- Only these keys are readable by signed-in users (none of them are secret).
create policy "public settings readable" on app_settings for select to authenticated
  using (key in ('verification_booking_url'));

create table vendor_verifications (
  vendor_id uuid primary key references vendors on delete cascade,
  call_status text not null default 'not_started' check (call_status in ('not_started', 'booked', 'done')),
  call_booked_at timestamptz,
  call_done_at timestamptz,
  call_done_by uuid references profiles on delete set null,
  call_notes text check (char_length(call_notes) <= 2000),
  call_spoke_with text check (char_length(call_spoke_with) <= 120),
  identity_kind text check (identity_kind in ('business', 'sole_prop')),
  identity_status text not null default 'not_started'
    check (identity_status in ('not_started', 'in_review', 'needs_attention', 'approved', 'rejected')),
  legal_name text check (char_length(legal_name) between 2 and 160),
  address_line1 text check (char_length(address_line1) <= 160),
  address_city text check (char_length(address_city) <= 80),
  address_state text check (address_state ~ '^[A-Z]{2}$'),
  address_zip text check (address_zip ~ '^\d{5}(-\d{4})?$'),
  ein_last4 text check (ein_last4 ~ '^\d{4}$'),
  ein_hash text unique,                 -- HMAC-SHA256 hex; one EIN per vendor account
  ein_doc_path text,                    -- private storage path ({vendor}/{file}); admins only
  submitted_at timestamptz,
  identity_reviewed_by uuid references profiles on delete set null,
  identity_reviewed_at timestamptz,
  identity_note text check (char_length(identity_note) <= 1000),   -- shown to the vendor
  updated_at timestamptz not null default now()
);

create table vendor_verification_events (
  id bigserial primary key,
  vendor_id uuid not null references vendors on delete cascade,
  actor uuid references profiles on delete set null,
  kind text not null,
  note text,
  created_at timestamptz not null default now()
);
create index on vendor_verification_events (vendor_id, created_at desc);

-- No direct access: vendors and admins go through the functions below.
alter table vendor_verifications enable row level security;
alter table vendor_verification_events enable row level security;

-- Private bucket for EIN letters (used when storage for this area is Supabase; R2 needs nothing).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vendor-verification', 'vendor-verification', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Checks -----------------------------------------------------------------------------------------

-- Same rule as the listing stars: a review written by a client, not added by the vendor.
create function vendor_has_client_review(p_vendor uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from testimonials t
     where t.vendor_id = p_vendor
       and (t.verified or t.source in ('knotly_client', 'email_request'))
  );
$$;
revoke execute on function vendor_has_client_review(uuid) from public, anon, authenticated;

-- Recompute Verified from the three checks. Logs a change. Returns whether the vendor is verified.
-- (Step 4 hooks the referral reward in here, the first time verified_at is set.)
create function refresh_vendor_verification(p_vendor uuid) returns boolean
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
  elsif not v_ok and v_was is not null then
    update vendors set verified_at = null, verification_kind = null where id = p_vendor;
    insert into vendor_verification_events (vendor_id, kind) values (p_vendor, 'unverified');
  end if;
  return v_ok;
end $$;
revoke execute on function refresh_vendor_verification(uuid) from public, anon, authenticated;

-- A client review added or removed can complete (or undo) step 2.
create function testimonials_refresh_verification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform refresh_vendor_verification(coalesce(new.vendor_id, old.vendor_id));
  return null;
end $$;
create trigger testimonials_refresh_verification
  after insert or update or delete on testimonials
  for each row execute function testimonials_refresh_verification();

-- Vendor side ------------------------------------------------------------------------------------

-- The vendor's checklist. Never returns the EIN hash or the document path.
create function vendor_verification_status()
returns table (
  call_status text, call_done_at timestamptz,
  has_client_review boolean,
  identity_kind text, identity_status text, identity_note text,
  legal_name text, address_line1 text, address_city text, address_state text, address_zip text,
  ein_last4 text, has_document boolean, submitted_at timestamptz,
  verified_at timestamptz, verification_kind text
)
language sql stable security definer set search_path = public as $$
  select coalesce(r.call_status, 'not_started'), r.call_done_at,
         vendor_has_client_review(v.id),
         r.identity_kind, coalesce(r.identity_status, 'not_started'), r.identity_note,
         r.legal_name, r.address_line1, r.address_city, r.address_state, r.address_zip,
         r.ein_last4, r.ein_doc_path is not null, r.submitted_at,
         v.verified_at, v.verification_kind
    from vendors v left join vendor_verifications r on r.vendor_id = v.id
   where v.id = auth.uid();
$$;
revoke execute on function vendor_verification_status() from public, anon;
grant execute on function vendor_verification_status() to authenticated;

-- "I've booked my call."
create function vendor_mark_call_booked() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from vendors where id = auth.uid()) then
    raise exception 'not a vendor' using errcode = '42501';
  end if;
  insert into vendor_verifications (vendor_id, call_status, call_booked_at)
  values (auth.uid(), 'booked', now())
  on conflict (vendor_id) do update
    set call_status = 'booked', call_booked_at = now(), updated_at = now()
    where vendor_verifications.call_status = 'not_started';
  insert into vendor_verification_events (vendor_id, actor, kind) values (auth.uid(), auth.uid(), 'call_booked');
end $$;
revoke execute on function vendor_mark_call_booked() from public, anon;
grant execute on function vendor_mark_call_booked() to authenticated;

-- Registered business details (server only: the server checked the vendor, validated the fields,
-- computed the EIN HMAC and checked the uploaded letter). Refused once approved.
create function submit_business_identity(
  p_vendor uuid, p_legal_name text, p_line1 text, p_city text, p_state text, p_zip text,
  p_ein_last4 text, p_ein_hash text, p_doc_path text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  select identity_status into v_status from vendor_verifications where vendor_id = p_vendor;
  if v_status = 'approved' then
    raise exception 'already approved';
  end if;
  if exists (select 1 from vendor_verifications where ein_hash = p_ein_hash and vendor_id <> p_vendor) then
    raise exception 'ein_taken';
  end if;
  insert into vendor_verifications (vendor_id, identity_kind, identity_status, legal_name, address_line1,
                                    address_city, address_state, address_zip, ein_last4, ein_hash,
                                    ein_doc_path, submitted_at, identity_note)
  values (p_vendor, 'business', 'in_review', p_legal_name, p_line1, p_city, p_state, p_zip, p_ein_last4,
          p_ein_hash, p_doc_path, now(), null)
  on conflict (vendor_id) do update set
    identity_kind = 'business', identity_status = 'in_review', legal_name = excluded.legal_name,
    address_line1 = excluded.address_line1, address_city = excluded.address_city,
    address_state = excluded.address_state, address_zip = excluded.address_zip,
    ein_last4 = excluded.ein_last4, ein_hash = excluded.ein_hash, ein_doc_path = excluded.ein_doc_path,
    submitted_at = now(), identity_note = null, updated_at = now();
  insert into vendor_verification_events (vendor_id, actor, kind) values (p_vendor, p_vendor, 'business_submitted');
end $$;
revoke execute on function submit_business_identity(uuid, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function submit_business_identity(uuid, text, text, text, text, text, text, text, text)
  to service_role;

-- Admin side -------------------------------------------------------------------------------------

-- The review queue: every vendor who has started, plus anyone verified or revoked.
create function admin_verification_queue(p_admin uuid)
returns table (
  vendor_id uuid, business_name text, owner_email text, slug text, created_at timestamptz,
  call_status text, call_booked_at timestamptz, call_done_at timestamptz, call_notes text, call_spoke_with text,
  has_client_review boolean,
  identity_kind text, identity_status text, identity_note text, legal_name text,
  address_line1 text, address_city text, address_state text, address_zip text,
  ein_last4 text, ein_doc_path text, submitted_at timestamptz,
  verified_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  return query
    select v.id, v.business_name, p.email, v.slug, v.created_at,
           r.call_status, r.call_booked_at, r.call_done_at, r.call_notes, r.call_spoke_with,
           vendor_has_client_review(v.id),
           r.identity_kind, r.identity_status, r.identity_note, r.legal_name,
           r.address_line1, r.address_city, r.address_state, r.address_zip,
           r.ein_last4, r.ein_doc_path, r.submitted_at,
           v.verified_at, r.updated_at
      from vendor_verifications r
      join vendors v on v.id = r.vendor_id
      join profiles p on p.id = v.id
     order by (v.verified_at is not null), r.updated_at desc;
end $$;
revoke execute on function admin_verification_queue(uuid) from public, anon, authenticated;
grant execute on function admin_verification_queue(uuid) to service_role;

create function admin_mark_call_done(p_vendor uuid, p_admin uuid, p_spoke_with text, p_notes text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  if coalesce(trim(p_spoke_with), '') = '' then
    raise exception 'Who did you speak with?';
  end if;
  insert into vendor_verifications (vendor_id) values (p_vendor) on conflict (vendor_id) do nothing;
  update vendor_verifications
     set call_status = 'done', call_done_at = now(), call_done_by = p_admin,
         call_spoke_with = trim(p_spoke_with), call_notes = nullif(trim(coalesce(p_notes, '')), ''), updated_at = now()
   where vendor_id = p_vendor;
  insert into vendor_verification_events (vendor_id, actor, kind, note)
  values (p_vendor, p_admin, 'call_done', 'Spoke with ' || trim(p_spoke_with));
  return refresh_vendor_verification(p_vendor);
end $$;
revoke execute on function admin_mark_call_done(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function admin_mark_call_done(uuid, uuid, text, text) to service_role;

-- Approve or reject the business details. A rejection needs a note (the vendor sees it).
create function admin_review_identity(p_vendor uuid, p_admin uuid, p_approve boolean, p_note text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  if not p_approve and coalesce(trim(p_note), '') = '' then
    raise exception 'Tell the vendor what to fix.';
  end if;
  update vendor_verifications
     set identity_status = case when p_approve then 'approved' else 'needs_attention' end,
         identity_reviewed_by = p_admin, identity_reviewed_at = now(),
         identity_note = case when p_approve then null else trim(p_note) end,
         updated_at = now()
   where vendor_id = p_vendor and identity_status in ('in_review', 'needs_attention', 'approved');
  if not found then
    raise exception 'Nothing to review for this vendor.';
  end if;
  insert into vendor_verification_events (vendor_id, actor, kind, note)
  values (p_vendor, p_admin, case when p_approve then 'identity_approved' else 'identity_rejected' end, p_note);
  return refresh_vendor_verification(p_vendor);
end $$;
revoke execute on function admin_review_identity(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function admin_review_identity(uuid, uuid, boolean, text) to service_role;

-- Take verification away (fraud, closed business). The vendor redoes the identity step.
create function admin_revoke_verification(p_vendor uuid, p_admin uuid, p_reason text)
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
end $$;
revoke execute on function admin_revoke_verification(uuid, uuid, text) from public, anon, authenticated;
grant execute on function admin_revoke_verification(uuid, uuid, text) to service_role;

create function admin_set_setting(p_admin uuid, p_key text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin(p_admin);
  if p_key not in ('verification_booking_url') then
    raise exception 'unknown setting';
  end if;
  insert into app_settings (key, value, updated_at, updated_by) values (p_key, p_value, now(), p_admin)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = p_admin;
end $$;
revoke execute on function admin_set_setting(uuid, text, text) from public, anon, authenticated;
grant execute on function admin_set_setting(uuid, text, text) to service_role;

-- The Knotly team's Google appointment booking page for owner calls (admins can change it).
insert into app_settings (key, value) values ('verification_booking_url', 'https://calendar.app.google/DUchWJbZKVqgBXY88')
on conflict (key) do nothing;
