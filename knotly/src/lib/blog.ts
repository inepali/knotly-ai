// src/lib/blog.ts — the Knotly blog's shared rules (admin-blog-spec.md): what "live" means, slugs,
// the editor's SEO checks, and New York time for scheduling. No database or secrets here, so the
// admin editor (browser) and the public pages (server) use the same code.
import { z } from "zod";
import { droppedImages, headings, images, links, parseMarkdown, plainText, wordCount, type Block } from "./markdown";

export const BLOG_AUDIENCES = ["vendor", "couple", "both"] as const;
export type BlogAudience = (typeof BLOG_AUDIENCES)[number];
export const BLOG_STATUSES = ["draft", "published", "archived"] as const;
export type BlogStatus = (typeof BLOG_STATUSES)[number];

export const AUDIENCE_LABELS: Record<BlogAudience, string> = { vendor: "For vendors", couple: "For couples", both: "Couples & vendors" };

export const DEFAULT_AUTHOR = "Knotly Team";
export const BLOG_TZ = "America/New_York";
/** Posts per page on /blog. */
export const BLOG_PAGE_SIZE = 12;

export type BlogPost = {
  id: string;
  slug: string;
  title: string;
  seo_title: string | null;
  description: string;
  primary_keyword: string | null;
  audience: BlogAudience;
  body_md: string;
  cover_path: string | null;
  cover_alt: string | null;
  status: BlogStatus;
  publish_at: string | null;
  first_published_at: string | null;
  modified_at: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
};

export const POST_COLS =
  "id, slug, title, seo_title, description, primary_keyword, audience, body_md, cover_path, cover_alt, status, publish_at, first_published_at, modified_at, author_name, created_at, updated_at";

type Timing = Pick<BlogPost, "status" | "publish_at">;

/** Live = published and its time has come. The one rule the page, index and sitemap all use. */
export const isLivePost = (p: Timing, now = new Date()) => p.status === "published" && !!p.publish_at && new Date(p.publish_at) <= now;

/** What the admin table shows. */
export function postStatus(p: Timing, now = new Date()): "draft" | "scheduled" | "live" | "archived" {
  if (p.status === "archived") return "archived";
  if (p.status === "draft") return "draft";
  return isLivePost(p, now) ? "live" : "scheduled";
}

/** Has it ever been live? (Then a slug change leaves a redirect, and only an owner may delete it.) */
export const wasEverLive = (p: Pick<BlogPost, "first_published_at">, now = new Date()) => !!p.first_published_at && new Date(p.first_published_at) <= now;

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SLUG_MAX = 80;

/** "How Much Does a Photographer Cost?" → "how-much-does-a-photographer-cost". */
export function slugify(title: string) {
  const s = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (s.length <= SLUG_MAX) return s || "post";
  const cut = s.slice(0, SLUG_MAX);
  return cut.includes("-") ? cut.slice(0, cut.lastIndexOf("-")) : cut;
}

/** Page path of a post. */
export const postPath = (slug: string) => `/blog/${slug}`;

/** The <title>: "{title} | Knotly" when it fits in 60 characters, otherwise just the title. */
export function postTitleTag(p: Pick<BlogPost, "title" | "seo_title">, site = "Knotly") {
  const t = (p.seo_title?.trim() || p.title).trim();
  const withSite = `${t} | ${site}`;
  return withSite.length <= 60 ? withSite : t;
}

// ---- New York time (scheduling) --------------------------------------------------------------

function nyParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: BLOG_TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const get = (t: string) => Number(f.formatToParts(d).find((x) => x.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

/** "2027-01-04T08:00" in New York → an ISO instant. null if it isn't a valid date and time. */
export function nyLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  if (Number.isNaN(wanted) || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  // Guess, see what New York's clock says then, correct by the difference (twice for DST edges).
  let t = wanted;
  for (let k = 0; k < 2; k++) {
    const p = nyParts(new Date(t));
    t += wanted - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return new Date(t).toISOString();
}

/** An instant → "2027-01-04T08:00" on New York's clock (for <input type="datetime-local">). */
export function isoToNyLocal(iso: string): string {
  const p = nyParts(new Date(iso));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.min)}`;
}

/** "January 4, 2027" in New York. */
export const blogDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: BLOG_TZ });

/** "Jan 4, 2027, 8:00 AM ET" for the admin. */
export const blogDateTime = (iso: string) =>
  `${new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: BLOG_TZ })} ET`;

// ---- SEO checks (editor) ---------------------------------------------------------------------

export type SeoCheck = { id: string; label: string; ok: boolean; hint?: string };

/** Lowercase, punctuation to spaces, single spaces: "Wedding  DJ's cost!" → "wedding djs cost". */
const norm = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/**
 * The keyword field may hold several keywords separated by commas: the first is the main keyword
 * (the one the checks look for), the rest are supporting keywords.
 */
export function splitKeywords(field: string | null | undefined) {
  const all = (field ?? "")
    .split(/[,;\n]/)
    .map((k) => k.trim())
    .filter(Boolean);
  return { main: all[0] ?? "", supporting: all.slice(1) };
}

/** Does the text contain the keyword as whole words (case and punctuation ignored)? */
export function hasKeyword(text: string, keyword: string) {
  const k = norm(keyword).trim();
  return !!k && norm(text).includes(` ${k} `);
}

/** Marks a spot where the admin should add a real example (Write with AI leaves these). */
export const EDIT_MARK = "✏️";

export const SEO_LIMITS = { titleMax: 60, descMin: 120, descMax: 155, firstWords: 100, minWords: 800 } as const;

export type SeoInput = {
  title: string;
  seo_title?: string | null;
  description: string;
  primary_keyword?: string | null;
  body_md: string;
  slug: string;
  cover_path?: string | null;
  cover_alt?: string | null;
};

/**
 * The editor's checklist (admin-blog-spec.md §4). Warnings only: nothing here blocks a publish.
 * Pass parsed blocks if you already have them.
 */
export function seoChecks(p: SeoInput, blocks: Block[] = parseMarkdown(p.body_md)): SeoCheck[] {
  const kw = splitKeywords(p.primary_keyword).main;
  const title = (p.seo_title?.trim() || p.title).trim();
  const desc = p.description.trim();
  const text = plainText(blocks);
  const words = wordCount(text);
  const first = (text.match(/[A-Za-z0-9À-ɏ']+/g) ?? []).slice(0, SEO_LIMITS.firstWords).join(" ");
  const h2s = headings(blocks, 2);
  const internal = links(blocks).filter((l) => !l.external && !l.href.startsWith("#") && !l.href.startsWith("mailto:"));
  const imgs = images(blocks);
  const dropped = droppedImages(p.body_md);
  const L = SEO_LIMITS;

  const checks: SeoCheck[] = [
    {
      id: "keyword",
      label: kw ? `Main keyword: “${kw}”` : "A main keyword is set",
      ok: !!kw,
      hint: "Pick one from the keyword sheet. Put the main keyword first; others after a comma are supporting.",
    },
    { id: "title_length", label: `Title is ${L.titleMax} characters or fewer`, ok: title.length > 0 && title.length <= L.titleMax, hint: `${title.length} now. Use the SEO title to shorten it.` },
    { id: "title_keyword", label: "Title contains the keyword", ok: !!kw && hasKeyword(title, kw) },
    {
      id: "desc_length",
      label: `Description is ${L.descMin}–${L.descMax} characters`,
      ok: desc.length >= L.descMin && desc.length <= L.descMax,
      hint: `${desc.length} now.`,
    },
    { id: "desc_keyword", label: "Description contains the keyword", ok: !!kw && hasKeyword(desc, kw) },
    { id: "intro_keyword", label: `Keyword in the first ${L.firstWords} words`, ok: !!kw && hasKeyword(first, kw) },
    { id: "h2_keyword", label: "Keyword in at least one ## heading", ok: !!kw && h2s.some((h) => hasKeyword(h.text, kw)) },
    {
      id: "internal_link",
      label: "Links to another Knotly page",
      ok: internal.length > 0,
      hint: "For example /for-vendors, a /wedding-vendors page or another post.",
    },
    {
      id: "image_alt",
      label: "Every image has alt text",
      ok: imgs.every((i) => i.alt.length > 0) && dropped.length === 0,
      hint: dropped.length ? "Some images aren't uploads and won't show: use Insert image." : "Describe what the photo shows.",
    },
    { id: "cover_alt", label: "Cover image has alt text", ok: !p.cover_path || !!p.cover_alt?.trim() },
    { id: "length", label: `${L.minWords}+ words`, ok: words >= L.minWords, hint: `${words} now.` },
    { id: "slug", label: `Address is short and clean (${SLUG_MAX} characters max)`, ok: SLUG_RE.test(p.slug) && p.slug.length <= SLUG_MAX },
    {
      id: "edit_notes",
      label: `No ${EDIT_MARK} notes left in the post`,
      ok: !p.body_md.includes(EDIT_MARK),
      hint: `Replace each "${EDIT_MARK} Add your own example" line with a real story, or delete it.`,
    },
  ];
  return checks;
}

// ---- input ---------------------------------------------------------------------------------

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max + 1} characters.`)
    .nullish()
    .transform((v) => (v ? v : null));

export const CoverPath = z.string().regex(/^blog\/[0-9a-f-]{36}\/[A-Za-z0-9-]{1,100}\.(webp|jpg)$/, "Upload the cover again.");

/** What the editor saves (a draft or a live post). */
export const SavePostInput = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, "Add a title.").max(120, "Keep the title under 121 characters."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .max(SLUG_MAX, `Keep the address under ${SLUG_MAX + 1} characters.`)
    .regex(SLUG_RE, "Use lowercase letters, numbers and single hyphens."),
  seoTitle: optText(70),
  description: z.string().trim().max(200, "Keep the description under 201 characters.").default(""),
  primaryKeyword: optText(80),
  audience: z.enum(BLOG_AUDIENCES),
  bodyMd: z.string().max(100_000, "That post is too long (100,000 characters max).").default(""),
  coverPath: CoverPath.nullish().transform((v) => v ?? null),
  coverAlt: optText(200),
  authorName: z.string().trim().min(1, "Add an author name.").max(80).default(DEFAULT_AUTHOR),
  /** On a live post: also move its "Updated" date. */
  meaningfulUpdate: z.boolean().default(false),
});
export type SavePostInput = z.input<typeof SavePostInput>;

/** Words of a post for listings (first paragraph if there's no description). */
export function excerpt(p: Pick<BlogPost, "description" | "body_md">, max = 180) {
  const src = p.description.trim() || plainText(parseMarkdown(p.body_md)).split("\n").find((l) => l.trim().length > 40) || "";
  if (src.length <= max) return src;
  const cut = src.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "")}…`;
}
