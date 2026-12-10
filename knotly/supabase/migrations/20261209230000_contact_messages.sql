-- Messages from the public /contact page. Every message is kept here (so nothing is lost if the
-- email to the support mailbox fails) and also emailed to SUPPORT_EMAIL (Help Scout).
-- Written only by the server action with the service role; no client access. Additive only.

create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 254),
  contact_type text not null check (contact_type in ('couple', 'vendor', 'billing', 'partnership', 'press', 'other')),
  subject text not null check (char_length(subject) between 1 and 150),
  message text not null check (char_length(message) between 1 and 5000),
  user_id uuid references profiles(id) on delete set null,
  ip_hash text,
  emailed boolean not null default false,
  status text not null default 'new' check (status in ('new', 'handled', 'spam')),
  created_at timestamptz not null default now()
);

alter table contact_messages enable row level security;
-- No policies: only the service role reads or writes.

create index contact_messages_created on contact_messages (created_at desc);
