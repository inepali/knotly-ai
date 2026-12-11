-- Tradition packs on couples' websites (20261211100000_site_traditions.sql): event fields, the
-- every-guest / invited-only switch, and one event per pack item per wedding.

create function tap_tests.test_site_traditions() returns setof text language plpgsql as $$
begin
  return next is((select visibility from wedding_events where project_id = tap_tests.id('b1') and name = 'Ceremony'),
                 'everyone', 'existing events stay on the public schedule');
  return next is((select traditions from wedding_sites where slug = 'tap-priya-and-sam'), '{}'::text[], 'sites start with no traditions');

  insert into wedding_events (project_id, name, description, dress_code, visibility, tradition_key, tradition_item)
  values (tap_tests.id('b1'), 'Mehndi', 'Henna night.', 'Bright colors', 'invited', 'hindu', 'mehndi');
  return next is((select visibility || '/' || dress_code from wedding_events where tradition_item = 'mehndi' and project_id = tap_tests.id('b1')),
                 'invited/Bright colors', 'an event can be for invited guests only, with a dress code');

  return next is(tap_tests.sqlstate_of(format(
    'insert into wedding_events (project_id, name, tradition_key, tradition_item) values (%L, %L, %L, %L)',
    tap_tests.id('b1'), 'Mehndi again', 'hindu', 'mehndi')), '23505', 'a pack item is added to a wedding only once');

  return next is(tap_tests.sqlstate_of(format(
    'insert into wedding_events (project_id, name, visibility) values (%L, %L, %L)', tap_tests.id('b1'), 'Odd', 'secret')),
    '23514', 'visibility is everyone or invited');

  insert into wedding_events (project_id, name) values (tap_tests.id('b1'), 'Second own event');
  insert into wedding_events (project_id, name) values (tap_tests.id('b1'), 'Third own event');
  return next ok(true, 'events the couple adds themselves never clash');

  update wedding_sites set traditions = '{hindu}' where slug = 'tap-priya-and-sam';
  return next is((select traditions from wedding_sites where slug = 'tap-priya-and-sam'), '{hindu}'::text[], 'a site records the traditions it added');
end $$;
