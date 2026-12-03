-- Listing cards show each vendor's rating: the average star rating and count of reviews written by
-- clients. Reviews a vendor pasted in themselves (source 'vendor', unverified) don't count, so a
-- vendor can't rate themselves up. Same function as 20261126130000 plus rating_avg/rating_count
-- (the return type changes, so drop and recreate).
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
  rating_count int
)
language sql stable set search_path = public as $$
  select m.slug, v.id, v.slug, v.business_name, v.category, v.bio, v.metro_slug, v.service_radius_miles,
         (select min(vp.price)::int from vendor_packages vp where vp.vendor_id = v.id),
         v.updated_at,
         (select pi.thumb_path from vendor_portfolio_images pi where pi.vendor_id = v.id
           order by pi.is_cover desc, pi.sort_order, pi.created_at limit 1),
         r.avg, coalesce(r.n, 0)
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
