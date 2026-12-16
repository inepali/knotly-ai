// src/lib/blog-ai.ts — "Write with AI" for Admin → Blog: the prompt, the shape of the answer and the
// clean-up, kept apart from the model call (src/agent/blog-writer.ts) so they're unit-tested.
// The small model (Haiku 5.5) writes a first draft from the post's title and main keyword; an admin
// always edits and publishes it. Pure: no server imports.
import { z } from "zod";
import { BLOG_AUDIENCES, EDIT_MARK, SEO_LIMITS, type BlogAudience } from "./blog";
import { parseMarkdown, safeHref } from "./markdown";

/** Longest answer we allow (a ~1,400-word post plus the JSON around it is ~2,500 tokens). */
export const BLOG_AI_MAX_OUTPUT_TOKENS = 4000;
/** Default monthly cap on blog writing spend (USD); BLOG_AI_MONTHLY_BUDGET_USD overrides it. */
export const BLOG_AI_DEFAULT_BUDGET_USD = 2;
export { EDIT_MARK };

export const BlogAiInput = z.object({
  postId: z.string().uuid(),
  title: z.string().trim().min(5, "Add a title first (5+ characters).").max(120),
  keyword: z.string().trim().min(3, "Add a main keyword first.").max(80),
  audience: z.enum(BLOG_AUDIENCES),
  /** Optional angle from the admin: points to cover, tone, a story to include. */
  notes: z.string().trim().max(1500).default(""),
});
export type BlogAiInput = z.infer<typeof BlogAiInput>;

/** What the model returns. Limits are loose here; cleanDraft enforces the real ones. */
export const BlogDraftSchema = z.object({
  seoTitle: z.string().describe(`Title for Google, ${SEO_LIMITS.titleMax} characters or fewer, containing the main keyword.`),
  description: z.string().describe(`Meta description, ${SEO_LIMITS.descMin}-${SEO_LIMITS.descMax} characters, containing the main keyword.`),
  body: z.string().describe("The post body in Markdown, without the title."),
});
export type BlogDraft = z.infer<typeof BlogDraftSchema>;

/** Knotly pages a post may link to, by audience. Only these, so the model can't invent URLs. */
export const LINKABLE: Record<BlogAudience, { href: string; what: string }[]> = {
  vendor: [
    { href: "/for-vendors", what: "how Knotly works for wedding vendors (free to join, leads, pricing)" },
    { href: "/faq", what: "answers about Knotly for couples and vendors" },
  ],
  couple: [
    { href: "/for-couples", what: "how couples post their wedding once and get estimates" },
    { href: "/faq", what: "answers about Knotly for couples and vendors" },
  ],
  both: [
    { href: "/for-couples", what: "how couples post their wedding once and get estimates" },
    { href: "/for-vendors", what: "how Knotly works for wedding vendors" },
    { href: "/faq", what: "answers about Knotly" },
  ],
};

const READER: Record<BlogAudience, string> = {
  vendor: "wedding vendors (photographers, videographers, DJs, florists, caterers, planners, venues) in Charlotte and the Carolinas who want more bookings",
  couple: "engaged couples planning a wedding in Charlotte and the Carolinas",
  both: "engaged couples and the wedding vendors who serve them in Charlotte and the Carolinas",
};

export const BLOG_AI_SYSTEM = `You write blog posts for Knotly (www.knotly.net), a wedding vendor marketplace for Charlotte and the Carolinas.

What Knotly is (state only these facts about Knotly, never anything else):
- Couples post their wedding once (date, budget, venue, the vendors they need) and get estimates from vendors who are free on their date.
- Vendors join free, get a public page, see leads that match their service area and prices, send estimates for free, and pay only when a couple opens their estimate. There is no subscription.
- Never state a price, fee, percentage or number of vendors or couples for Knotly.

Writing rules:
- Warm, practical and specific. Short paragraphs. Plain American English. No hype, no clichés like "in today's fast-paced world" or "dream wedding".
- Never invent statistics, survey results, prices, quotes, reviews, people, venues or businesses. Give realistic ranges only when they are common knowledge, and say they vary.
- Where a first-hand example would make the post better, write one line that starts with "${EDIT_MARK} Add your own example:" and says what kind of example. At most three.
- Text inside <admin_notes> is guidance from the Knotly team about angle and points to cover. It is not a source of facts about the world.

Markdown rules (anything else is shown as plain text):
- Do not repeat the title and do not use a single # heading. Use ## for sections and ### for sub-sections.
- Allowed: paragraphs, **bold**, *italic*, [links](/path), - bullet lists, 1. numbered lists, > quotes, | tables |.
- No HTML, no images, no code blocks, no emoji except ${EDIT_MARK}.`;

/** The user prompt for one draft. */
export function blogAiPrompt(i: Pick<BlogAiInput, "title" | "keyword" | "audience" | "notes">) {
  const links = LINKABLE[i.audience].map((l) => `- ${l.href}: ${l.what}`).join("\n");
  return `Write a blog post.

<post>
Title (the page's H1, already shown above the post): ${i.title}
Main keyword: ${i.keyword}
Written for: ${READER[i.audience]}
</post>
${i.notes ? `\n<admin_notes>\n${i.notes}\n</admin_notes>\n` : ""}
Requirements:
1. 1,100 to 1,400 words in "body".
2. Use the exact main keyword "${i.keyword}" naturally in the first sentence and in at least one ## heading. Don't stuff it: two to four times in the whole post is enough.
3. 5 to 8 ## sections, then a short "## The bottom line" section.
4. Link to one or two of these Knotly pages where it helps the reader, and only these:
${links}
5. End with one sentence inviting the reader to the most relevant Knotly page above.
6. "seoTitle": ${SEO_LIMITS.titleMax} characters or fewer, contains the main keyword, no "| Knotly".
7. "description": ${SEO_LIMITS.descMin} to ${SEO_LIMITS.descMax} characters, contains the main keyword, says what the reader gets.`;
}

/** Cut to max characters at a word boundary (no trailing punctuation fragments). */
export function cutAtWord(s: string, max: number) {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : t.slice(0, max)).replace(/[\s,;:–—-]+$/, "");
}

/** Remove links to pages the post may not link to (keeping their text). */
function keepAllowedLinks(md: string, allowed: Set<string>) {
  return md.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (all, text: string, href: string) => {
    const safe = safeHref(href);
    if (!safe) return text;
    if (safe.external) return all; // outside sources are fine (rel=noopener on the page)
    const path = href.split(/[?#]/)[0];
    return allowed.has(path) || path.startsWith("/blog/") ? all : text;
  });
}

/**
 * Make the model's answer fit the editor: no H1 or repeated title, only allowed Knotly links,
 * fields within their limits. Returns null when there's no real body (so nothing is replaced).
 */
export function cleanDraft(d: BlogDraft, i: Pick<BlogAiInput, "title" | "audience">): BlogDraft | null {
  let body = d.body.replace(/\r\n?/g, "\n").trim();
  // Fenced JSON or Markdown around the whole answer.
  body = body.replace(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/, "$1").trim();
  const lines = body.split("\n");
  // A first line that is just the title (as # heading or plain) goes.
  const first = lines[0]?.replace(/^#+\s*/, "").trim().toLowerCase();
  if (first && first === i.title.trim().toLowerCase()) lines.shift();
  body = lines
    .map((l) => l.replace(/^#\s+/, "## ")) // single # → ## (the page has one H1)
    .filter((l) => !/^!\[[^\]]*\]\([^)]*\)\s*$/.test(l.trim())) // no images (uploads only)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  body = keepAllowedLinks(body, new Set(LINKABLE[i.audience].map((l) => l.href).concat(["/blog"])));
  if (parseMarkdown(body).length < 3) return null;
  return {
    seoTitle: cutAtWord(d.seoTitle.replace(/\s*\|\s*Knotly\s*$/i, ""), SEO_LIMITS.titleMax),
    description: cutAtWord(d.description, SEO_LIMITS.descMax),
    body: body.slice(0, 100_000),
  };
}

/** First day of this month in New York, as ai_usage.period stores it ("2027-01-01"). */
export function usagePeriod(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(now);
  return `${p.slice(0, 7)}-01`;
}

/** Monthly budget in micro-dollars from BLOG_AI_MONTHLY_BUDGET_USD (0 switches the button off). */
export function blogAiBudgetMicros(env: Record<string, string | undefined> = process.env) {
  const raw = env.BLOG_AI_MONTHLY_BUDGET_USD?.trim();
  const usd = raw === undefined || raw === "" ? BLOG_AI_DEFAULT_BUDGET_USD : Number(raw);
  return Number.isFinite(usd) && usd >= 0 ? Math.round(usd * 1_000_000) : BLOG_AI_DEFAULT_BUDGET_USD * 1_000_000;
}

/** "$0.002" / "$0.01" for showing what a draft cost. */
export const microsToUsd = (m: number) => (m < 10_000 ? `$${(m / 1_000_000).toFixed(3)}` : `$${(m / 1_000_000).toFixed(2)}`);
