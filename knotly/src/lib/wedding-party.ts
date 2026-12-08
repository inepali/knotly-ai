// src/lib/wedding-party.ts — Wedding Party constants and helpers, safe for client components.
// Positions and side labels follow the knotly.love/wedding-party reference.
import { sideNames } from "@/lib/guests";

export const PARTY_POSITIONS = [
  "Maid of Honor",
  "Matron of Honor",
  "Best Man",
  "Bridesmaid",
  "Groomsman",
  "Flower Girl",
  "Ring Bearer",
  "Usher",
] as const;
export type PartyPosition = (typeof PARTY_POSITIONS)[number];

/** The honor positions get the highlighted badge. */
export const HONOR_POSITIONS: ReadonlySet<string> = new Set(["Maid of Honor", "Matron of Honor", "Best Man"]);

export const PARTY_SIDES = ["a", "b", "both"] as const;
export type PartySide = (typeof PARTY_SIDES)[number];

export const PARTY_LIMIT = 50;

export type PartyMember = {
  id: string;
  name: string;
  side: PartySide;
  position: PartyPosition | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  sort: number;
};

/**
 * "Emma's Side" / "Jake's Side" / "Both" from the couple's names (side a/b, as on the Guest
 * List). Without names, the reference labels: "Bride's Side" / "Groom's Side".
 */
export function partySideLabels(partnerNames: string | null | undefined): Record<PartySide, string> {
  const n = sideNames(partnerNames);
  return {
    a: n.a === "Partner A" ? "Bride's Side" : `${n.a}'s Side`,
    b: n.b === "Partner B" ? "Groom's Side" : `${n.b}'s Side`,
    both: "Both",
  };
}

/** Honor positions first, then by position order, then the couple's own order. */
export function sortMembers<T extends Pick<PartyMember, "position" | "sort" | "name">>(members: T[]): T[] {
  const rank = (p: string | null) => (p ? PARTY_POSITIONS.indexOf(p as PartyPosition) : PARTY_POSITIONS.length);
  return [...members].sort((x, y) => rank(x.position) - rank(y.position) || x.sort - y.sort || x.name.localeCompare(y.name));
}

/** A mailto: link to everyone in the party with an email, with the list in the body. */
export function partyMailto(members: PartyMember[], labels: Record<PartySide, string>, partnerNames: string | null): string | null {
  const to = [...new Set(members.map((m) => m.email?.trim()).filter((e): e is string => !!e))];
  if (!members.length) return null;
  const lines = PARTY_SIDES.flatMap((side) => {
    const group = sortMembers(members.filter((m) => m.side === side));
    if (!group.length) return [];
    return [
      side === "both" ? "Both sides" : labels[side],
      ...group.map((m) => `- ${m.name}${m.position ? ` (${m.position})` : ""}${m.phone ? ` · ${m.phone}` : ""}${m.email ? ` · ${m.email}` : ""}`),
      "",
    ];
  });
  const subject = partnerNames ? `${partnerNames} · Our wedding party` : "Our wedding party";
  const body = ["Here's our wedding party:", "", ...lines].join("\n");
  return `mailto:${to.map(encodeURIComponent).join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
