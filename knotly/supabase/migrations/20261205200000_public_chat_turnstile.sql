-- Phase 4 of ai-launch-plan-spec.md: a public-page chat passes Cloudflare Turnstile once,
-- before its first AI reply. Signed-in couples skip it.
alter table vendor_chat_sessions add column if not exists human_verified_at timestamptz;
