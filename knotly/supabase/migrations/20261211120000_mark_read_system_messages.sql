-- Opening a conversation clears its "new" badge for every message the reader actually received.
-- Knotly's own ("system") messages speak for one side or the other:
--   holding_reply           - the vendor's automatic reply: received by the couple
--   project_post            - the couple's posted wedding: received by the vendor
--   public_chat_transcript  - the couple's chat on the vendor's page: received by the vendor
--   anything else           - a notice to both sides
-- Before, a couple opening a thread never marked a holding reply read, so the Messages count and
-- the "new" marker never went away (mailbox.ts uses the same rule for isNew and countUnread).
-- Replaces the function only; no data changes.

create or replace function mark_thread_read(p_thread uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if owns_thread(p_thread) then
    update messages set read_at = now()
     where thread_id = p_thread and status = 'sent' and read_at is null
       and (sender in ('vendor', 'vendor_agent')
            or (sender = 'system'
                and coalesce(payload->>'type', '') not in ('project_post', 'public_chat_transcript')));
  elsif exists (select 1 from threads where id = p_thread and vendor_id = auth.uid()) then
    update messages set read_at = now()
     where thread_id = p_thread and status = 'sent' and read_at is null
       and (sender in ('couple', 'couple_agent')
            or (sender = 'system' and coalesce(payload->>'type', '') <> 'holding_reply'));
  end if;
end $$;

revoke execute on function mark_thread_read from public, anon;
grant execute on function mark_thread_read to authenticated;
