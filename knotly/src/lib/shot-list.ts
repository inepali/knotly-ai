// src/lib/shot-list.ts — Photo Shot List (add-on): groups, the starter list, cultural packs and
// pure helpers. No database here, so the rules can be tested on their own.
// Spec: photo-shot-list-spec.md.

export type Priority = "must" | "important" | "nice";
export type Media = "photo" | "video" | "both";

export const PRIORITY: Record<Priority, string> = { must: "Must have", important: "Important", nice: "Nice to have" };
export const MEDIA: Record<Media, string> = { photo: "Photo", video: "Video", both: "Both" };

export type ShotGroup = { key: string; label: string; order: number; pack?: string };

/** Core groups, in day order. First Look shows only when the couple is doing one. */
export const CORE_GROUPS: ShotGroup[] = [
  { key: "getting_ready", label: "Getting Ready", order: 20 },
  { key: "first_look", label: "First Look", order: 30 },
  { key: "ceremony", label: "Ceremony", order: 40 },
  { key: "portraits", label: "Portraits", order: 50 },
  { key: "family_formals", label: "Family Formals", order: 60 },
  { key: "reception", label: "Reception", order: 70 },
  { key: "details", label: "Details", order: 80 },
  { key: "other", label: "Other", order: 90 },
];

type Seed = { key: string; text: string; priority: Priority; media?: Media };
type SeedGroup = { group: string; shots: Seed[] };

/** The starter list. {A} and {B} become the couple's first names when it's applied. */
export const STARTER: SeedGroup[] = [
  {
    group: "getting_ready",
    shots: [
      { key: "a_hair_makeup", text: "{A} getting hair and makeup done", priority: "must" },
      { key: "attire_window", text: "Wedding attire hanging in the window", priority: "must", media: "photo" },
      { key: "a_accessories", text: "{A} putting on jewelry and accessories", priority: "important" },
      { key: "party_helping_a", text: "Wedding party helping {A} get dressed", priority: "must" },
      { key: "b_getting_ready", text: "{B} getting ready", priority: "must" },
    ],
  },
  { group: "first_look", shots: [{ key: "first_look_reaction", text: "{B}'s reaction at the first look", priority: "must" }] },
  {
    group: "ceremony",
    shots: [
      { key: "processional", text: "Processional down the aisle", priority: "must" },
      { key: "aisle_reaction", text: "Partner's reaction at the aisle", priority: "must" },
      { key: "rings", text: "Exchange of rings", priority: "must" },
      { key: "first_kiss", text: "First kiss as a married couple", priority: "must" },
      { key: "recessional", text: "Recessional back down the aisle", priority: "must" },
    ],
  },
  {
    group: "portraits",
    shots: [
      { key: "couple_portraits", text: "Couple romantic portraits", priority: "must" },
      { key: "full_party", text: "Full wedding party group photo", priority: "must", media: "photo" },
      { key: "a_with_side", text: "{A} with their side of the wedding party", priority: "important", media: "photo" },
      { key: "b_with_side", text: "{B} with their side of the wedding party", priority: "important", media: "photo" },
    ],
  },
  {
    group: "family_formals",
    shots: [
      { key: "a_family", text: "{A}'s family", priority: "must", media: "photo" },
      { key: "b_family", text: "{B}'s family", priority: "must", media: "photo" },
    ],
  },
  {
    group: "reception",
    shots: [
      { key: "grand_entrance", text: "Grand entrance", priority: "must" },
      { key: "first_dance", text: "First dance", priority: "must" },
      { key: "parent_dance_a", text: "Parent dance with {A}", priority: "important" },
      { key: "parent_dance_b", text: "Parent dance with {B}", priority: "important" },
      { key: "toasts", text: "Toasts", priority: "must" },
      { key: "cake_cutting", text: "Cake cutting", priority: "must" },
      { key: "bouquet_toss", text: "Bouquet toss", priority: "nice" },
      { key: "dancing_candids", text: "Dancing and celebration candids", priority: "important" },
    ],
  },
  {
    group: "details",
    shots: [
      { key: "rings_closeup", text: "Wedding rings close-up", priority: "must", media: "photo" },
      { key: "bouquet", text: "Bouquet", priority: "must", media: "photo" },
      { key: "invitation_suite", text: "Invitation suite", priority: "important", media: "photo" },
      { key: "centerpieces", text: "Centerpieces and table decor", priority: "important" },
      { key: "cake_details", text: "Cake details", priority: "important", media: "photo" },
    ],
  },
  {
    group: "other",
    shots: [
      { key: "sparkler_exit", text: "Sparkler exit", priority: "must" },
      { key: "getaway_car", text: "Getaway car", priority: "nice" },
    ],
  },
];

export type ShotPack = {
  key: string;
  name: string;
  blurb: string;
  /** Website tradition packs (tradition_packs.key) that suggest this one. */
  sitePacks: string[];
  groups: (ShotGroup & SeedGroup)[];
};

const g = (key: string, label: string, order: number, shots: Seed[]) => ({ key, label, order, group: key, shots });

/** Cultural packs (v1, reviewed copy in code). Each adds its own groups, placed in day order. */
export const PACKS: ShotPack[] = [
  {
    key: "south_asian",
    name: "South Asian",
    blurb: "Haldi, Mehndi, Sangeet, Baraat, the mandap and Vidaai.",
    sitePacks: ["hindu", "sikh", "gujarati"],
    groups: [
      g("haldi", "Haldi", 4, [
        { key: "turmeric", text: "Turmeric paste applied by family", priority: "must" },
        { key: "reactions", text: "{A} and {B}'s reactions", priority: "important" },
        { key: "candids", text: "Candid laughter and mess", priority: "important" },
      ]),
      g("mehndi", "Mehndi", 5, [
        { key: "henna_closeups", text: "Henna close-ups on hands and feet", priority: "must", media: "photo" },
        { key: "hidden_name", text: "Hidden name in the henna", priority: "nice", media: "photo" },
        { key: "family_dancing", text: "Family dancing", priority: "important" },
      ]),
      g("sangeet", "Sangeet", 6, [
        { key: "performances", text: "Family performances", priority: "must" },
        { key: "couple_dance", text: "{A} and {B}'s dance", priority: "must" },
      ]),
      g("baraat", "Baraat", 35, [
        { key: "arrival", text: "{B}'s arrival (horse or car)", priority: "must" },
        { key: "dhol", text: "Dhol and dancing", priority: "must" },
        { key: "milni", text: "Milni: the families greeting", priority: "important" },
      ]),
      g("mandap", "Mandap", 42, [
        { key: "mandap_details", text: "Mandap details", priority: "important", media: "photo" },
        { key: "jaimala", text: "Jaimala exchange", priority: "must" },
        { key: "kanyadaan", text: "Kanyadaan", priority: "must" },
        { key: "pheras", text: "The seven pheras", priority: "must" },
        { key: "sindoor", text: "Sindoor and mangalsutra", priority: "must" },
      ]),
      g("vidaai", "Vidaai", 85, [{ key: "farewell", text: "Farewell with family", priority: "must" }]),
    ],
  },
  {
    key: "nepali",
    name: "Nepali",
    blurb: "Janti arrival, Swayambar, Sindoor and Tika, Sagun and the elders' blessing.",
    sitePacks: [],
    groups: [
      g("janti", "Janti", 36, [{ key: "arrival", text: "Janti (wedding procession) arrives", priority: "must" }]),
      g("nepali_ceremony", "Nepali ceremony", 43, [
        { key: "swayambar", text: "Swayambar garland exchange", priority: "must" },
        { key: "sindoor_tika", text: "Sindoor and tika blessing", priority: "must" },
        { key: "sagun", text: "Sagun offering", priority: "important" },
        { key: "aashirbaad", text: "Elders' aashirbaad (blessing)", priority: "must" },
      ]),
    ],
  },
  {
    key: "chinese",
    name: "Chinese",
    blurb: "Door games, the tea ceremony and the hair-combing ritual.",
    sitePacks: ["chinese"],
    groups: [
      g("door_games", "Door games", 25, [
        { key: "games", text: "Door games", priority: "must" },
        { key: "reactions", text: "The team's reactions", priority: "nice" },
      ]),
      g("tea_ceremony", "Tea ceremony", 44, [
        { key: "tea_elders", text: "Tea served to each set of elders", priority: "must" },
        { key: "red_envelopes", text: "Red envelopes", priority: "important", media: "photo" },
        { key: "hair_combing", text: "Hair-combing ritual", priority: "important" },
        { key: "attire", text: "Qipao / kwa details", priority: "important", media: "photo" },
      ]),
    ],
  },
  {
    key: "jewish",
    name: "Jewish",
    blurb: "Ketubah signing, Bedeken, the chuppah, breaking the glass and the hora.",
    sitePacks: [],
    groups: [
      g("jewish_ceremony", "Jewish ceremony", 41, [
        { key: "ketubah", text: "Ketubah signing", priority: "must" },
        { key: "bedeken", text: "Bedeken (veiling)", priority: "must" },
        { key: "chuppah", text: "Chuppah processional", priority: "must" },
        { key: "glass", text: "Breaking of the glass", priority: "must" },
        { key: "yichud", text: "Yichud exit", priority: "important" },
      ]),
      g("hora", "Hora", 72, [{ key: "chair_lift", text: "Hora (chair lift)", priority: "must" }]),
    ],
  },
  {
    key: "christian",
    name: "Christian / church",
    blurb: "Unity candle, signing the register and the blessing.",
    sitePacks: ["western"],
    groups: [
      g("church", "Church", 43, [
        { key: "unity_candle", text: "Unity candle", priority: "important" },
        { key: "register", text: "Signing the register", priority: "must" },
        { key: "blessing", text: "Blessing at the altar", priority: "important" },
      ]),
    ],
  },
  {
    key: "african",
    name: "African / Black American",
    blurb: "Jumping the broom, libation and family introductions.",
    sitePacks: [],
    groups: [
      g("african_traditions", "Traditions", 46, [
        { key: "broom", text: "Jumping the broom", priority: "must" },
        { key: "libation", text: "Libation ceremony", priority: "important" },
        { key: "introductions", text: "Family introductions", priority: "important" },
      ]),
    ],
  },
  {
    key: "latin",
    name: "Latin American",
    blurb: "Lazo and arras, padrinos portraits and the money dance.",
    sitePacks: [],
    groups: [
      g("latin_ceremony", "Lazo & arras", 47, [
        { key: "lazo_arras", text: "Lazo and arras", priority: "must" },
        { key: "padrinos", text: "Padrinos portraits", priority: "important", media: "photo" },
      ]),
      g("money_dance", "Money dance", 73, [{ key: "dance", text: "Money dance", priority: "important" }]),
    ],
  },
];

export const PACK_KEYS = PACKS.map((p) => p.key);
export const packByKey = (k: string) => PACKS.find((p) => p.key === k) ?? null;

/** Every group in use: core (First Look only when on) plus the groups of packs turned on, in day order. */
export function groupsInUse(opts: { firstLook: boolean; packs: string[] }): ShotGroup[] {
  const core = CORE_GROUPS.filter((c) => c.key !== "first_look" || opts.firstLook);
  const extra = opts.packs.flatMap((k) => (packByKey(k)?.groups ?? []).map((x) => ({ key: x.key, label: x.label, order: x.order, pack: k })));
  return [...core, ...extra].sort((a, b) => a.order - b.order);
}

/** Label for any group key (core or pack), even one not currently in use. */
export function groupLabel(key: string): string {
  return (
    CORE_GROUPS.find((c) => c.key === key)?.label ??
    PACKS.flatMap((p) => p.groups).find((x) => x.key === key)?.label ??
    key.replace(/_/g, " ")
  );
}

/** "Alex & Sam", "Alex and Sam Lee", "Alex + Sam" → ["Alex", "Sam"]. Falls back to Partner 1 / 2. */
export function partnerFirstNames(partnerNames: string | null | undefined): [string, string] {
  const parts = (partnerNames ?? "")
    .split(/\s*(?:&|\+|\band\b|,)\s*/i)
    .map((s) => s.trim().split(/\s+/)[0] ?? "")
    .filter(Boolean);
  return [parts[0] || "Partner 1", parts[1] || "Partner 2"];
}

export const fillNames = (text: string, [a, b]: [string, string]) => text.replace(/\{A\}/g, a).replace(/\{B\}/g, b);

export type SeedRow = {
  template_key: string;
  group_key: string;
  pack_key: string | null;
  description: string;
  priority: Priority;
  media: Media;
  sort: number;
};

/** Rows for the starter list, names filled in. template_key = "core:<key>". */
export function starterRows(names: [string, string]): SeedRow[] {
  let sort = 0;
  return STARTER.flatMap((grp) =>
    grp.shots.map((s) => ({
      template_key: `core:${s.key}`,
      group_key: grp.group,
      pack_key: null,
      description: fillNames(s.text, names),
      priority: s.priority,
      media: s.media ?? "both",
      sort: (sort += 10),
    }))
  );
}

/** Rows for one cultural pack. template_key = "<pack>:<group>:<key>". */
export function packRows(packKey: string, names: [string, string]): SeedRow[] {
  const pack = packByKey(packKey);
  if (!pack) return [];
  let sort = 0;
  return pack.groups.flatMap((grp) =>
    grp.shots.map((s) => ({
      template_key: `${pack.key}:${grp.key}:${s.key}`,
      group_key: grp.key,
      pack_key: pack.key,
      description: fillNames(s.text, names),
      priority: s.priority,
      media: s.media ?? "both",
      sort: (sort += 10),
    }))
  );
}

/** Packs suggested from the couple's website traditions (shown as suggestions, not turned on). */
export function suggestedPacks(siteTraditions: string[]): string[] {
  return PACKS.filter((p) => p.sitePacks.some((k) => siteTraditions.includes(k))).map((p) => p.key);
}

export type Shot = {
  id: string;
  group_key: string;
  pack_key: string | null;
  template_key?: string | null;
  description: string;
  priority: Priority;
  media: Media;
  notes: string | null;
  hidden?: boolean;
  sort: number;
  people: string[];
};

/** What the share link, PDF and vendor card get. */
export type SharedShotList = {
  partner_names: string | null;
  wedding_date: string | null;
  venue: string | null;
  point_person: string | null;
  first_look: boolean;
  packs: string[];
  viewer_media: "photo" | "video" | null;
  updated_at: string | null;
  items: Omit<Shot, "template_key" | "hidden">[];
};

/** Does a shot belong to this vendor's part? Both always does. */
export const forMedia = (s: Pick<Shot, "media">, m: "photo" | "video" | null) => !m || s.media === "both" || s.media === m;

export type ShotFilter = "all" | "must" | "photo" | "video" | "people";

export function applyFilter<T extends Pick<Shot, "priority" | "media" | "people">>(shots: T[], f: ShotFilter): T[] {
  switch (f) {
    case "must":
      return shots.filter((s) => s.priority === "must");
    case "photo":
      return shots.filter((s) => s.media !== "video");
    case "video":
      return shots.filter((s) => s.media !== "photo");
    case "people":
      return shots.filter((s) => s.people.length > 0);
    default:
      return shots;
  }
}

/**
 * Shots grouped in day order. Groups with no shots are dropped. Shots in a group that's no longer in
 * use (its pack was turned off) are left out; hidden shots too, unless asked for.
 */
export function groupShots<T extends Pick<Shot, "group_key" | "sort"> & { hidden?: boolean }>(
  shots: T[],
  groups: ShotGroup[],
  opts: { includeHidden?: boolean; keepEmpty?: boolean } = {}
): { group: ShotGroup; shots: T[] }[] {
  return groups
    .map((group) => ({
      group,
      shots: shots.filter((s) => s.group_key === group.key && (opts.includeHidden || !s.hidden)).sort((a, b) => a.sort - b.sort),
    }))
    .filter((x) => opts.keepEmpty || x.shots.length > 0);
}

export function summary(shots: Pick<Shot, "priority">[]): string {
  const must = shots.filter((s) => s.priority === "must").length;
  return `${shots.length} shot${shots.length === 1 ? "" : "s"} · ${must} must-have`;
}
