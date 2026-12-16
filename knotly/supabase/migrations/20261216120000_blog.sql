-- Knotly blog (admin-blog-spec.md): posts written and published from Admin → Blog, served at
-- /blog and /blog/{slug}. Reads come from server code with the service role (like home_promos), so
-- RLS is on with no policies; writes only from admin server actions, each logged to admin_log.
-- A post is live when status = 'published' and publish_at <= now(); a future publish_at is a
-- scheduled post, which goes live on its own (no cron). Additive.

create table if not exists blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(slug) <= 80 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(trim(title)) between 1 and 120),
  seo_title text check (seo_title is null or char_length(seo_title) <= 70),
  description text not null default '' check (char_length(description) <= 200),
  primary_keyword text check (primary_keyword is null or char_length(primary_keyword) <= 80),
  audience text not null default 'couple' check (audience in ('vendor', 'couple', 'both')),
  body_md text not null default '' check (char_length(body_md) <= 100000),
  cover_path text check (cover_path is null or cover_path ~ '^blog/[0-9a-f-]{36}/[A-Za-z0-9-]{1,100}\.(webp|jpg)$'),
  cover_alt text check (cover_alt is null or char_length(cover_alt) <= 200),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  publish_at timestamptz,
  -- When it first went live (or is first due to). Set once; a post that has ever been live gets
  -- redirects when its slug changes, and only an owner can delete it.
  first_published_at timestamptz,
  -- "Updated" date on the page and dateModified in JSON-LD: changed only by a meaningful update.
  modified_at timestamptz,
  author_name text not null default 'Knotly Team' check (char_length(trim(author_name)) between 1 and 80),
  created_by uuid references profiles(id) on delete set null,
  updated_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_posts_published_has_date check (status <> 'published' or publish_at is not null)
);

comment on table blog_posts is 'Knotly blog posts (admin-blog-spec.md). Admin-managed; live = published and publish_at <= now().';
comment on column blog_posts.body_md is 'Markdown, rendered with a fixed allow-list (src/lib/markdown.ts): no raw HTML.';
comment on column blog_posts.cover_path is 'Storage path in the sites area: blog/{post id}/{file}. Served at /media/sites/...';

create function blog_posts_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger blog_posts_touch before update on blog_posts
  for each row execute function blog_posts_touch();

create index if not exists blog_posts_live on blog_posts (status, publish_at desc);

alter table blog_posts enable row level security;

-- Old addresses of posts whose slug changed after they had been live: /blog/{old_slug} 301s to the
-- post's current slug.
create table if not exists blog_slug_redirects (
  old_slug text primary key check (char_length(old_slug) <= 80 and old_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  post_id uuid not null references blog_posts(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists blog_slug_redirects_post on blog_slug_redirects (post_id);

alter table blog_slug_redirects enable row level security;
