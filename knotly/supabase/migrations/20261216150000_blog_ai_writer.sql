-- Admin → Blog "Write with AI" (admin-blog-spec.md, AI writer): each draft is logged in ai_usage
-- as feature 'blog_writer' (platform spend, no vendor). The check gains one value; every existing
-- value stays allowed. Additive.
alter table ai_usage drop constraint if exists ai_usage_feature_check;
alter table ai_usage add constraint ai_usage_feature_check check (feature in (
  'vendor_agent', 'public_chat', 'widget', 'help', 'vendor_help', 'kb_ingest', 'kb_pdf', 'kb_search', 'vendor_profile',
  'blog_writer'
));
