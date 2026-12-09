-- Vendor category lock (20261209120000_vendor_category_lock.sql): the lock, change requests,
-- admin release/decline, and read-only old-category leads after a change.
-- Fixtures: V1 (c1) is a photographer with thread 71 (has an estimate) for couple A.

create function tap_tests.category_fixtures() returns void language plpgsql as $$
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (tap_tests.id('e8'), 'cat-admin@test.invalid', '{"role":"couple"}');
  update profiles set role = 'admin', admin_level = 'admin' where id = tap_tests.id('e8');
  -- An unanswered post from couple B to V1 (no estimate yet).
  insert into threads (id, project_id, vendor_id, origin, status) values
    (tap_tests.id('73'), tap_tests.id('b2'), tap_tests.id('c1'), 'post', 'open');
end $$;

create function tap_tests.test_category_lock() returns setof text language plpgsql as $$
begin
  return next isnt((select category_locked_at from vendors where id = tap_tests.id('c1')), null, 'saving a category locks it');

  perform tap_tests.login(tap_tests.id('c1'));
  return next is(tap_tests.sqlstate_of(format('update vendors set category = %L where id = %L', 'dj', tap_tests.id('c1'))),
                 'KN409', 'a locked category can''t change');
  return next is(tap_tests.sqlstate_of(format('update vendors set category = %L, bio = %L where id = %L', 'photographer', 'Hi', tap_tests.id('c1'))),
                 null, 'saving the same category is fine');
  return next is(tap_tests.sqlstate_of(format('update vendors set category_locked_at = null where id = %L', tap_tests.id('c1'))),
                 '42501', 'vendors can''t unlock it themselves');
  perform tap_tests.logout();
end $$;

create function tap_tests.test_category_requests() returns setof text language plpgsql as $$
declare r uuid;
begin
  perform tap_tests.category_fixtures();
  perform tap_tests.login(tap_tests.id('c1'));
  r := vendor_request_category_change('videographer', '  I shoot video  ');
  return next isnt(r, null, 'vendor can request a change');
  return next is((select vendor_note from vendor_category_change_requests where id = r), 'I shoot video', 'note trimmed');
  return next is(tap_tests.sqlstate_of('select vendor_request_category_change(''dj'', null)'), 'KN409', 'one pending request at a time');
  perform vendor_cancel_category_change(r);
  return next is((select status from vendor_category_change_requests where id = r), 'cancelled', 'vendor can cancel');
  return next isnt(tap_tests.sqlstate_of('select vendor_request_category_change(''photographer'', null)'), null, 'must be a different category');
  r := vendor_request_category_change('videographer', null);
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('c2'));
  return next is((select count(*)::int from vendor_category_change_requests), 0, 'other vendors can''t see the request');
  return next isnt(tap_tests.sqlstate_of(format('select vendor_cancel_category_change(%L)', r)), null, '... or cancel it');
  perform tap_tests.logout();

  return next is((select total from admin_queue_counts(tap_tests.id('e8'), true) where item = 'category_requests'), 1, 'shows in Needs you');
  return next isnt(tap_tests.sqlstate_of(format('select admin_decide_category_request(%L, %L, false, null)', tap_tests.id('e8'), r)),
                   null, 'declining needs a note');
  return next isnt(tap_tests.sqlstate_of(format('select admin_decide_category_request(%L, %L, true, null)', tap_tests.id('c2'), r)),
                   null, 'only admins decide');
  return next is(admin_decide_category_request(tap_tests.id('e8'), r, true, 'ok'), tap_tests.id('c1'), 'admin releases');
  return next is((select category_locked_at from vendors where id = tap_tests.id('c1')), null, '... the category is unlocked');
  return next is(tap_tests.sqlstate_of(format('select admin_decide_category_request(%L, %L, false, ''x'')', tap_tests.id('e8'), r)),
                 'KN409', 'a request is decided once');
  return next is((select count(*)::int from admin_audit_log where action = 'category_release' and target_id = tap_tests.id('c1')::text), 1, 'logged');
end $$;

create function tap_tests.test_category_switch() returns setof text language plpgsql as $$
begin
  perform tap_tests.category_fixtures();
  return next is((select category from threads where id = tap_tests.id('73')), 'photographer', 'posts remember their category');
  perform admin_release_vendor_category(tap_tests.id('e8'), tap_tests.id('c1'), 'after a call');
  return next ok(vendor_can_connect(tap_tests.id('c1')), 'fixture: V1 can connect');

  perform tap_tests.login(tap_tests.id('c1'));
  update vendors set category = 'videographer' where id = tap_tests.id('c1');
  perform tap_tests.logout();
  return next isnt((select category_locked_at from vendors where id = tap_tests.id('c1')), null, 'choosing again locks it again');
  return next is((select status from threads where id = tap_tests.id('73')), 'category_changed', 'the unanswered old-category lead goes read-only');
  return next is((select category from threads where id = tap_tests.id('73')), 'photographer', '... and keeps its category');
  return next isnt((select status from threads where id = tap_tests.id('71')), 'category_changed', 'a lead with an estimate stays as it is');

  return next is(tap_tests.sqlstate_of(format(
    'insert into messages (thread_id, sender, body) values (%L, ''vendor'', ''hi'')', tap_tests.id('73'))), 'KN403', 'no vendor reply on it');
  return next is(tap_tests.sqlstate_of(format(
    'insert into messages (thread_id, sender, body) values (%L, ''couple'', ''hi'')', tap_tests.id('73'))), null, 'couple messages still save');

  perform tap_tests.login(tap_tests.id('c1'));
  perform vendor_pass_category_changed_lead(tap_tests.id('73'));
  return next is((select status from threads where id = tap_tests.id('73')), 'passed', 'vendor can pass on it');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_');
