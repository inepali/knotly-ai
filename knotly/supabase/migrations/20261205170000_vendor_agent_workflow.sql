-- Phase 2 of ai-launch-plan-spec.md: the Vendor Agent runs as a durable workflow.

-- Which couple message a run answered. A retried step checks this before sending, so the same
-- message is never answered twice. One finished run (sent / escalated / agent_failed) per message.
alter table agent_audit_log add column if not exists trigger_message_id uuid;
create unique index if not exists agent_audit_log_trigger_done_key
  on agent_audit_log (thread_id, trigger_message_id)
  where trigger_message_id is not null and outcome in ('sent', 'escalated', 'agent_failed');

-- Escalations whose reminders and holding reply are run by the workflow (2 h / 24 h timers).
-- The old cron skips these.
alter table escalations add column if not exists managed_by_workflow boolean not null default false;

-- How many reminders went out (workflow sends one at 2 h and one at 24 h).
alter table escalations add column if not exists reminders_sent int not null default 0;
