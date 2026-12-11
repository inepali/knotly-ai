-- Opening a conversation marks what the reader received as read
-- (20261211120000_mark_read_system_messages.sql).

create function tap_tests.test_mark_thread_read() returns setof text language plpgsql as $$
begin
  insert into messages (id, thread_id, sender, status, body, payload) values
    (tap_tests.id('m1'), tap_tests.id('71'), 'system', 'sent', 'Thanks, back soon', '{"type":"holding_reply"}'),
    (tap_tests.id('m2'), tap_tests.id('71'), 'system', 'sent', 'Your chat', '{"type":"public_chat_transcript"}'),
    (tap_tests.id('m3'), tap_tests.id('71'), 'system', 'sent', 'Posted wedding', '{"type":"project_post"}'),
    (tap_tests.id('m4'), tap_tests.id('71'), 'vendor', 'sent', 'Hello', null);

  perform tap_tests.login(tap_tests.id('a1'));
  perform mark_thread_read(tap_tests.id('71'));
  perform tap_tests.logout();
  return next ok((select read_at is not null from messages where id = tap_tests.id('m1')), 'the couple opening a thread clears a holding reply');
  return next ok((select read_at is not null from messages where id = tap_tests.id('m4')), 'and the vendor''s own message');
  return next ok((select bool_and(read_at is null) from messages where id in (tap_tests.id('m2'), tap_tests.id('m3'))),
                 'but leaves the couple''s chat and posted wedding new for the vendor');

  perform tap_tests.login(tap_tests.id('c1'));
  perform mark_thread_read(tap_tests.id('71'));
  perform tap_tests.logout();
  return next ok((select bool_and(read_at is not null) from messages where id in (tap_tests.id('m2'), tap_tests.id('m3'))),
                 'the vendor opening it clears those');

  update messages set read_at = null where id = tap_tests.id('m1');
  perform tap_tests.login(tap_tests.id('a2'));
  perform mark_thread_read(tap_tests.id('71'));
  perform tap_tests.logout();
  return next ok((select read_at is null from messages where id = tap_tests.id('m1')), 'someone else''s couple can''t mark it read');
end $$;
