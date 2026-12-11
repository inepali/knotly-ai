-- Cultural wedding websites (wedding-website-cultural-spec.md §1, §3): couples add a tradition pack
-- to their site. A pack's events become wedding_events (marked with where they came from, so adding
-- the pack again never duplicates them), its explanations fill the "Our traditions" section, and
-- its FAQs join the FAQ section. Events can be for every guest or invited guests only.
-- Additive only.

alter table wedding_events add column if not exists description text check (char_length(description) <= 1000);
alter table wedding_events add column if not exists dress_code text check (char_length(dress_code) <= 200);
alter table wedding_events add column if not exists visibility text not null default 'everyone'
  check (visibility in ('everyone', 'invited'));
alter table wedding_events add column if not exists tradition_key text check (char_length(tradition_key) <= 40);
alter table wedding_events add column if not exists tradition_item text check (char_length(tradition_item) <= 50);

-- One event per pack item per wedding.
create unique index if not exists wedding_events_tradition_item
  on wedding_events (project_id, tradition_key, tradition_item)
  where tradition_key is not null;

-- Which packs the couple has added to their site (for the editor's "Added" state).
alter table wedding_sites add column if not exists traditions text[] not null default '{}'
  check (cardinality(traditions) <= 10);

comment on column wedding_events.visibility is
  'everyone: on the public schedule. invited: only for invited households (RSVP; on the site once guests open their personal link).';
