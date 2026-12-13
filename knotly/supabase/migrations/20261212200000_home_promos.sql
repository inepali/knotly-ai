-- Homepage promos (home-promos-spec.md): announcements, promotions and specials that admins add,
-- edit, switch on/off and delete, shown on the home page between the header and the hero.
-- Four templates: bar (slim strip), spotlight (code + countdown), cards (up to 3 in a row),
-- big_number (one large figure). Reads come from server code with the service role, so RLS is on
-- with no policies. Writes only from admin server actions; each change goes to admin_log. Additive.

create table if not exists home_promos (
  id uuid primary key default gen_random_uuid(),
  template text not null check (template in ('bar', 'spotlight', 'cards', 'big_number')),
  kind text not null default 'announcement' check (kind in ('announcement', 'promotion', 'special')),
  badge text check (badge is null or char_length(badge) <= 40),
  headline text not null check (char_length(trim(headline)) between 1 and 90),
  body text check (body is null or char_length(body) <= 220),
  big_value text check (big_value is null or char_length(big_value) <= 10),
  promo_code text check (promo_code is null or promo_code ~ '^[A-Za-z0-9_-]{1,24}$'),
  cta_label text check (cta_label is null or char_length(cta_label) <= 30),
  cta_href text check (cta_href is null or cta_href ~ '^(/[^/\\]|/$|https://)'),
  starts_at timestamptz,
  ends_at timestamptz,
  show_countdown boolean not null default false,
  dismissible boolean not null default false,
  active boolean not null default false,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) on delete set null,
  constraint home_promos_window check (starts_at is null or ends_at is null or ends_at > starts_at),
  constraint home_promos_cta_pair check ((cta_label is null) = (cta_href is null)),
  constraint home_promos_countdown_needs_end check (not show_countdown or ends_at is not null)
);

comment on table home_promos is 'Homepage announcements, promotions and specials (home-promos-spec.md). Admin-managed.';
comment on column home_promos.template is 'bar | spotlight | cards | big_number — how the promo is drawn.';
comment on column home_promos.active is 'Shown on the home page only when on and inside starts_at/ends_at.';

create function home_promos_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger home_promos_touch before update on home_promos
  for each row execute function home_promos_touch();

create index if not exists home_promos_live on home_promos (active, sort_order);

alter table home_promos enable row level security;
