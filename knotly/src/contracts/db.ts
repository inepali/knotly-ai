// src/contracts/db.ts — database shapes shared by the db, ai and ui agents.
// CONTRACT_VERSION: 10 (2026-12-13) — coverage areas: vendor_coverage_areas, metros.coverage_enabled,
//   vendor_subscriptions.product coverage_areas, thread_distances.zone_id/zone_label, vendor_leads.zone_id,
//   match_project_vendors/vendor_project_distance + zone_id/zone_label, vendor_point_zone(), coverage_price().
//   See 20261213150000_vendor_coverage_areas.sql.
// v9 (2026-12-08) — SEO pass 2: vendors.is_test, vendor_slug_redirects, waitlist.vendor_id,
//   list_public_vendors(p_include_test) + is_test/bio_length/package_count/photo_count.
//   See 20261208150000_seo_pass2.sql.
// v8 (2026-12-06) — social links + Knotly Score: vendor_social_links, vendor_scores,
//   list_public_vendors.knotly_score. See 20261206150000_social_links_knotly_score.sql.
// v7 (2026-12-06) — phased launch: profiles.role 'guest', vendor_leads status held,
//   threads status locked, vendors.in_launch_area/launch_area_ok, waitlist, launch_regions.
//   See 20261206130000_phased_launch.sql.
// v6 (2026-12-04) — service area: vendor_leads statuses out_of_area + passed,
//   escalation resolution passed, thread_distances. See 20261204170000_vendor_service_area.sql.
// v5 (2026-11-28) — public-page chat: usage/wallet kind page_lead, vendor_leads,
//   vendor_chat_sessions/messages. See 20261128200000_public_page_chat.sql.
// v4 (2026-11-28) — vendor wallet: wallet kinds promo + lead_credit, wallet_holds,
//   lead spam reports, pricing_config. See 20261128120000_vendor_wallet.sql.
// v3 (2026-11-26) — Phase 0 guests / wedding_websites / registry_links / RSVP
//   functions removed; the couple add-ons own those (guest_households + guests, wedding_sites,
//   rsvp_*, registry_*). See 20261126155000_reconcile_phase0.sql.
// v2 (2026-11-25) — `needs` folded into form-first `project_needs` (no need_id links).
// v1 (2026-10-05) — Phase 0 schema (bookings, agent, billing, organize, guests).
// Owned by the db agent. Row types come from the generated src/lib/supabase/types.ts
// (`pnpm types`); the enums below mirror the table check constraints.
import type { Database } from "@/lib/supabase/types";

type Tables = Database["public"]["Tables"];
export type Row<T extends keyof Tables> = Tables[T]["Row"];
export type Insert<T extends keyof Tables> = Tables[T]["Insert"];
export type Update<T extends keyof Tables> = Tables[T]["Update"];

// bookings.status
export const BOOKING_STATUSES = [
  "requested",
  "needs_vendor",
  "held",
  "declined",
  "expired",
  "contract_sent",
  "signed",
  "booked",
  "completed",
  "cancelled",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
// Statuses that count as "open" for the one_open_booking index (one per couple + vendor).
export const CLOSED_BOOKING_STATUSES = ["declined", "expired", "cancelled", "completed"] as const;

// project_needs.status
export const NEED_STATUSES = ["not_started", "requested", "offer_received", "booked"] as const;
export type NeedStatus = (typeof NEED_STATUSES)[number];

// contracts.status
export const CONTRACT_STATUSES = ["sent", "signed", "countersigned", "void"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

// activity_events.actor (type is free text; event names live in src/contracts/events.ts, ai agent).
// Set couple_visible = true only for couple-facing types; couples read nothing else.
export const ACTIVITY_ACTORS = ["agent", "vendor", "couple", "system"] as const;
export type ActivityActor = (typeof ACTIVITY_ACTORS)[number];

// outbox
export const CHANNELS = ["email", "sms"] as const;
export type Channel = (typeof CHANNELS)[number];
export const OUTBOX_STATUSES = ["queued", "sent", "failed", "cancelled"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

// message_templates.event values seeded as Knotly defaults (vendor_id null). A vendor row with
// the same (event, channel) overrides the default.
export const DEFAULT_TEMPLATE_EVENTS = [
  "hold_confirmed",
  "date_unavailable",
  "hold_expiring",
  "followup_1",
  "followup_2",
  "call_offer",
  "call_booked",
  "call_reminder",
  "contract_sent",
  "contract_countersigned",
  "booking_welcome",
  "booking_declined",
  "booking_expired",
  "final_details",
  "review_request",
] as const;
export type TemplateEvent = (typeof DEFAULT_TEMPLATE_EVENTS)[number];

// Billing
export const PLANS = ["basic", "pro", "payg"] as const;
export type Plan = (typeof PLANS)[number];
export const USAGE_KINDS = ["estimate_view", "sms", "page_lead"] as const; // vendor_usage.ref_id is text: quote uuid, outbox id or lead uuid
export const WALLET_KINDS = ["topup", "estimate_view", "sms", "refund", "adjust", "promo", "lead_credit", "page_lead"] as const;
export const PAGE_LEAD_STATUSES = ["locked", "held", "flagged", "new", "contacted", "converted", "spam", "out_of_area", "passed"] as const;
export type PageLeadStatus = (typeof PAGE_LEAD_STATUSES)[number];
export type WalletKind = (typeof WALLET_KINDS)[number];
export const HOLD_STATUSES = ["held", "captured", "released"] as const;
export const HOLD_RELEASE_REASONS = ["withdrawn", "declined", "closed", "archived", "expired", "admin"] as const;
export type HoldReleaseReason = (typeof HOLD_RELEASE_REASONS)[number];
export const SPAM_REASONS = ["fake_couple", "fake_details", "solicitation", "other"] as const;
export type SpamReason = (typeof SPAM_REASONS)[number];
export const SPAM_REPORT_STATUSES = ["pending", "approved", "rejected"] as const;
/** record_sms_usage() returns this when the wallet can't cover a text: send by email / in-app instead. */
export const SMS_INSUFFICIENT = -1;

// budget_items.source; `estimated` and the legacy `planned` are kept in sync by a trigger.
export const BUDGET_SOURCES = ["manual", "default", "booking"] as const;
export type BudgetSource = (typeof BUDGET_SOURCES)[number];

// Organize / guests
export const CHECKLIST_STATUSES = ["open", "done", "hidden"] as const;
export const TIMELINE_VISIBILITY = ["everyone", "party", "couple"] as const;
export const DOCUMENT_TAGS = ["contract", "invoice", "venue", "inspiration", "other"] as const;
// RSVP answers per guest per event (rsvp_responses.status); no row = still waiting.
export const RSVP_STATUSES = ["attending", "declined"] as const;
export const HELP_DAILY_LIMIT = 30; // enforced in take_help_quota() via src/lib/help-limit.ts

// Storage buckets and path conventions (first folder is checked by policies).
export const BUCKETS = {
  documents: "documents", //       <project_id>/<file>, private; vendors via server signed URL
  contracts: "contracts", //       <booking_id>/<file>, private; server only
  vendorPhotos: "vendor-photos", // <vendor_id>/<file>, public read
  websiteCovers: "website-covers", // Phase 0, unused: website photos live in "wedding-sites" now
  weddingSites: "wedding-sites", //  <project_id>/<uuid>.webp, public read (Wedding Website add-on)
  guestPhotos: "guest-photos", //    <project_id>/<uuid>.webp, private (Photo Sharing add-on)
} as const;
