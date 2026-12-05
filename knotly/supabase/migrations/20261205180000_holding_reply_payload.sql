-- Holding replies are system messages that speak for the vendor. Tag them so threads show them
-- under the business name and avatar (new ones are tagged when inserted).
update messages m
set payload = coalesce(m.payload, '{}'::jsonb) || '{"type": "holding_reply"}'::jsonb
from threads t
join vendor_agent_settings s on s.vendor_id = t.vendor_id
where m.thread_id = t.id
  and m.sender = 'system'
  and s.holding_reply is not null
  and m.body = s.holding_reply
  and coalesce(m.payload->>'type', '') <> 'holding_reply';
