// src/lib/legal.ts — facts used by /terms and /privacy. Change them here, and bump TERMS_VERSION
// (src/lib/auth.ts) when the Terms change in a way people must accept again.
// DRAFT: have a lawyer review both documents before relying on them (docs/human-input/ui.md UI-LG1).
export const LEGAL = {
  /** Legal name of the company that runs Knotly (being registered, Dec 2026). */
  company: "Knotly LLC",
  site: "knotly.net",
  email: "support@knotly.net",
  /** Governing law and courts (decided Dec 9, 2026). */
  state: "South Carolina",
  county: "York County",
  effective: "December 10, 2026",
};

export const LEGAL_LINKS = { terms: "/terms", privacy: "/privacy" };
