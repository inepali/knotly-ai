-- Vendor business phone and email (Business page). They are what a couple sees on the vendor's
-- contact card once they open an estimate (thread_vendor_contact), so they live in their own
-- vendor-only table: vendors is readable by anyone for published listings, and vendors.phone was
-- readable through the API too, which would let contact details be scraped without opening an
-- estimate. vendors.phone stays (no data in it) but is no longer written by the app.
-- Additive: one table, one function body change (same signature).

create table if not exists vendor_business_contacts (
  vendor_id  uuid primary key references vendors(id) on delete cascade,
  phone      text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),            -- E.164
  email      text check (email is null or (char_length(email) <= 254 and email like '%_@_%.__%')),
  updated_at timestamptz not null default now()
);
alter table vendor_business_contacts enable row level security;

-- Only the vendor sees and edits their own. Couples get it through thread_vendor_contact after a paid open.
drop policy if exists "vendor manages own business contact" on vendor_business_contacts;
create policy "vendor manages own business contact" on vendor_business_contacts for all to authenticated
  using (vendor_id = auth.uid())
  with check (vendor_id = auth.uid());
revoke all on vendor_business_contacts from anon, public;
grant select, insert, update, delete on vendor_business_contacts to authenticated;

-- The couple's contact card: business phone/email first, then the old column / login email.
create or replace function thread_vendor_contact(t uuid)
returns table (vendor_id uuid, business_name text, phone text, email text, website text, instagram text)
language sql stable security definer set search_path = public as $$
  select v.id, v.business_name,
         coalesce(c.phone, v.phone),
         coalesce(c.email, p.email),
         v.website, v.instagram
    from threads th
    join vendors v on v.id = th.vendor_id
    join profiles p on p.id = v.id
    left join vendor_business_contacts c on c.vendor_id = v.id
   where th.id = t
     and (th.vendor_id = auth.uid()
          or (owns_thread(th.id) and (thread_estimate_opened(th.id) or thread_request_connected(th.id))));
$$;
revoke execute on function thread_vendor_contact(uuid) from public, anon;
grant execute on function thread_vendor_contact(uuid) to authenticated;
