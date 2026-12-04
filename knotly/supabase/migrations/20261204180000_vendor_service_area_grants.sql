-- vendors uses column-level UPDATE grants (20261005130600_security_fixes.sql), so the service-area
-- columns from 20261204170000_vendor_service_area.sql need their own grant. RLS still limits a
-- vendor to their own row. Without this, saving Business > Service area fails with
-- "permission denied for table vendors".
grant update (home_place_id, home_city_label, extra_reach_miles, travel_fee_cents, accommodation_fee_cents, accommodation_after_miles)
  on vendors to authenticated;
