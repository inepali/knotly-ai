-- Fix: admin_verification_queue read vendors.created_at, which doesn't exist, so /admin/verifications
-- failed as soon as any vendor started verification. The vendor id is the profile id; use its created_at.
create or replace function admin_verification_queue(p_admin uuid)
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
    select v.id, v.business_name, p.email, v.slug, p.created_at,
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
