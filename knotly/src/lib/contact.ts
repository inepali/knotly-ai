// src/lib/contact.ts — what the public /contact page shows. Leave a value null to hide its row.
// Phone and support hours are business decisions: fill them in once Knotly has them
// (docs/human-input/contact.md).
export const CONTACT = {
  email: "support@knotly.net",
  phone: null as string | null, // e.g. "+1 (704) 555-0100"
  office: "Charlotte, NC",
  /** One line per row, e.g. ["Monday – Friday", "9:00 AM – 6:00 PM ET"]. */
  hours: null as string[] | null,
};

export const CONTACT_TYPES = [
  { value: "couple", label: "Planning my wedding" },
  { value: "vendor", label: "Vendor account" },
  { value: "billing", label: "Billing & credits" },
  { value: "partnership", label: "Partnership" },
  { value: "press", label: "Press" },
  { value: "other", label: "Something else" },
] as const;

export type ContactType = (typeof CONTACT_TYPES)[number]["value"];
