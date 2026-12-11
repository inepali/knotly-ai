// src/lib/site-traditions.ts — adding a tradition pack to a couple's wedding website
// (wedding-website-cultural-spec.md §1). Pure helpers, no database: which packs a design allows,
// and how a pack's reviewed content merges into the site without duplicating anything.
import type { TemplateTraditions } from "./site-templates";
import type { Section } from "./wedding-site";

/** A pack's live (reviewed) content, as stored in tradition_packs.published_snapshot. */
export type PackSnapshot = {
  name: string;
  description?: string;
  items: {
    kind: "event" | "explainer" | "faq";
    item_key: string;
    title: string;
    body: string;
    dress_code: string | null;
    default_visibility: "everyone" | "invited";
    vendor_categories?: string[];
  }[];
};

/** The packs a couple can add with this design: none, the template's list, or every live pack. */
export function offeredPacks(t: TemplateTraditions, live: string[]): string[] {
  if (t.mode === "none") return [];
  if (t.mode === "any" && t.packs.length === 0) return live;
  return t.packs.filter((k) => live.includes(k));
}

/** Why these packs can't be added, or null if they can. */
export function packChoiceProblem(t: TemplateTraditions, live: string[], chosen: string[], already: string[]): string | null {
  const offered = offeredPacks(t, live);
  if (!offered.length) return "This design doesn't come with traditions.";
  if (!chosen.length) return "Pick a tradition first.";
  if (chosen.some((k) => !offered.includes(k))) return "That tradition isn't available with this design.";
  if (t.mode === "pick_one") {
    if (chosen.length > 1) return "This design is for one tradition. Pick one.";
    const other = already.find((k) => t.packs.includes(k) && k !== chosen[0]);
    if (other) return "You've already added a tradition for this design. To mix traditions, choose a design like Two Strands.";
  }
  return null;
}

export type NewEvent = {
  name: string;
  description: string | null;
  dress_code: string | null;
  visibility: "everyone" | "invited";
  tradition_key: string;
  tradition_item: string;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** An event's name for matching: "Wedding ceremony (Vivaah)" and "wedding ceremony" are the same event. */
export const eventNameKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** An event already on the wedding: from a pack (item) or added by the couple. */
export type ExistingEvent = { item: string | null; name: string };

/** Merge one pack into the site: events the wedding doesn't have yet (the same event from another
 *  tradition, e.g. both packs' Mehndi or Reception, or one the couple added by name, counts as
 *  had), explanations into "Our
 *  traditions" and FAQs into the FAQ section (both matched by title so nothing repeats), and the
 *  sections they need switched on. The couple's own edits are never overwritten. */
export function mergePack(
  sections: Section[],
  packKey: string,
  pack: PackSnapshot,
  existing: ExistingEvent[]
): { sections: Section[]; events: NewEvent[]; added: { events: number; traditions: number; faqs: number } } {
  const events: NewEvent[] = pack.items
    .filter(
      (i) =>
        i.kind === "event" &&
        !existing.some((e) => e.item === i.item_key || eventNameKey(e.name) === eventNameKey(i.title))
    )
    .map((i) => ({
      name: i.title.slice(0, 80),
      description: i.body || null,
      dress_code: i.dress_code || null,
      visibility: i.default_visibility,
      tradition_key: packKey,
      tradition_item: i.item_key,
    }));

  let traditions = 0;
  let faqs = 0;
  const next = sections.map((s): Section => {
    if (s.type === "traditions") {
      const add = pack.items
        .filter((i) => i.kind === "explainer" && !s.items.some((x) => same(x.title, i.title)))
        .map((i) => ({ title: i.title.slice(0, 120), text: i.body.slice(0, 1000) }));
      const items = [...s.items, ...add].slice(0, 20);
      traditions = items.length - s.items.length;
      return { ...s, items, enabled: s.enabled || traditions > 0 };
    }
    if (s.type === "faq") {
      const add = pack.items
        .filter((i) => i.kind === "faq" && !s.items.some((x) => same(x.q, i.title)))
        .map((i) => ({ q: i.title.slice(0, 200), a: i.body.slice(0, 1000) }));
      const items = [...s.items, ...add].slice(0, 20);
      faqs = items.length - s.items.length;
      return { ...s, items, enabled: s.enabled || faqs > 0 };
    }
    if (s.type === "schedule" && events.length) return { ...s, enabled: true };
    return s;
  });
  return { sections: next, events, added: { events: events.length, traditions, faqs } };
}
