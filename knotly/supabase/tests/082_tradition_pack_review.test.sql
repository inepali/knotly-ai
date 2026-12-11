-- Tradition pack review (20261211040000_tradition_pack_review.sql): publishing needs a review in
-- progress, a reviewer, a date and a note; it snapshots the live items; any later edit sends the
-- pack back to review while the snapshot stays live; templates need packs with live content.

create function tap_tests.pack_fixtures() returns void language plpgsql as $$
begin
  insert into auth.users (id, email, raw_user_meta_data) values (tap_tests.id('e7'), 'pack-admin@test.invalid', '{"role":"couple"}');
  update profiles set role = 'admin', admin_level = 'admin' where id = tap_tests.id('e7');
  insert into tradition_packs (key, name, status) values ('tap_hindu', 'Tap Hindu', 'draft');
  insert into tradition_pack_items (pack_key, kind, item_key, title, sort) values
    ('tap_hindu', 'event', 'haldi', 'Haldi', 10),
    ('tap_hindu', 'event', 'mehndi', 'Mehndi', 0),
    ('tap_hindu', 'faq', 'wear', 'What do I wear?', 0);
  insert into tradition_pack_items (pack_key, kind, item_key, title, archived) values ('tap_hindu', 'explainer', 'old', 'Removed', true);
end $$;

create function tap_tests.test_pack_publish() returns setof text language plpgsql as $$
begin
  perform tap_tests.pack_fixtures();
  return next is(tap_tests.sqlstate_of(format('select publish_tradition_pack(%L, %L, %L, current_date, %L)', tap_tests.id('e7'), 'tap_hindu', 'Priya', 'ok')),
                 'KN409', 'a draft must be sent for review first');
  update tradition_packs set status = 'in_review' where key = 'tap_hindu';
  return next is(tap_tests.sqlstate_of(format('select publish_tradition_pack(%L, %L, %L, current_date, %L)', tap_tests.id('e7'), 'tap_hindu', '  ', 'ok')),
                 'KN422', 'needs a reviewer');
  return next is(tap_tests.sqlstate_of(format('select publish_tradition_pack(%L, %L, %L, current_date + 1, %L)', tap_tests.id('e7'), 'tap_hindu', 'Priya', 'ok')),
                 'KN422', 'the review date can''t be in the future');
  return next is(tap_tests.sqlstate_of(format('select publish_tradition_pack(%L, %L, %L, current_date, %L)', tap_tests.id('a1'), 'tap_hindu', 'Priya', 'ok')),
                 '42501', 'only admins publish');

  perform publish_tradition_pack(tap_tests.id('e7'), 'tap_hindu', ' Priya ', current_date, 'Read every item');
  return next is((select status || '/' || reviewed_by_name from tradition_packs where key = 'tap_hindu'), 'published/Priya', 'published with the reviewer');
  return next is((select jsonb_path_query_array(published_snapshot, '$.items[*].item_key')::text from tradition_packs where key = 'tap_hindu'),
                 '["mehndi", "haldi", "wear"]', 'the snapshot has live items: events in order, then FAQs; removed ones left out');
  return next is((select count(*)::int from admin_audit_log where action = 'tradition_pack_publish' and target_id = 'tap_hindu'), 1, 'logged');

  update tradition_pack_items set title = 'Haldi ceremony' where pack_key = 'tap_hindu' and item_key = 'haldi';
  return next is((select status from tradition_packs where key = 'tap_hindu'), 'in_review', 'an item edit sends a live pack back to review');
  return next is((select published_snapshot -> 'items' -> 1 ->> 'title' from tradition_packs where key = 'tap_hindu'), 'Haldi', '... and the approved content stays live');

  perform publish_tradition_pack(tap_tests.id('e7'), 'tap_hindu', 'Priya', current_date, 'Renamed Haldi');
  update tradition_packs set name = 'Tap Hindu (North)' where key = 'tap_hindu';
  return next is((select status from tradition_packs where key = 'tap_hindu'), 'in_review', 'renaming a live pack sends it back to review too');
end $$;

create function tap_tests.test_pack_visibility_and_templates() returns setof text language plpgsql as $$
begin
  perform tap_tests.pack_fixtures();
  insert into site_templates (id, key, name, design, traditions) values
    (tap_tests.id('f8'), 'tap_gath', 'Tap Gath', '{"palettes":[]}', '{"mode":"pick_one","packs":["tap_hindu"]}');

  perform tap_tests.login_anon();
  return next is((select count(*)::int from tradition_packs where key = 'tap_hindu'), 0, 'a pack without live content is hidden');
  return next is((select count(*)::int from tradition_pack_items where pack_key = 'tap_hindu'), 0, 'working items are never public');
  perform tap_tests.logout();
  return next is(tap_tests.sqlstate_of(format('select publish_site_template(%L, %L)', tap_tests.id('e7'), tap_tests.id('f8'))),
                 'KN409', 'a template can''t offer an unreviewed pack');

  update tradition_packs set status = 'in_review' where key = 'tap_hindu';
  perform publish_tradition_pack(tap_tests.id('e7'), 'tap_hindu', 'Priya', current_date, 'ok');
  update tradition_pack_items set body = 'edit' where pack_key = 'tap_hindu' and item_key = 'haldi'; -- back in review, still live
  return next is(publish_site_template(tap_tests.id('e7'), tap_tests.id('f8')), 1, 'a reviewed pack (even with edits in review) can be offered');

  perform tap_tests.login_anon();
  return next is((select count(*)::int from tradition_packs where key = 'tap_hindu'), 1, 'a pack with live content is readable');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_');
