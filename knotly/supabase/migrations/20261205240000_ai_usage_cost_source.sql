-- ai-model-routing-cost-spec.md: direct provider calls report no cost, so the app now prices them
-- from a list-price table (src/lib/ai-prices.ts). Record where each cost came from.
alter table ai_usage
  add column if not exists cost_source text check (cost_source in ('gateway', 'price_table'));
update ai_usage set cost_source = 'gateway' where cost_micros is not null and cost_source is null;

-- Price the calls logged before this, with the same list prices (Dec 5, 2026). Cache writes
-- weren't recorded then; the non-cached part is priced at the normal input rate.
update ai_usage set
  cost_micros = round(
    case
      when model like 'claude-haiku-5-5%' or model like '%claude-haiku-5.5%' then
        greatest(input_tokens - cached_input_tokens, 0) * 0.10 + cached_input_tokens * 0.01 + output_tokens * 0.50
      when model like 'claude-sonnet-5-5%' or model like '%claude-sonnet-5.5%' then
        greatest(input_tokens - cached_input_tokens, 0) * 2 + cached_input_tokens * 0.10 + output_tokens * 10
      when model like 'claude-sonnet-5%' or model like '%claude-sonnet-5' then
        greatest(input_tokens - cached_input_tokens, 0) * 2 + cached_input_tokens * 0.20 + output_tokens * 10
      when model like '%text-embedding-3-small%' then input_tokens * 0.02
    end),
  cost_source = 'price_table'
where cost_micros is null and ok
  and (model like '%claude-haiku-5%' or model like '%claude-sonnet-5%' or model like '%text-embedding-3-small%')
  and input_tokens < 100000;
