-- Direct requests (20261212120000_direct_requests.sql): create, cap, accept + charge, custom package
-- holds, messages before connecting, decline + new offers, withdraw, expiry, market prices, RLS.
-- Fixtures: couple A (a1, project b1), V1 (c1, payg photographer, $10 top-up, $1 held by quote 81
-- on thread 71), V2 (c2, basic DJ).

create function tap_tests.dr_new(p_offer int default 4000, p_vendor uuid default null) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform tap_tests.login(tap_tests.id('a1'));
  v := create_direct_request(coalesce(p_vendor, tap_tests.id('c1')), '2027-10-16', 'The Mint Museum', null, 150,
                             null, 8, p_offer, 'Email me at sam@example.com or call 704-555-0123');
  perform tap_tests.logout();
  return v;
end $$;

create function tap_tests.test_dr_create() returns setof text language plpgsql as $$
declare rq uuid; r direct_requests; st text;
begin
  rq := tap_tests.dr_new();
  select * into r from direct_requests where direct_requests.id = rq;
  return next is(r.status, 'sent', 'request created as sent');
  return next is(r.fee_cents, 199, 'request fee copied from Admin → Pricing');
  return next is(r.category, 'photographer', 'category from the vendor');
  return next ok(r.expires_at between now() + interval '71 hours' and now() + interval '73 hours', 'expires in 72 hours');
  return next ok(r.details not like '%sam@example.com%' and r.details not like '%704-555-0123%', 'contact details removed from details');

  perform tap_tests.login(tap_tests.id('a1'));
  st := tap_tests.sqlstate_of(format('select create_direct_request(%L, ''2027-10-16'', null, null, null, null, null, null, ''hi'')', tap_tests.id('c2')));
  return next is(st, '22023', 'no terms: refused (estimate path instead)');
  st := tap_tests.sqlstate_of(format('select create_direct_request(%L, ''2027-10-16'', null, null, null, null, null, 3000, null)', tap_tests.id('c1')));
  return next is(st, '23505', 'one open request per vendor');
  st := tap_tests.sqlstate_of(format('select create_direct_request(%L, ''2027-10-16'', null, null, null, %L, null, null, null)', tap_tests.id('c2'), tap_tests.id('d1')));
  return next is(st, 'P0001', 'package must be the vendor''s own');
  st := tap_tests.sqlstate_of(format('insert into direct_requests (project_id, vendor_id, category, event_date, offer, fee_cents, expires_at) values (%L, %L, ''dj'', ''2027-10-16'', 1, 0, now())', tap_tests.id('b1'), tap_tests.id('c2')));
  return next is(st, '42501', 'couples can''t insert directly');
  return next is(tap_tests.n('select 1 from direct_requests'), 1, 'couple sees their request');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('a2'));
  return next is(tap_tests.n('select 1 from direct_requests'), 0, 'another couple sees nothing');
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('c2'));
  return next is(tap_tests.n('select 1 from direct_requests'), 0, 'another vendor sees nothing');
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('c1'));
  return next is(tap_tests.n('select 1 from direct_requests'), 1, 'the vendor sees it');
  st := tap_tests.sqlstate_of(format('update direct_requests set status = ''accepted'' where id = %L', rq));
  return next is(tap_tests.n(format('select 1 from direct_requests where id = %L and status = ''sent''', rq)), 1, 'vendors can''t update directly');
  perform tap_tests.logout();

  update vendors set in_launch_area = false, verified_at = null where id = tap_tests.id('c2');
  perform tap_tests.login(tap_tests.id('a1'));
  st := tap_tests.sqlstate_of(format('select create_direct_request(%L, ''2027-10-16'', null, null, null, null, null, 1500, null)', tap_tests.id('c2')));
  return next is(st, 'KN403', 'vendor who can''t connect yet: refused');
  perform tap_tests.logout();
end $$;

create function tap_tests.test_dr_cap_and_fee() returns setof text language plpgsql as $$
declare st text; rq uuid;
begin
  -- Quote 81 (V1, live) already uses the one photographer slot.
  update project_needs set estimate_cap = 1 where project_id = tap_tests.id('b1') and category = 'photographer';
  return next is(request_slots_used(tap_tests.id('b1'), 'photographer'), 1, 'live estimate uses a slot');
  perform tap_tests.login(tap_tests.id('a1'));
  st := tap_tests.sqlstate_of(format('select create_direct_request(%L, ''2027-10-16'', null, null, null, null, null, 3000, null)', tap_tests.id('c1')));
  return next is(st, 'KN409', 'cap reached: refused');
  perform tap_tests.logout();

  update project_needs set estimate_cap = 5 where project_id = tap_tests.id('b1');
  update pricing_config set direct_request_fee_cents = 250 where metro_slug is null;
  rq := tap_tests.dr_new();
  return next is((select fee_cents from direct_requests where direct_requests.id = rq), 250, 'fee follows Admin → Pricing');
  update pricing_config set direct_request_fee_cents = 400 where metro_slug is null;
  return next is((select fee_cents from direct_requests where direct_requests.id = rq), 250, 'a later change doesn''t touch a pending request');
  return next is(request_slots_used(tap_tests.id('b1'), 'photographer'), 1, 'same vendor counts once');
end $$;

create function tap_tests.test_dr_accept() returns setof text language plpgsql as $$
declare rq uuid; v int; st text;
begin
  rq := tap_tests.dr_new();
  return next is(wallet_available(tap_tests.id('c1')), 900, 'before: $10 - $1 estimate hold');

  perform tap_tests.login(tap_tests.id('c1'));
  v := accept_direct_request(rq);
  return next is(v, 199, 'accept charges the request fee');
  st := tap_tests.sqlstate_of(format('select accept_direct_request(%L)', rq));
  return next is(st, '22023', 'accepting twice is refused');
  perform tap_tests.logout();

  return next is(wallet_balance(tap_tests.id('c1')), 801, 'charged once');
  return next is((select status from direct_requests where direct_requests.id = rq), 'accepted', 'status accepted');
  return next is((select thread_id from direct_requests where direct_requests.id = rq), tap_tests.id('71'), 'reuses the pair''s thread');
  return next is(tap_tests.n(format('select 1 from vendor_usage where kind = ''direct_request'' and ref_id = %L', rq::text)), 1, 'usage recorded');
  return next is(tap_tests.n(format('select 1 from messages where thread_id = %L and sender = ''system'' and payload->>''type'' = ''direct_request_connected''', tap_tests.id('71'))), 1, 'system message posted');

  perform tap_tests.login(tap_tests.id('a1'));
  return next is(thread_messaging_open(tap_tests.id('71')), true, 'messaging open for the couple');
  return next is(tap_tests.n(format('select 1 from thread_vendor_contact(%L)', tap_tests.id('71'))), 1, 'vendor contact unlocked');
  -- Opening the existing estimate afterwards is free (once per pair).
  perform view_quote(tap_tests.id('81'));
  perform tap_tests.logout();
  return next is(wallet_balance(tap_tests.id('c1')), 801, 'estimate open after connecting is free');
end $$;

create function tap_tests.test_dr_accept_unfunded_and_free() returns setof text language plpgsql as $$
declare rq uuid; st text; v int;
begin
  rq := tap_tests.dr_new();
  insert into wallet_transactions (vendor_id, kind, amount_cents, note) values (tap_tests.id('c1'), 'adjust', -850, 'test');
  perform tap_tests.login(tap_tests.id('c1'));
  st := tap_tests.sqlstate_of(format('select accept_direct_request(%L)', rq));
  return next is(st, 'KN402', 'not enough available: refused');
  perform tap_tests.logout();
  return next is((select status from direct_requests where direct_requests.id = rq), 'sent', '... still open');
  return next is(tap_tests.n('select 1 from vendor_usage where kind = ''direct_request'''), 0, '... nothing recorded');

  -- Already connected (estimate opened): free.
  insert into wallet_transactions (vendor_id, kind, amount_cents, note) values (tap_tests.id('c1'), 'adjust', 850, 'test');
  perform tap_tests.login(tap_tests.id('a1'));
  perform view_quote(tap_tests.id('81'));
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('c1'));
  v := accept_direct_request(rq);
  perform tap_tests.logout();
  return next is(v, 0, 'free when the pair is already connected');

  -- Basic plan: free.
  rq := tap_tests.dr_new(1500, tap_tests.id('c2'));
  perform tap_tests.login(tap_tests.id('c2'));
  v := accept_direct_request(rq);
  perform tap_tests.logout();
  return next is(v, 0, 'free on a subscription plan');
end $$;

create function tap_tests.test_dr_proposal() returns setof text language plpgsql as $$
declare rq uuid; p1 uuid; p2 uuid; v int;
begin
  rq := tap_tests.dr_new();
  perform tap_tests.login(tap_tests.id('c1'));
  p1 := send_request_proposal(rq, 4500, 8, '["Two shooters", "Call 704 555 0199"]', '[]', current_date + 7);
  perform tap_tests.logout();
  return next is(wallet_held(tap_tests.id('c1')), 299, 'package holds the request fee (plus the estimate hold)');
  return next is((select status from direct_requests where direct_requests.id = rq), 'proposed', 'request is proposed');
  return next ok((select deliverables::text from direct_request_proposals where direct_request_proposals.id = p1) not like '%555%', 'contact details removed from deliverables');

  perform tap_tests.login(tap_tests.id('c1'));
  p2 := send_request_proposal(rq, 4200, 8, '["Two shooters"]', '[]', current_date + 7);
  perform tap_tests.logout();
  return next is((select status from direct_request_proposals where direct_request_proposals.id = p1), 'replaced', 'new package replaces the old');
  return next is(wallet_held(tap_tests.id('c1')), 299, 'old hold released, new one placed');

  perform tap_tests.login(tap_tests.id('a1'));
  perform respond_to_proposal(p2, false);
  perform tap_tests.logout();
  return next is(wallet_held(tap_tests.id('c1')), 100, 'decline releases the hold');
  return next is((select status from direct_requests where direct_requests.id = rq), 'clarifying', 'request back to clarifying');

  perform tap_tests.login(tap_tests.id('c1'));
  p1 := send_request_proposal(rq, 4300, 8, '[]', '[]', current_date + 7);
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('a1'));
  v := respond_to_proposal(p1, true);
  perform tap_tests.logout();
  return next is(v, 199, 'accepting the package charges the held fee');
  return next is(wallet_balance(tap_tests.id('c1')), 801, 'charged once');
  return next is(wallet_held(tap_tests.id('c1')), 100, 'hold captured');
  return next is((select accepted_proposal_id from direct_requests where direct_requests.id = rq), p1, 'accepted package recorded');
end $$;

create function tap_tests.test_dr_messages() returns setof text language plpgsql as $$
declare rq uuid; st text;
begin
  rq := tap_tests.dr_new();
  perform tap_tests.login(tap_tests.id('c1'));
  perform send_request_message(rq, 'Is it indoors? Reach me at hello@studio.com, www.studio.com or @studiopics');
  perform send_request_message(rq, 'Two');
  perform send_request_message(rq, 'Three');
  st := tap_tests.sqlstate_of(format('select send_request_message(%L, ''Four'')', rq));
  return next is(st, 'KN409', 'message limit per side');
  perform tap_tests.logout();
  return next ok((select body from direct_request_messages where request_id = rq order by created_at limit 1) !~ '(hello@|studio\.com|@studiopics)', 'contact details removed');
  return next is((select status from direct_requests where direct_requests.id = rq), 'clarifying', 'a question moves it to clarifying');
  perform tap_tests.login(tap_tests.id('a1'));
  return next is(send_request_message(rq, 'Yes, indoors') is not null, true, 'couple can reply');
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('a2'));
  st := tap_tests.sqlstate_of(format('select send_request_message(%L, ''hi'')', rq));
  return next is(st, '42501', 'outsiders can''t message');
  return next is(tap_tests.n('select 1 from direct_request_messages'), 0, 'outsiders can''t read');
  perform tap_tests.logout();
end $$;

create function tap_tests.test_dr_decline_and_reoffer() returns setof text language plpgsql as $$
declare rq uuid; r1 uuid; r2 uuid; st text;
begin
  rq := tap_tests.dr_new(3000);
  perform tap_tests.login(tap_tests.id('c1'));
  st := tap_tests.sqlstate_of(format('select decline_direct_request(%L, ''other'', null)', rq));
  return next is(st, '22023', '"other" needs a note');
  perform decline_direct_request(rq, 'price', 'My packages start higher');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('a1'));
  return next is((select decline_reason from direct_requests where direct_requests.id = rq), 'price', 'couple sees the reason');
  st := tap_tests.sqlstate_of(format('select reoffer_direct_request(%L, 2900, null, null, null)', rq));
  return next is(st, '22023', 'a new offer must be higher');
  r1 := reoffer_direct_request(rq, 3500, null, null, null);
  return next is((select reoffer_number from direct_requests where direct_requests.id = r1), 1, 'new offer 1');
  st := tap_tests.sqlstate_of(format('select reoffer_direct_request(%L, 4000, null, null, null)', rq));
  return next is(st, '22023', 'only from the latest declined request');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('c1'));
  perform decline_direct_request(r1, 'price', null);
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('a1'));
  r2 := reoffer_direct_request(r1, 3800, null, null, null);
  return next is((select reoffer_number from direct_requests where direct_requests.id = r2), 2, 'new offer 2');
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('c1'));
  perform decline_direct_request(r2, 'price', null);
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('a1'));
  st := tap_tests.sqlstate_of(format('select reoffer_direct_request(%L, 4200, null, null, null)', r2));
  return next is(st, 'KN409', 'no third new offer');
  perform tap_tests.logout();

  -- A non-price decline allows no new offer.
  update pricing_config set direct_request_max_reoffers = 5 where metro_slug is null;
  rq := tap_tests.dr_new(5000);
  perform tap_tests.login(tap_tests.id('c1'));
  perform decline_direct_request(rq, 'date_booked', null);
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('a1'));
  st := tap_tests.sqlstate_of(format('select reoffer_direct_request(%L, 6000, null, null, null)', rq));
  return next is(st, '22023', 'no new offer after a non-price decline');
  perform tap_tests.logout();
end $$;

create function tap_tests.test_dr_withdraw_and_expire() returns setof text language plpgsql as $$
declare rq uuid; rq2 uuid; p uuid;
begin
  rq := tap_tests.dr_new();
  perform tap_tests.login(tap_tests.id('c1'));
  p := send_request_proposal(rq, 4500, 8, '[]', '[]', current_date + 7);
  perform tap_tests.logout();
  perform tap_tests.login(tap_tests.id('a1'));
  perform withdraw_direct_request(rq);
  perform tap_tests.logout();
  return next is((select status from direct_requests where direct_requests.id = rq), 'withdrawn', 'withdrawn');
  return next is(wallet_held(tap_tests.id('c1')), 100, 'withdraw releases the package hold');

  rq2 := tap_tests.dr_new();
  update direct_requests set expires_at = now() - interval '1 minute' where direct_requests.id = rq2;
  return next is((select count(*)::int from expire_direct_requests() x where x = rq2), 1, 'past expires_at: expired');
  return next is((select status from direct_requests where direct_requests.id = rq2), 'expired', 'status expired');
  return next is(tap_tests.n('select 1 from vendor_usage where kind = ''direct_request'''), 0, 'expiry never charges');

  -- An expired package releases its hold and the request goes back to clarifying.
  rq := tap_tests.dr_new();
  perform tap_tests.login(tap_tests.id('c1'));
  p := send_request_proposal(rq, 4500, 8, '[]', '[]', current_date + 1);
  perform tap_tests.logout();
  update direct_request_proposals set valid_until = current_date - 1 where direct_request_proposals.id = p;
  perform expire_direct_requests();
  return next is((select status from direct_request_proposals where direct_request_proposals.id = p), 'expired', 'package expired');
  return next is(wallet_held(tap_tests.id('c1')), 100, '... its hold released');
  return next is((select status from direct_requests where direct_requests.id = rq), 'clarifying', '... request back to clarifying');
end $$;

create function tap_tests.test_dr_market_price() returns setof text language plpgsql as $$
declare r record;
begin
  perform refresh_market_prices();
  -- One real photographer only: below the minimum sample, so the vendor's own price is used.
  select * into r from offer_check(tap_tests.id('c1'), 'charlotte-nc', null, 3000);
  return next is(r.source, 'vendor', 'small sample: falls back to the vendor''s price');
  return next is(r.market_price, 4800, '... their lowest package');
  return next is(r.warn, true, 'offer under 70%: warn');
  select * into r from offer_check(tap_tests.id('c1'), 'charlotte-nc', null, 3400);
  return next is(r.warn, false, 'offer at or over 70%: no warning');

  update pricing_config set market_price_min_sample = 1 where metro_slug is null;
  select * into r from offer_check(tap_tests.id('c1'), 'charlotte-nc', null, 3000);
  return next is(r.source, 'metro', 'enough data: the metro median');

  update vendors set is_test = true where id = tap_tests.id('c1');
  perform refresh_market_prices();
  return next is(tap_tests.n('select 1 from market_prices where category = ''photographer'''), 0, 'test vendors left out');
  delete from vendor_packages where vendor_id = tap_tests.id('c1');
  select * into r from offer_check(tap_tests.id('c1'), 'charlotte-nc', null, 3000);
  return next is(r.source, 'none', 'no data: no warning');
  return next is(r.warn, false, '... warn is false');

  perform tap_tests.login(tap_tests.id('a1'));
  return next is(tap_tests.sqlstate_of('insert into market_prices (category) values (''dj'')'), '42501', 'nobody writes market prices');
  perform tap_tests.logout();
end $$;

create function tap_tests.test_dr_redact() returns setof text language plpgsql as $$
begin
  return next is(redact_contact('call (704) 555-0123 now'), 'call [contact details hidden until you connect] now', 'phone');
  return next is(redact_contact('see bigdaystory.com/gallery'), 'see [contact details hidden until you connect]', 'bare domain');
  return next is(redact_contact('8 hours, $3,500 budget, 150 guests'), '8 hours, $3,500 budget, 150 guests', 'ordinary text untouched');
end $$;

select * from runtests('tap_tests'::name, '^test_dr_');
