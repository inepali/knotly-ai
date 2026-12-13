-- Vendor coverage areas (20261213150000_vendor_coverage_areas.sql): paid cities and metros count
-- as in-area, paid areas have no extra reach, only live areas count, prices are independent and
-- the Founder discount applies, and vendors can only read their own areas.

create function tap_tests.test_coverage_areas() returns setof text language plpgsql as $$
declare
  clt geography := st_setsrid(st_makepoint(-80.8431, 35.2271), 4326)::geography;   -- Charlotte center
  cola geography := st_setsrid(st_makepoint(-81.0348, 34.0007), 4326)::geography;  -- Columbia, SC center
  near_cola geography := st_setsrid(st_makepoint(-81.10, 34.05), 4326)::geography; -- ~5 mi from Columbia
  ash geography := st_setsrid(st_makepoint(-82.5515, 35.5951), 4326)::geography;   -- Asheville center (~99 mi from Charlotte)
  ash_25 geography := st_setsrid(st_makepoint(-82.5515, 35.957), 4326)::geography; -- ~25 mi north of Asheville, ~108 from Charlotte
  ash_35 geography := st_setsrid(st_makepoint(-82.5515, 36.10), 4326)::geography;  -- ~35 mi north of Asheville, ~113 from Charlotte
  z record;
begin
  insert into metros (slug, name, state, lat, lng, label, radius_miles)
  values ('tap-columbia-sc', 'Columbia', 'SC', 34.0007, -81.0348, 'Columbia, SC', 40);

  -- V1: Charlotte home, 60 + 40.
  update vendors set location = clt, home_city_label = 'Charlotte, NC', service_radius_miles = 60, extra_reach_miles = 40
   where id = tap_tests.id('c1');

  -- Home base only.
  select * into z from vendor_point_zone(tap_tests.id('c1'), near_cola, null);
  return next is(z.in_area, false, 'Columbia from a Charlotte home base is extra reach (flagged)');
  return next is(z.zone_id, null, 'and it is the home base zone');
  return next is(z.zone_label, null, 'with no zone label');
  return next is((select count(*)::int from vendor_point_zone(tap_tests.id('c1'), ash_35, null)), 0,
                 'north of Asheville (~113 mi) is past total reach: not covered');

  -- A granted (free) Columbia metro area.
  insert into vendor_coverage_areas (id, vendor_id, kind, metro_slug, label, status, list_price_cents, price_cents, granted_by, grant_note)
  values (tap_tests.id('e5'), tap_tests.id('c1'), 'metro', 'tap-columbia-sc', 'Columbia, SC metro', 'active', 900, 0,
          tap_tests.id('c2'), 'tap test');
  select * into z from vendor_point_zone(tap_tests.id('c1'), near_cola, null);
  return next is(z.in_area, true, 'with the Columbia metro area, Columbia is in area');
  return next is(z.zone_id, tap_tests.id('e5'), 'matched through the metro area');
  return next ok(z.distance_miles < 10, 'distance measured from the metro center');
  select * into z from vendor_point_zone(tap_tests.id('c1'), ash, 'tap-columbia-sc');
  return next is(z.zone_id, tap_tests.id('e5'), 'a project in the metro matches it even if the point is far');

  -- A city area, 30 mi around Asheville: no extra reach on paid areas.
  insert into vendor_coverage_areas (id, vendor_id, kind, place_id, label, center, radius_miles, status, list_price_cents, price_cents, granted_by, grant_note)
  values (tap_tests.id('e6'), tap_tests.id('c1'), 'city', 'tap_place_asheville', 'Asheville, NC', ash, 30, 'active', 900, 0,
          tap_tests.id('c2'), 'tap test');
  return next is((select in_area from vendor_point_zone(tap_tests.id('c1'), ash_25, null)), true, '25 mi from the city center is in area');
  return next is((select count(*)::int from vendor_point_zone(tap_tests.id('c1'), ash_35, null)), 0,
                 '35 mi from a 30 mi city area is not covered (no extra reach)');

  -- Only live areas count.
  update vendor_coverage_areas set status = 'ending', ends_at = now() - interval '1 minute' where id = tap_tests.id('e6');
  return next is((select count(*)::int from vendor_point_zone(tap_tests.id('c1'), ash_25, null)), 0, 'an area past ends_at stops counting');
  update vendor_coverage_areas set status = 'ending', ends_at = now() + interval '5 days' where id = tap_tests.id('e6');
  return next is((select in_area from vendor_point_zone(tap_tests.id('c1'), ash_25, null)), true, 'an ending area counts until ends_at');
  update vendor_coverage_areas set status = 'pending' where id = tap_tests.id('e6');
  return next is((select count(*)::int from vendor_point_zone(tap_tests.id('c1'), ash_25, null)), 0, 'a pending (unpaid) area never counts');

  -- A billed area counts only while the subscription is good.
  update vendor_coverage_areas set status = 'active', granted_by = null, grant_note = null where id = tap_tests.id('e6');
  return next is((select count(*)::int from vendor_point_zone(tap_tests.id('c1'), ash_25, null)), 0, 'a billed area with no subscription does not count');
  insert into vendor_subscriptions (vendor_id, product, stripe_subscription_id, stripe_customer_id, status, current_period_end)
  values (tap_tests.id('c1'), 'coverage_areas', 'sub_tap_cov', 'cus_tap', 'active', now() + interval '20 days');
  return next is((select in_area from vendor_point_zone(tap_tests.id('c1'), ash_25, null)), true, 'with an active subscription it counts');
  update vendor_subscriptions set status = 'past_due', current_period_end = now() - interval '2 days' where stripe_subscription_id = 'sub_tap_cov';
  return next is((select count(*)::int from vendor_point_zone(tap_tests.id('c1'), ash_25, null)), 0, 'unpaid past the grace day: paused');

  -- Nearest in-area zone wins.
  select * into z from vendor_point_zone(tap_tests.id('c1'), clt, null);
  return next is(z.zone_id, null, 'at home, the home base wins');

  -- Prices: independent, per-metro override, Founder discount.
  update pricing_config set coverage_metro_cents = 900, coverage_city_cents = 700, coverage_founder_discount_pct = 50 where metro_slug is null;
  insert into pricing_config (metro_slug, coverage_metro_cents, coverage_city_cents) values ('tap-columbia-sc', 1500, 1100);
  return next is((select price_cents from coverage_price(tap_tests.id('c2'), 'metro', 'tap-columbia-sc')), 1500, 'metro override price');
  return next is((select price_cents from coverage_price(tap_tests.id('c2'), 'city', 'tap-columbia-sc')), 1100, 'city price in that metro');
  return next is((select price_cents from coverage_price(tap_tests.id('c2'), 'city', null)), 700, 'city price elsewhere = default');
  update vendors set founder_at = now() where id = tap_tests.id('c2');
  return next is((select price_cents from coverage_price(tap_tests.id('c2'), 'metro', 'tap-columbia-sc')), 750, 'Founder Members pay 50%');
  return next is((select coverage_metro_for_point(near_cola)), 'tap-columbia-sc', 'a city near Columbia is priced as Columbia');

  -- One live row per metro.
  return next isnt(tap_tests.sqlstate_of(format(
    'insert into vendor_coverage_areas (vendor_id, kind, metro_slug, label, status, list_price_cents, price_cents) values (%L, ''metro'', ''tap-columbia-sc'', ''x'', ''pending'', 900, 900)',
    tap_tests.id('c1'))), null, 'the same metro can''t be added twice');

  -- RLS: own rows only, no client writes.
  perform tap_tests.login(tap_tests.id('c1'));
  return next is(tap_tests.n('select * from vendor_coverage_areas'), 2, 'the vendor reads their own areas');
  return next isnt(tap_tests.sqlstate_of('update vendor_coverage_areas set price_cents = 0'), null, 'and can''t change them');
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('c2'));
  return next is(tap_tests.n('select * from vendor_coverage_areas'), 0, 'another vendor can''t read them');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_coverage_areas');
