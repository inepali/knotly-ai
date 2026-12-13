// src/lib/home-promos.ts — homepage announcements, promotions and specials (home-promos-spec.md).
// Admins add, edit, switch on/off and delete them; the home page shows the ones that are on and
// inside their start/end window, between the header and the hero.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./actions/result";
import { fillFounderTokens, loadFounderSpots, usesFounderTokens, type FounderSpots } from "./founders";

export const PROMO_TEMPLATES = ["bar", "spotlight", "cards", "big_number"] as const;
export const PROMO_KINDS = ["announcement", "promotion", "special"] as const;
export type PromoTemplate = (typeof PROMO_TEMPLATES)[number];
export type PromoKind = (typeof PROMO_KINDS)[number];

export const TEMPLATE_LABELS: Record<PromoTemplate, string> = {
  bar: "A · Slim bar",
  spotlight: "B · Spotlight (code + countdown)",
  cards: "C · Card strip",
  big_number: "D · Big number",
};
export const KIND_LABELS: Record<PromoKind, string> = { announcement: "Announcement", promotion: "Promotion", special: "Special" };

/** At most this many blocks on the home page; a card strip counts as one block. */
export const MAX_BLOCKS = 3;
/** At most this many cards in one strip. */
export const MAX_CARDS = 3;

export type HomePromo = {
  id: string;
  template: PromoTemplate;
  kind: PromoKind;
  badge: string | null;
  headline: string;
  body: string | null;
  big_value: string | null;
  promo_code: string | null;
  cta_label: string | null;
  cta_href: string | null;
  starts_at: string | null;
  ends_at: string | null;
  show_countdown: boolean;
  dismissible: boolean;
  active: boolean;
  sort_order: number;
  updated_at: string | null;
};

const COLS =
  "id, template, kind, badge, headline, body, big_value, promo_code, cta_label, cta_href, starts_at, ends_at, show_countdown, dismissible, active, sort_order, updated_at";

/** Is it on, and inside its window right now? */
export const isLive = (p: Pick<HomePromo, "active" | "starts_at" | "ends_at">, now = new Date()) =>
  p.active && (!p.starts_at || new Date(p.starts_at) <= now) && (!p.ends_at || new Date(p.ends_at) > now);

/** Status shown in the admin table. */
export function promoStatus(p: Pick<HomePromo, "active" | "starts_at" | "ends_at">, now = new Date()) {
  if (!p.active) return "off" as const;
  if (p.starts_at && new Date(p.starts_at) > now) return "scheduled" as const;
  if (p.ends_at && new Date(p.ends_at) <= now) return "ended" as const;
  return "live" as const;
}

export type PromoBlock = { kind: "single"; promo: HomePromo } | { kind: "cards"; promos: HomePromo[] };

/**
 * Turn the live promos (already sorted) into page blocks: every "cards" promo joins one strip,
 * placed where the first card sits; the rest are one block each. Capped at MAX_BLOCKS.
 */
export function toBlocks(live: HomePromo[]): PromoBlock[] {
  const blocks: PromoBlock[] = [];
  let strip: { kind: "cards"; promos: HomePromo[] } | null = null;
  for (const p of live) {
    if (p.template === "cards") {
      if (!strip) {
        strip = { kind: "cards", promos: [] };
        blocks.push(strip);
      }
      if (strip.promos.length < MAX_CARDS) strip.promos.push(p);
    } else blocks.push({ kind: "single", promo: p });
  }
  return blocks.slice(0, MAX_BLOCKS);
}

export const sortPromos = <T extends { sort_order: number; updated_at: string | null }>(rows: T[]) =>
  [...rows].sort((a, b) => a.sort_order - b.sort_order || (b.updated_at ?? "").localeCompare(a.updated_at ?? ""));

/** Every promo, for the admin page. */
export async function loadPromos(sb: Sb): Promise<HomePromo[]> {
  const { data, error } = await sb.from("home_promos").select(COLS);
  if (error) return []; // table not migrated yet
  return sortPromos((data ?? []) as HomePromo[]);
}

const promoUsesFounderTokens = (p: HomePromo) => usesFounderTokens(p.badge, p.headline, p.body, p.cta_label);

/**
 * Fill {founder_spots_left} / {founder_limit} in promos that use them. Those promos are dropped when
 * the count can't be read or no spots are left, so a sold-out offer never shows.
 */
export function applyFounderTokens(promos: HomePromo[], spots: FounderSpots | null): HomePromo[] {
  return promos.flatMap((p) => {
    if (!promoUsesFounderTokens(p)) return [p];
    if (!spots || spots.left <= 0) return [];
    return [
      {
        ...p,
        badge: fillFounderTokens(p.badge, spots),
        headline: fillFounderTokens(p.headline, spots),
        body: fillFounderTokens(p.body, spots),
        cta_label: fillFounderTokens(p.cta_label, spots),
      },
    ];
  });
}

/** What the home page draws. Never throws: no promos is a fine home page. */
export async function loadHomeBlocks(sb: Sb, now = new Date()): Promise<PromoBlock[]> {
  try {
    const { data, error } = await sb.from("home_promos").select(COLS).eq("active", true);
    if (error) return [];
    const live = sortPromos(((data ?? []) as HomePromo[]).filter((p) => isLive(p, now)));
    const spots = live.some(promoUsesFounderTokens) ? await loadFounderSpots(sb) : null;
    return toBlocks(applyFounderTokens(live, spots));
  } catch {
    return [];
  }
}

// ---- Admin writes --------------------------------------------------------------------------------

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max + 1} characters.`)
    .nullish()
    .transform((v) => (v ? v : null));

const optDate = z
  .string()
  .trim()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "That date isn't valid." });
      return z.NEVER;
    }
    return d.toISOString();
  });

export const PromoInput = z
  .object({
    id: z.string().uuid().optional(),
    template: z.enum(PROMO_TEMPLATES),
    kind: z.enum(PROMO_KINDS),
    badge: optText(40),
    headline: z.string().trim().min(1, "Add a headline.").max(90, "Keep the headline under 91 characters."),
    body: optText(220),
    bigValue: optText(10),
    promoCode: optText(24).refine((v) => !v || /^[A-Za-z0-9_-]+$/.test(v), "Codes use letters, numbers, - and _ only."),
    ctaLabel: optText(30),
    ctaHref: optText(300).refine(
      (v) => !v || /^\/(?![/\\])/.test(v) || /^https:\/\/[^\s]+$/.test(v),
      "Links start with / (a Knotly page) or https://."
    ),
    startsAt: optDate,
    endsAt: optDate,
    showCountdown: z.boolean().default(false),
    dismissible: z.boolean().default(false),
    active: z.boolean().default(false),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(100),
  })
  .superRefine((v, ctx) => {
    if (!!v.ctaLabel !== !!v.ctaHref) ctx.addIssue({ code: "custom", path: ["ctaHref"], message: "A button needs both a label and a link." });
    if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "End must be after start." });
    if (v.showCountdown && !v.endsAt) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "A countdown needs an end date." });
    if (v.template === "big_number" && !v.bigValue) ctx.addIssue({ code: "custom", path: ["bigValue"], message: "Template D needs the big number." });
  });
export type PromoInput = z.input<typeof PromoInput>;

async function audit(admin: Sb, adminId: string, action: string, id: string, before: unknown, after: unknown) {
  const { error } = await admin.rpc("admin_log", {
    p_admin: adminId,
    p_action: action,
    p_target_type: "home_promo",
    p_target_id: id,
    p_reason: null,
    p_before: before ?? null,
    p_after: after ?? null,
    p_approved_by: null,
  });
  if (error) console.error("[home-promos] admin_log", error.message);
}

export async function savePromo(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(PromoInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const row = {
    template: i.template,
    kind: i.kind,
    badge: i.badge,
    headline: i.headline,
    body: i.body,
    // Only the templates that draw a field keep it, so switching template leaves no stray data.
    big_value: i.template === "big_number" ? i.bigValue : null,
    promo_code: i.template === "spotlight" ? i.promoCode : null,
    cta_label: i.ctaLabel,
    cta_href: i.ctaHref,
    starts_at: i.startsAt,
    ends_at: i.endsAt,
    show_countdown: i.template === "spotlight" && i.showCountdown,
    dismissible: i.template === "bar" && i.dismissible,
    active: i.active,
    sort_order: i.sortOrder,
    updated_by: adminId,
  };
  if (i.id) {
    const { data: before } = await admin.from("home_promos").select(COLS).eq("id", i.id).maybeSingle();
    if (!before) return fail("That promo doesn't exist anymore.");
    const { error } = await admin.from("home_promos").update(row).eq("id", i.id);
    if (error) return fail(error.message);
    await audit(admin, adminId, "home_promo_update", i.id, before, row);
    return ok({ id: i.id });
  }
  const { data, error } = await admin.from("home_promos").insert(row).select("id").single();
  if (error || !data) return fail(error?.message ?? "Couldn't save the promo.");
  const id = (data as { id: string }).id;
  await audit(admin, adminId, "home_promo_create", id, null, row);
  return ok({ id });
}

const IdInput = z.object({ id: z.string().uuid() });

export async function setPromoActive(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(IdInput.extend({ active: z.boolean() }), input);
  if (!p.ok) return p;
  const { error, count } = await admin.from("home_promos").update({ active: p.data.active, updated_by: adminId }, { count: "exact" }).eq("id", p.data.id);
  if (error) return fail(error.message);
  if (!count) return fail("That promo doesn't exist anymore.");
  await audit(admin, adminId, p.data.active ? "home_promo_on" : "home_promo_off", p.data.id, { active: !p.data.active }, { active: p.data.active });
  return ok({ id: p.data.id });
}

export async function deletePromo(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(IdInput, input);
  if (!p.ok) return p;
  const { data: before } = await admin.from("home_promos").select(COLS).eq("id", p.data.id).maybeSingle();
  if (!before) return fail("That promo doesn't exist anymore.");
  const { error } = await admin.from("home_promos").delete().eq("id", p.data.id);
  if (error) return fail(error.message);
  await audit(admin, adminId, "home_promo_delete", p.data.id, before, null);
  return ok({ id: p.data.id });
}
