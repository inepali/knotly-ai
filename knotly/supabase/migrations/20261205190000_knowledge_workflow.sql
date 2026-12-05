-- Phase 3 of ai-launch-plan-spec.md: knowledge base on workflows.

-- Re-crawls re-embed a page only when its text changed.
alter table vendor_knowledge_pages add column if not exists content_hash text;

-- When the website was last read in full (monthly re-crawl picks the oldest).
alter table vendor_knowledge add column if not exists last_crawled_at timestamptz;

-- Questions the Vendor Agent couldn't answer from the vendor's knowledge (it escalated instead).
-- Shown on the Knowledge page with "Add answer", which turns one into an FAQ.
create table if not exists vendor_unanswered_questions (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors on delete cascade,
  thread_id uuid references threads on delete set null,
  question text not null check (char_length(question) between 3 and 300),
  question_key text not null, -- lowercased, punctuation stripped: groups repeats
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text check (resolution in ('answered', 'dismissed')),
  faq_id uuid references vendor_knowledge on delete set null
);
create index if not exists vendor_unanswered_open_idx
  on vendor_unanswered_questions (vendor_id, question_key) where resolved_at is null;

alter table vendor_unanswered_questions enable row level security;
drop policy if exists "vendor reads own unanswered questions" on vendor_unanswered_questions;
create policy "vendor reads own unanswered questions" on vendor_unanswered_questions
  for select using (vendor_id = auth.uid());
-- Writes go through server routes (service role) after an ownership check.
revoke insert, update, delete on vendor_unanswered_questions from anon, authenticated;
