-- Venue page: Guest Information (directions, parking, accessibility). Additive; same RLS as the table.
alter table couple_venue_details
  add column if not exists guest_directions text check (char_length(guest_directions) <= 1000),
  add column if not exists guest_parking text check (char_length(guest_parking) <= 1000),
  add column if not exists guest_accessibility text check (char_length(guest_accessibility) <= 1000);
