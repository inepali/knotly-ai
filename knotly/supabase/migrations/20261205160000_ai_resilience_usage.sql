-- Phase 1 of ai-model-routing-cost-spec.md
-- 1. Keyword search over knowledge chunks, used when the embedding call fails.
-- 2. ai_usage: one row per model call (tokens, model, cost) — track only, no charging yet.

-- 1. Full-text fallback -------------------------------------------------------------

alter table vendor_knowledge_chunks
  add column if not exists fts tsvector generated always as (to_tsvector('english', content)) stored;

create index if not exists vendor_knowledge_chunks_fts_idx on vendor_knowledge_chunks using gin (fts);

-- Same columns as match_vendor_knowledge. Words are OR-ed (any word can match) and ranked,
-- because couples ask full questions, not keyword lists. similarity = text rank, not cosine.
create or replace function search_vendor_knowledge_text(p_vendor uuid, p_query text, p_limit int default 6)
returns table (source_id uuid, kind text, title text, url text, content text, similarity float)
language sql stable set search_path = public as $$
  with q as (
    select nullif(replace(plainto_tsquery('english', coalesce(p_query, ''))::text, '&', '|'), '') as expr
  )
  select c.source_id, k.kind, k.title, coalesce(c.page_url, k.url), c.content,
         ts_rank_cd(c.fts, to_tsquery('english', q.expr))::float
  from q, vendor_knowledge_chunks c join vendor_knowledge k on k.id = c.source_id
  where q.expr is not null
    and c.vendor_id = p_vendor and k.status = 'ready'
    and c.fts @@ to_tsquery('english', q.expr)
  order by 6 desc
  limit greatest(1, least(p_limit, 20));
$$;
revoke execute on function search_vendor_knowledge_text(uuid, text, int) from public, anon, authenticated;

-- 2. AI usage log ----------------------------------------------------------------------

create table if not exists ai_usage (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  feature text not null check (feature in (
    'vendor_agent', 'public_chat', 'help', 'vendor_help', 'kb_ingest', 'kb_pdf', 'kb_search', 'vendor_profile'
  )),
  vendor_id uuid,          -- the vendor this call was for (null for platform help)
  user_id uuid,            -- the signed-in person, when there is one
  thread_id uuid,
  source_id uuid,          -- vendor_knowledge row for KB calls
  provider text not null,  -- 'gateway' | 'direct'
  model text not null,     -- model that actually answered (fallback included)
  input_tokens int not null default 0,
  cached_input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_micros bigint,      -- millionths of a dollar, from the Gateway when it reports it
  generation_id text,
  ok boolean not null default true,
  error text,
  period date not null default ((now() at time zone 'America/New_York')::date - (extract(day from (now() at time zone 'America/New_York'))::int - 1))
);

create unique index if not exists ai_usage_generation_id_key on ai_usage (generation_id) where generation_id is not null;
create index if not exists ai_usage_vendor_period_idx on ai_usage (vendor_id, period) where vendor_id is not null;
create index if not exists ai_usage_created_idx on ai_usage (created_at desc);

alter table ai_usage enable row level security;
-- Vendors can see their own usage (Account page, later). Only server code writes.
drop policy if exists "vendor reads own ai usage" on ai_usage;
create policy "vendor reads own ai usage" on ai_usage for select using (vendor_id = auth.uid());
revoke insert, update, delete on ai_usage from anon, authenticated;

-- Monthly roll-up per vendor (admin and, later, the Account page).
create or replace view ai_usage_monthly with (security_invoker = true) as
select vendor_id, period, feature,
       count(*) filter (where ok)                as calls,
       count(*) filter (where not ok)            as failures,
       sum(input_tokens)                         as input_tokens,
       sum(cached_input_tokens)                  as cached_input_tokens,
       sum(output_tokens)                        as output_tokens,
       sum(cost_micros)                          as cost_micros
from ai_usage
group by vendor_id, period, feature;
