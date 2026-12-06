// src/lib/readiness.ts — "You're N% ready for launch" on the vendor dashboard (phased-launch-spec.md
// §7a, D13). Pure, so it's easy to test; the Leads page loads the facts. Weights add up to 100 and
// live here only, so they're easy to change.

export type ReadinessFacts = {
  businessName: string | null;
  category: string | null;
  metro: string | null;
  bio: string | null;
  hasAvatar: boolean;
  homeCitySet: boolean;
  packages: number;
  portfolioImages: number;
  knowledgeReady: number; // website / PDF / social sources read
  faqs: number;
  agentNamed: boolean;
  contactVerified: boolean;
  verificationStarted: boolean; // owner call booked, details submitted, or already Verified
  /** Based outside NC/SC: verification is required before they can answer couples. */
  outsideLaunchArea: boolean;
};

export type ReadinessItem = { key: string; label: string; done: boolean; weight: number; href: string; hint: string };

export const MIN_BIO_CHARS = 100;
export const MIN_PORTFOLIO = 6;
export const MIN_FAQS = 5;

export function readinessItems(f: ReadinessFacts): ReadinessItem[] {
  return [
    {
      key: "profile",
      label: "Business profile",
      weight: 15,
      href: "/vendor/dashboard/business",
      hint: `Name, category, city, a description of ${MIN_BIO_CHARS}+ characters and a photo or logo.`,
      done: !!f.businessName && !!f.category && !!f.metro && (f.bio?.trim().length ?? 0) >= MIN_BIO_CHARS && f.hasAvatar,
    },
    { key: "area", label: "Service area", weight: 10, href: "/vendor/dashboard/business#service-area", hint: "Your home city and how far you travel.", done: f.homeCitySet },
    { key: "packages", label: "Packages", weight: 20, href: "/vendor/dashboard/packages", hint: "At least one package with a price.", done: f.packages >= 1 },
    { key: "portfolio", label: "Portfolio", weight: 15, href: "/vendor/dashboard/portfolio", hint: `At least ${MIN_PORTFOLIO} photos.`, done: f.portfolioImages >= MIN_PORTFOLIO },
    {
      key: "knowledge",
      label: "Knowledge base",
      weight: 15,
      href: "/vendor/dashboard/knowledge",
      hint: `Your website or a PDF read by your assistant, or ${MIN_FAQS} FAQs.`,
      done: f.knowledgeReady >= 1 || f.faqs >= MIN_FAQS,
    },
    { key: "agent", label: "Name your assistant", weight: 5, href: "/vendor/dashboard/agent", hint: "Couples see it on your page (\"Talk to Maya\").", done: f.agentNamed },
    { key: "contact", label: "Contact verified", weight: 5, href: "/vendor/dashboard/account", hint: "Confirm your email or phone with a code.", done: f.contactVerified },
    {
      key: "verified",
      label: f.outsideLaunchArea ? "Get Verified (required to answer leads)" : "Get Verified",
      weight: 15,
      href: "/vendor/dashboard/account#verification",
      hint: f.outsideLaunchArea
        ? "You're based outside NC/SC, so we confirm your Carolinas work before you can answer couples."
        : "A short owner call and your business details earn the Verified badge.",
      done: f.verificationStarted,
    },
  ];
}

export function readinessPercent(items: ReadinessItem[]) {
  const total = items.reduce((n, i) => n + i.weight, 0);
  const done = items.filter((i) => i.done).reduce((n, i) => n + i.weight, 0);
  return total ? Math.round((done / total) * 100) : 0;
}
