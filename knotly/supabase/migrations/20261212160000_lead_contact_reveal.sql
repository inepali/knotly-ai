-- Lead contact reveal (docs/specs/lead-contact-reveal-spec.md).
-- Opening an estimate already shows the couple the vendor's contact card (thread_vendor_contact).
-- This is the other half: the vendor gets the couple's name, phone and email at the same moment,
-- so they can follow up off-platform too. Every lead the vendor has received now stays on their
-- Leads page with one of two stages:
--   new       wedding only: couple names, location, date, venue (what vendors can already read)
--   prospect  the couple opened the vendor's estimate (or a direct request connected): + contact
-- Additive: two new read-only functions, no table changes.

-- 1. The couple's contact card, for the vendor on this thread, once the pair is connected. -------------
create or replace function thread_couple_contact(t uuid)
returns table (couple_id uuid, full_name text, phone text, email text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.phone, p.email
    from threads th
    join couple_projects cp on cp.id = th.project_id
    join profiles p on p.id = cp.couple_id
   where th.id = t
     and th.vendor_id = auth.uid()
     and th.status not in ('locked', 'queued')
     and (thread_estimate_opened(th.id) or thread_request_connected(th.id));
$$;
revoke execute on function thread_couple_contact(uuid) from public, anon;
grant execute on function thread_couple_contact(uuid) to authenticated, service_role;

-- 2. Every lead for the signed-in vendor, newest first. Contact columns stay null until 'prospect'. -----
-- Leaves out threads the vendor can't act on yet ('queued' waits for a spot, 'locked' waits for
-- verification), ones they passed on, and any with nothing sent yet (same rule as vendor_was_contacted).
create or replace function vendor_lead_board()
returns table (
  thread_id     uuid,
  origin        text,
  thread_status text,
  category      text,
  received_at   timestamptz,
  couple_names  text,
  wedding_date  date,
  location      text,
  venue         text,
  stage         text,
  revealed_at   timestamptz,
  contact_name  text,
  phone         text,
  email         text
)
language sql stable security definer set search_path = public as $$
  select th.id,
         th.origin,
         th.status,
         th.category,
         th.created_at,
         cp.partner_names,
         cp.wedding_date,
         coalesce(nullif(trim(cp.area_label), ''), m.label, m.name),
         nullif(trim(cp.venue), ''),
         case when x.connected then 'prospect' else 'new' end,
         case when x.connected then x.revealed_at end,
         case when x.connected then p.full_name end,
         case when x.connected then p.phone end,
         case when x.connected then p.email end
    from threads th
    join couple_projects cp on cp.id = th.project_id
    left join metros m on m.slug = cp.metro_slug
    left join profiles p on p.id = cp.couple_id
    cross join lateral (
      select (thread_estimate_opened(th.id) or thread_request_connected(th.id)) as connected,
             least((select min(q.first_viewed_at) from quotes q where q.thread_id = th.id),
                   (select min(r.connected_at) from direct_requests r
                     where r.thread_id = th.id and r.status = 'accepted')) as revealed_at
    ) x
   where th.vendor_id = auth.uid()
     and th.status not in ('queued', 'locked', 'passed')
     and exists (select 1 from messages mm where mm.thread_id = th.id and mm.status = 'sent')
   order by th.created_at desc
   limit 500;
$$;
revoke execute on function vendor_lead_board() from public, anon;
grant execute on function vendor_lead_board() to authenticated, service_role;
