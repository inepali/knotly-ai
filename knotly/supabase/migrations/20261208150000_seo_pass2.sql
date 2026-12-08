-- seo-listing-pages-spec.md, "SEO pass 2" (Dec 2026). Additive.
--   1. vendors.is_test: test vendors stay out of listings, counts, price stats and the sitemap.
--   2. vendor_slug_redirects: old vendor-page addresses 301 to the vendor's current page.
--   3. list_public_vendors(): skips test vendors unless p_include_test, and returns what the
--      "can this page be indexed" check needs (bio, package and photo counts).
--   4. waitlist.vendor_id: which vendor page a couple joined the waitlist from.
--   5. Data: mark today's test vendors (by slug), redirect the duplicate Big Day Story page, and
--      remove a vendor-added review on Big Day Story that names another business.

-- 1. Test vendors ------------------------------------------------------------------------------------
alter table vendors add column if not exists is_test boolean not null default false;
comment on column vendors.is_test is
  'Test vendor: kept out of listings, counts, price stats and the sitemap; its page is noindex. Admin-set.';

-- 2. Old addresses ---------------------------------------------------------------------------------
create table if not exists vendor_slug_redirects (
  old_path text primary key check (old_path ~ '^/wedding-vendors/[a-z0-9-]+/[a-z0-9-]+/[a-z0-9-]+$'),
  vendor_id uuid not null references vendors on delete cascade,
  created_at timestamptz not null default now()
);
-- Server only (the public vendor route reads it with the service role).
alter table vendor_slug_redirects enable row level security;

-- 3. Listings -------------------------------------------------------------------------------------
-- Same as 20261206150000_social_links_knotly_score.sql, plus p_include_test and four columns
-- (is_test, bio_length, package_count, photo_count). Signature changes, so drop and recreate.
drop function if exists list_public_vendors(text, boolean);
drop function if exists list_public_vendors(text, boolean, boolean);
create function list_public_vendors(
  p_metro text default null,
  p_require_plan boolean default false,
  p_include_test boolean default false
)
returns table (
  listing_metro text, vendor_id uuid, slug text, business_name text, category text, bio text,
  home_metro text, service_radius_miles int, min_price int, updated_at timestamptz,
  cover_thumb_path text, rating_avg numeric, rating_count int, verification_kind text,
  knotly_score int, is_test boolean, bio_length int, package_count int, photo_count int
)
language sql stable set search_path = public as $$
  select m.slug, v.id, v.slug, v.business_name, v.category, v.bio, v.metro_slug, v.service_radius_miles,
         (select min(vp.price)::int from vendor_packages vp where vp.vendor_id = v.id),
         v.updated_at,
         (select pi.thumb_path from vendor_portfolio_images pi where pi.vendor_id = v.id
           order by pi.is_cover desc, pi.sort_order, pi.created_at limit 1),
         r.avg, coalesce(r.n, 0),
         case when v.verified_at is not null then v.verification_kind end,
         (select s.score from vendor_scores s where s.vendor_id = v.id and s.review_count >= 3),
         v.is_test,
         char_length(btrim(coalesce(v.bio, '')))::int,
         (select count(*)::int from vendor_packages vp where vp.vendor_id = v.id and vp.price > 0),
         (select count(*)::int from vendor_portfolio_images pi where pi.vendor_id = v.id)
  from metros m
  join vendors v
    on v.published
   and v.launch_area_ok
   and (p_include_test or not v.is_test)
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
revoke execute on function list_public_vendors(text, boolean, boolean) from public, anon, authenticated;
grant execute on function list_public_vendors(text, boolean, boolean) to service_role;

-- 4. Waitlist: the vendor page a couple came from ----------------------------------------------------
alter table waitlist add column if not exists vendor_id uuid references vendors on delete set null;

-- 5. Data (Dec 2026) ------------------------------------------------------------------------------
-- Every vendor live on Dec 8, 2026 except Big Day Story is a test vendor. Listed by slug, not
-- "everyone but Big Day Story", so a real vendor who joins before this runs isn't caught.
-- Slugs that don't exist in a project (dev vs prod) are simply skipped.
update vendors set is_test = true
 where slug in (
   'golden-hour-co', 'ink-ivory-studio', 'queen-city-beats', 'wild-bloom-florals', 'x-99686e',
   'wild-bloom-florals-c3c4d8', 'magnolia-table-catering-2e1a72', 'greenville-glam-studio-c42a9d',
   'ink-ivory-films-ae69ef', 'queen-city-beats-f946de', 'necesmedia-a759b2',
   'big-day-story' -- the duplicate "Big Day Story Carolinas" record
 );

-- The duplicate Big Day Story page goes to the real one.
insert into vendor_slug_redirects (old_path, vendor_id)
select '/wedding-vendors/charlotte-nc/photographer/big-day-story', v.id
  from vendors v
 where v.id = '374b5136-0c8f-4a82-b4cd-747bfcf6fc50'
on conflict (old_path) do nothing;

-- A seed review ("Golden Hour Photography made our day so easy…") that ended up on Big Day Story.
-- Vendor-added (not verified, not from a client), so no client review is touched.
delete from testimonials
 where vendor_id = '374b5136-0c8f-4a82-b4cd-747bfcf6fc50'
   and body like 'Golden Hour Photography made our day so easy%'
   and not verified
   and coalesce(source, '') not in ('knotly_client', 'email_request');
