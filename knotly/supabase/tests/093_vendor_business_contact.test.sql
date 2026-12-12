-- Vendor business phone/email (20261212180000_vendor_business_contact.sql): vendor-only table,
-- shown to the couple through thread_vendor_contact only after they open an estimate.

create function tap_tests.test_vbc() returns setof text language plpgsql as $$
begin
  insert into vendor_business_contacts (vendor_id, phone, email)
  values (tap_tests.id('c1'), '+17045550111', 'hello@vendor-one.test');

  perform tap_tests.login(tap_tests.id('c1'));
  return next is(tap_tests.n('select * from vendor_business_contacts'), 1, 'the vendor reads their own');
  return next is(tap_tests.sqlstate_of('update vendor_business_contacts set phone = ''+17045550112'' where vendor_id = auth.uid()'), null,
                 'and edits it');
  return next isnt(tap_tests.sqlstate_of('update vendor_business_contacts set phone = ''12345'' where vendor_id = auth.uid()'), null,
                   'a phone that isn''t E.164 is refused');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('c2'));
  return next is(tap_tests.n('select * from vendor_business_contacts'), 0, 'another vendor can''t read it');
  perform tap_tests.logout();

  perform tap_tests.login_anon();
  return next isnt(tap_tests.sqlstate_of('select * from vendor_business_contacts'), null, 'anon can''t read it');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('a1'));
  return next is(tap_tests.n('select * from vendor_business_contacts'), 0, 'a couple can''t read it directly');
  return next is((select count(*)::int from thread_vendor_contact(tap_tests.id('71'))), 0,
                 'or through the contact card before opening the estimate');
  perform tap_tests.logout();

  update quotes set first_viewed_at = now() where id = tap_tests.id('81');
  perform tap_tests.login(tap_tests.id('a1'));
  return next is((select phone from thread_vendor_contact(tap_tests.id('71'))), '+17045550112',
                 'after opening, the card shows the business phone');
  return next is((select email from thread_vendor_contact(tap_tests.id('71'))), 'hello@vendor-one.test',
                 'and business email');
  perform tap_tests.logout();

  delete from vendor_business_contacts where vendor_id = tap_tests.id('c1');
  perform tap_tests.login(tap_tests.id('a1'));
  return next is((select email from thread_vendor_contact(tap_tests.id('71'))), 'vendor-1@test.invalid',
                 'with no business email, the sign-in email is used');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_vbc');
