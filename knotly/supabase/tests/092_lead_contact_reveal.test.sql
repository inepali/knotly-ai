-- Couple contact reveal + lead board (20261212160000_lead_contact_reveal.sql).
-- Fixtures: couple A ...a1 (project ...b1) <-> vendor V1 ...c1 on thread ...71 with estimate ...81.

create function tap_tests.test_lcr_stages() returns setof text language plpgsql as $$
begin
  update profiles set full_name = 'Priya Shah', phone = '+17045550100' where id = tap_tests.id('a1');
  update couple_projects set venue = 'The Foundry' where id = tap_tests.id('b1');
  insert into messages (thread_id, sender, status, body, payload)
  values (tap_tests.id('71'), 'system', 'sent', 'Posted wedding', '{"type":"project_post"}');

  -- Before the couple opens the estimate: New, wedding only.
  perform tap_tests.login(tap_tests.id('c1'));
  return next is((select stage from vendor_lead_board() where thread_id = tap_tests.id('71')), 'new',
                 'a lead starts as New');
  return next is((select couple_names from vendor_lead_board() where thread_id = tap_tests.id('71')), 'Priya & Sam',
                 'New shows the couple names');
  return next is((select venue from vendor_lead_board() where thread_id = tap_tests.id('71')), 'The Foundry',
                 'and the venue');
  return next ok((select phone is null and email is null and contact_name is null
                    from vendor_lead_board() where thread_id = tap_tests.id('71')),
                 'but no phone, email or name');
  return next is((select count(*)::int from thread_couple_contact(tap_tests.id('71'))), 0,
                 'the contact card is empty before the estimate is opened');
  perform tap_tests.logout();

  -- The couple opens the estimate: Prospect, with contact.
  update quotes set first_viewed_at = now() where id = tap_tests.id('81');
  perform tap_tests.login(tap_tests.id('c1'));
  return next is((select stage from vendor_lead_board() where thread_id = tap_tests.id('71')), 'prospect',
                 'opening the estimate makes it a Prospect');
  return next is((select phone from vendor_lead_board() where thread_id = tap_tests.id('71')), '+17045550100',
                 'with the couple''s phone');
  return next is((select email from vendor_lead_board() where thread_id = tap_tests.id('71')), 'couple-a@test.invalid',
                 'and email');
  return next is((select full_name from thread_couple_contact(tap_tests.id('71'))), 'Priya Shah',
                 'the conversation''s contact card has the couple''s name');
  perform tap_tests.logout();
end $$;

create function tap_tests.test_lcr_privacy() returns setof text language plpgsql as $$
begin
  insert into messages (thread_id, sender, status, body, payload)
  values (tap_tests.id('71'), 'system', 'sent', 'Posted wedding', '{"type":"project_post"}');
  update quotes set first_viewed_at = now() where id = tap_tests.id('81');

  perform tap_tests.login(tap_tests.id('c2'));
  return next is((select count(*)::int from vendor_lead_board() where thread_id = tap_tests.id('71')), 0,
                 'another vendor doesn''t see the lead');
  return next is((select count(*)::int from thread_couple_contact(tap_tests.id('71'))), 0,
                 'or its contact card');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('a1'));
  return next is((select count(*)::int from thread_couple_contact(tap_tests.id('71'))), 0,
                 'the couple side gets nothing from the vendor-only card');
  perform tap_tests.logout();

  update threads set status = 'locked' where id = tap_tests.id('71');
  perform tap_tests.login(tap_tests.id('c1'));
  return next is((select count(*)::int from vendor_lead_board() where thread_id = tap_tests.id('71')), 0,
                 'a locked lead stays off the board');
  perform tap_tests.logout();

  perform tap_tests.login_anon();
  return next isnt(tap_tests.sqlstate_of('select * from vendor_lead_board()'), null, 'anon can''t call the board');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_lcr_');
