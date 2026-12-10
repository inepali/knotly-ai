// src/lib/legal.ts — facts used by /terms and /privacy. Change them here, and bump TERMS_VERSION
// (src/lib/auth.ts) when the Terms change in a way people must accept again.
// DRAFT: have a lawyer review both documents before relying on them (docs/human-input/ui.md UI-LG1).
export const LEGAL = {
  /** Legal name of the company that runs Knotly. Confirm (e.g. "Knotly LLC"). */
  company: "Knotly",
  site: "knotly.net",
  email: "support@knotly.net",
  state: "North Carolina",
  county: "Mecklenburg County",
  effective: "December 10, 2026",
};

export const LEGAL_LINKS = { terms: "/terms", privacy: "/privacy" };
