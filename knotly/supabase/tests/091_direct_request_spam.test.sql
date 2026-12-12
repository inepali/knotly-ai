-- Spam reports and credits for direct requests (20261212140000_direct_request_spam.sql).
-- Fixtures: couple A (a1, project b1), V1 (c1, payg photographer with a $10 top-up).

create function tap_tests.drs_connected() returns uuid language plpgsql as $$
declare v uuid;
begin
  perform tap_tests.login(tap_tests.id('a1'));
  v := create_direct_request(tap_tests.id('c1'), '2027-10-16', 'The Mint', null, 150, null, 8, 4000, null);
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('c1'));
  perform accept_direct_request(v);
  perform tap_tests.logout();
  return v;
end $$;

create function tap_tests.drs_admin() returns void language plpgsql as $$
begin
  insert into auth.users (id, email, raw_user_meta_data) values (tap_tests.id('e9'), 'admin@test.invalid', '{"role":"couple"}');
  update profiles set role = 'admin' where id = tap_tests.id('e9');
end $$;

create function tap_tests.test_drs_report_and_credit() returns setof text language plpgsql as $$
declare rq uuid; rid uuid; st text;
begin
  perform tap_tests.drs_admin();
  rq := tap_tests.drs_connected();
  return next is(wallet_balance(tap_tests.id('c1')), 801, 'request fee charged');

  perform tap_tests.login(tap_tests.id('c1'));
  rid := report_spam_request(rq, 'fake_couple', 'never replied');
  st := tap_tests.sqlstate_of(format('select report_spam_request(%L, ''fake_couple'')', rq));
  return next is(st, 'P0001', 'only one report per request');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('c2'));
  st := tap_tests.sqlstate_of(format('select report_spam_request(%L, ''fake_couple'')', rq));
  return next is(st, '42501', 'another vendor cannot report it');
  perform tap_tests.logout();

  return next is(resolve_spam_report(rid, true, tap_tests.id('e9')), 199, 'approval credits the request fee');
  return next is(wallet_balance(tap_tests.id('c1')), 1000, 'balance restored');
  return next is(credit_request_charge(rq, tap_tests.id('e9'), 'again'), 0, 'credited only once');
end $$;

create function tap_tests.test_drs_window_and_ban() returns setof text language plpgsql as $$
declare rq uuid; st text;
begin
  perform tap_tests.drs_admin();
  rq := tap_tests.drs_connected();
  update vendor_usage set created_at = now() - interval '15 days' where kind = 'direct_request';
  perform tap_tests.login(tap_tests.id('c1'));
  st := tap_tests.sqlstate_of(format('select report_spam_request(%L, ''fake_couple'')', rq));
  return next is(st, 'P0001', 'not after 14 days');
  perform tap_tests.logout();

  perform credit_spam_couple(tap_tests.id('a1'), tap_tests.id('e9'));
  return next is(wallet_balance(tap_tests.id('c1')), 1000, 'banning the couple credits their direct requests');

  perform tap_tests.login(tap_tests.id('c1'));
  return next is((select count(*)::int from wallet_activity('leads') a where a.kind = 'direct_request'), 1, 'the charge shows under Leads');
  return next is((select a.couple_first_name from wallet_activity('leads') a where a.kind = 'direct_request'), 'Priya', '... with the couple''s first name');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_drs_');
