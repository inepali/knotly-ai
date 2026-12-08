// src/lib/admin/nudges.ts — onboarding nudge emails (admin-dashboard-spec.md §5a, A8).
// Always from Knotly ("Knotly <team@knotly.net>", signed "— The Knotly team"), never from a person.
// Replies go to the support inbox. Pure helpers here; sending lives in the admin actions.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { StepKey } from "./onboarding";

export const NUDGE_FROM = "Knotly <team@knotly.net>";
export const NUDGE_SIGNATURE = "— The Knotly team";
export const NUDGE_BULK_MAX = 50;

export type NudgeTemplate = { subject: string; body: string; cta: string; path: string };

/** One template per step a vendor can be stuck at. Placeholders: {first_name} {business} {next_step} {readiness}. */
export const DEFAULT_TEMPLATES: Partial<Record<StepKey, NudgeTemplate>> = {
  contact: {
    subject: "Confirm your email to finish joining Knotly",
    body: "Hi {first_name},\n\nYou started a Knotly vendor account but haven't confirmed your email yet. It takes a minute, and then your $10 signup credit is ready to use.",
    cta: "Finish signing up",
    path: "/vendor/dashboard/account",
  },
  profile: {
    subject: "Couples are looking for {business}'s story",
    body: "Hi {first_name},\n\nYour Knotly page is {readiness}% ready. Add your business details, a description and a logo or photo so couples know who you are.",
    cta: "Finish your profile",
    path: "/vendor/dashboard/business",
  },
  area: {
    subject: "Where do you work? Set your service area",
    body: "Hi {first_name},\n\nTell Knotly your home city and how far you travel, so we only send you weddings you can take.",
    cta: "Set your service area",
    path: "/vendor/dashboard/business#service-area",
  },
  packages: {
    subject: "Add your first package — couples compare packages first",
    body: "Hi {first_name},\n\nCouples on Knotly compare packages before anything else. Add at least one package with a price so {business} shows up in their comparisons.",
    cta: "Add a package",
    path: "/vendor/dashboard/packages",
  },
  portfolio: {
    subject: "Show couples your work",
    body: "Hi {first_name},\n\nA portfolio of 6 or more photos makes {business}'s page stand out. Upload a few favorites.",
    cta: "Add photos",
    path: "/vendor/dashboard/portfolio",
  },
  knowledge: {
    subject: "Teach your assistant about {business}",
    body: "Hi {first_name},\n\nAdd your website, a PDF or 5 quick FAQs, and your Knotly assistant can answer couples' questions for you, day or night.",
    cta: "Set up your knowledge base",
    path: "/vendor/dashboard/knowledge",
  },
  agent: {
    subject: "Give your assistant a name",
    body: "Hi {first_name},\n\nCouples see \"Talk to …\" on your page. Pick a name for your assistant — it takes ten seconds.",
    cta: "Name your assistant",
    path: "/vendor/dashboard/agent",
  },
  activated: {
    subject: "You're {readiness}% ready for launch",
    body: "Hi {first_name},\n\n{business} is {readiness}% ready for launch. Next: {next_step}.",
    cta: "See what's left",
    path: "/vendor/dashboard",
  },
  verification_started: {
    subject: "Get the Verified badge on Knotly",
    body: "Hi {first_name},\n\nVerified vendors get a badge on their page. It starts with a short owner call — book a time that suits you.",
    cta: "Start verification",
    path: "/vendor/dashboard/account#verification",
  },
  call_done: {
    subject: "Book your 15-minute owner call",
    body: "Hi {first_name},\n\nThe next step to Verified is a 15-minute call with the Knotly team. Pick a time that works for you.",
    cta: "Book your call",
    path: "/vendor/dashboard/account#verification",
  },
  client_review: {
    subject: "One review from a past client gets you closer to Verified",
    body: "Hi {first_name},\n\nAsk a past client for a review on Knotly. One review written by a client completes this step.",
    cta: "Ask a past client",
    path: "/vendor/dashboard/business#reviews",
  },
  identity_approved: {
    subject: "Add your business details to finish verification",
    body: "Hi {first_name},\n\nThe last step to Verified is your business details: legal name, EIN and address, with your IRS letter or state registration.",
    cta: "Add business details",
    path: "/vendor/dashboard/account#verification",
  },
};

export const NUDGE_STEPS = Object.keys(DEFAULT_TEMPLATES) as StepKey[];

/** An owner's edit (app_settings nudge_template:<step>) over the default. Bad JSON → default. */
export function templateFor(step: StepKey, stored?: string | null): NudgeTemplate | null {
  const base = DEFAULT_TEMPLATES[step];
  if (!base) return null;
  if (!stored) return base;
  try {
    const o = JSON.parse(stored) as Partial<NudgeTemplate>;
    return {
      subject: typeof o.subject === "string" && o.subject.trim() ? o.subject : base.subject,
      body: typeof o.body === "string" && o.body.trim() ? o.body : base.body,
      cta: typeof o.cta === "string" && o.cta.trim() ? o.cta : base.cta,
      path: base.path, // links always go to the page that fixes the step
    };
  } catch {
    return base;
  }
}

export type NudgeVars = { firstName: string; business: string; nextStep: string; readiness: number };

export function fill(text: string, v: NudgeVars) {
  return text
    .replaceAll("{first_name}", v.firstName)
    .replaceAll("{business}", v.business)
    .replaceAll("{next_step}", v.nextStep)
    .replaceAll("{readiness}", String(v.readiness));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function firstNameOf(fullName: string | null, business: string | null) {
  const n = fullName?.trim().split(/\s+/)[0];
  return n || business?.trim() || "there";
}

/** Subject, HTML and text of one nudge. No admin's name anywhere. */
export function renderNudge(t: NudgeTemplate, v: NudgeVars, links: { site: string; unsubscribe: string }) {
  const subject = fill(t.subject, v).slice(0, 200);
  const body = fill(t.body, v);
  const url = `${links.site}${t.path}`;
  const paras = body
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const html = `${paras}<p><a href="${esc(url)}" style="display:inline-block;background:#DFB33A;color:#1f1300;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${esc(t.cta)}</a></p><p>${esc(NUDGE_SIGNATURE)}</p><hr style="border:none;border-top:1px solid #eee"><p style="font-size:12px;color:#888">You're getting this because you started a vendor account on Knotly. <a href="${esc(links.unsubscribe)}">Stop onboarding emails</a>. Account and billing emails still arrive.</p>`;
  const text = `${body}\n\n${t.cta}: ${url}\n\n${NUDGE_SIGNATURE}\n\nStop onboarding emails: ${links.unsubscribe}`;
  return { subject, html, text };
}

// Unsubscribe links: /api/unsubscribe/onboarding?u=<user id>&t=<HMAC>. Signed with EMAIL_LINK_SECRET
// (server only). Without the secret, nudges aren't sent (every nudge must carry a working opt-out).
export function unsubscribeToken(userId: string, secret: string) {
  return createHmac("sha256", secret).update(`onboarding-unsub:${userId}`).digest("base64url");
}
export function checkUnsubscribeToken(userId: string, token: string, secret: string) {
  const want = Buffer.from(unsubscribeToken(userId, secret));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Test vendors are never nudged on production. */
export function mayNudge(o: { isTest: boolean; env?: string | undefined }) {
  return !(o.isTest && o.env === "production");
}
