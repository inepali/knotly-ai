// src/lib/verification.ts — vendor verification: the business-details form rules and how the
// three-step checklist reads. Safe in the browser (no secrets). Spec: vendor-referrals-verification-spec.md.
import { z } from "zod";

export const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA",
  "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR",
  "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
] as const;

/** "12-3456789", "123456789" or "12 3456789" → "123456789"; null when it isn't 9 digits. */
export function normalizeEin(raw: string): string | null {
  const d = raw.replace(/[\s-]/g, "");
  if (!/^\d{9}$/.test(d)) return null;
  // Prefixes the IRS never issues (00, 07, 08, 09, 17, 18, 19, 28, 29, 49, 69, 70, 78, 79, 89, 96, 97).
  const bad = new Set(["00", "07", "08", "09", "17", "18", "19", "28", "29", "49", "69", "70", "78", "79", "89", "96", "97"]);
  return bad.has(d.slice(0, 2)) ? null : d;
}

export const BusinessIdentityInput = z.object({
  legalName: z.string().trim().min(2, "Enter the legal business name.").max(160),
  ein: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const n = normalizeEin(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Enter a valid 9-digit EIN, like 12-3456789." });
        return z.NEVER;
      }
      return n;
    }),
  line1: z.string().trim().min(3, "Enter the street address.").max(160),
  city: z.string().trim().min(2, "Enter the city.").max(80),
  state: z.enum(US_STATES, { message: "Pick a state." }),
  zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, "Enter a 5-digit ZIP code."),
  docPath: z.string().min(1, "Upload your IRS EIN letter or state registration."),
});
export type BusinessIdentityInput = z.input<typeof BusinessIdentityInput>;
/** What the form sends: the state is plain text until the server validates it. */
export type BusinessIdentityForm = Omit<BusinessIdentityInput, "state"> & { state: string };

export type VerificationStatus = {
  call_status: "not_started" | "booked" | "done";
  call_done_at: string | null;
  has_client_review: boolean;
  identity_kind: "business" | "sole_prop" | null;
  identity_status: "not_started" | "in_review" | "needs_attention" | "approved" | "rejected";
  identity_note: string | null;
  legal_name: string | null;
  address_line1: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  ein_last4: string | null;
  has_document: boolean;
  submitted_at: string | null;
  verified_at: string | null;
  verification_kind: "business" | "sole_prop" | null;
};

export type StepState = "todo" | "waiting" | "review" | "done" | "attention";

/** The three steps as the checklist shows them, plus how many are done. */
export function checklist(s: VerificationStatus) {
  const call: StepState = s.call_status === "done" ? "done" : s.call_status === "booked" ? "waiting" : "todo";
  const review: StepState = s.has_client_review ? "done" : "todo";
  const identity: StepState =
    s.identity_status === "approved"
      ? "done"
      : s.identity_status === "in_review"
        ? "review"
        : s.identity_status === "needs_attention" || s.identity_status === "rejected"
          ? "attention"
          : "todo";
  const done = [call, review, identity].filter((x) => x === "done").length;
  return { call, review, identity, done, verified: !!s.verified_at };
}

/** "Get verified (1/3)" for the sidebar; nothing once verified. */
export function sidebarLabel(s: VerificationStatus | null | undefined): string | null {
  if (!s) return "Get verified";
  const c = checklist(s);
  return c.verified ? null : `Get verified (${c.done}/3)`;
}

/** The booking page must be a Google appointment booking page (not a calendar share link). */
export function isBookingUrl(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:") return false;
    if (url.hostname === "calendar.app.google") return url.pathname.length > 1;
    return url.hostname === "calendar.google.com" && url.pathname.includes("/appointments/");
  } catch {
    return false;
  }
}
