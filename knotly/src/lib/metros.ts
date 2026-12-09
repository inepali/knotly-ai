// src/lib/metros.ts — metro areas (metro-areas-spec.md). Admins add, edit and deactivate metros;
// couples and vendors pick one in the "Metro Area" dropdown. The slug never changes once created
// (SEO URLs and three foreign keys use it), and metros are never deleted.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./actions/result";

export type MetroOption = {
  slug: string;
  name: string;
  state: string;
  label: string;
  covers: string[];
  active: boolean;
  sort_order: number;
};

export type MetroRow = MetroOption & {
  lat: number;
  lng: number;
  radius_miles: number;
  center_place_id: string | null;
  updated_at: string | null;
};

const FULL = "slug, name, state, lat, lng, label, covers, active, sort_order, radius_miles, center_place_id, updated_at";

/** The admin's label, or "Charlotte, NC" for a row from before labels existed. */
export const metroLabel = (m: { label?: string | null; name: string; state: string }) =>
  m.label?.trim() || `${m.name}, ${m.state}`;

/** Fill in the new columns for rows read before the metros migration ran. */
function normalize(r: Record<string, unknown>): MetroRow {
  return {
    slug: String(r.slug),
    name: String(r.name),
    state: String(r.state),
    lat: Number(r.lat),
    lng: Number(r.lng),
    label: metroLabel(r as { label?: string; name: string; state: string }),
    covers: Array.isArray(r.covers) ? (r.covers as string[]) : [],
    active: r.active !== false,
    sort_order: typeof r.sort_order === "number" ? r.sort_order : 100,
    radius_miles: typeof r.radius_miles === "number" ? r.radius_miles : 60,
    center_place_id: (r.center_place_id as string | null) ?? null,
    updated_at: (r.updated_at as string | null) ?? null,
  };
}

export const sortMetros = <T extends { sort_order: number; label: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label));

/** Every metro (active or not), sorted. Works before the migration has run. */
export async function loadMetros(sb: Sb): Promise<MetroRow[]> {
  const full = await sb.from("metros").select(FULL);
  if (!full.error) return sortMetros((full.data ?? []).map((r) => normalize(r as Record<string, unknown>)));
  const basic = await sb.from("metros").select("slug, name, state, lat, lng");
  return sortMetros((basic.data ?? []).map((r) => normalize(r as Record<string, unknown>)));
}

/** What a dropdown offers: active metros, plus the one already saved even if it's inactive. */
export function metroChoices<T extends { slug: string; active: boolean }>(all: T[], current?: string | null) {
  return all.filter((m) => m.active || m.slug === current);
}

/** Dropdown options for a form, keeping the saved metro. */
export async function loadMetroOptions(sb: Sb, current?: string | null): Promise<MetroOption[]> {
  return metroChoices(await loadMetros(sb), current).map(
    ({ slug, name, state, label, covers, active, sort_order }) => ({ slug, name, state, label, covers, active, sort_order })
  );
}

/** May this record be saved with this metro? A new pick must be active; the saved one can stay. */
export async function metroPickable(sb: Sb, slug: string, current?: string | null) {
  if (slug === current) return true;
  const { data, error } = await sb.from("metros").select("slug, active").eq("slug", slug).maybeSingle();
  if (error) {
    // Before the migration (no active column): any existing metro is fine.
    const { data: basic } = await sb.from("metros").select("slug").eq("slug", slug).maybeSingle();
    return !!basic;
  }
  return !!data && (data as { active?: boolean }).active !== false;
}

// --- Admin ---------------------------------------------------------------------------------------

/** "Charlotte" + "NC" → "charlotte-nc". */
export const metroSlug = (city: string, state: string) =>
  `${city}-${state}`
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

/** Straight-line miles between two points (haversine). */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const TOO_CLOSE_MILES = 25;

const Slug = z.string().trim().min(2).max(60).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes.");
const PlaceId = z.string().regex(/^[A-Za-z0-9_-]{10,300}$/, "Pick the center city from the list again.");

export const MetroInput = z.object({
  /** Set when editing; absent when adding. */
  existingSlug: Slug.optional(),
  /** Required when adding; on edit, only when the center city changes. */
  centerPlaceId: PlaceId.nullable().optional(),
  placesSession: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).nullable().optional(),
  slug: Slug.optional(),
  label: z.string().trim().min(1, "Add a name for the dropdown.").max(40, "Keep the name to 40 characters."),
  covers: z.array(z.string().trim().min(1).max(40)).max(12, "List up to 12 towns.").default([]),
  radiusMiles: z.number().int().min(10).max(150),
  sortOrder: z.number().int().min(0).max(10_000),
  active: z.boolean(),
});
export type MetroInput = z.input<typeof MetroInput>;

export type CenterPlace = { name: string; state: string; lat: number; lng: number; placeId: string };
export type MetroDeps = {
  /** Server-side Places lookup of the picked center city; never coordinates from the browser. */
  lookupCenter: (placeId: string, session?: string | null) => Promise<CenterPlace | null>;
  /** States in the launch area (active launch_regions codes). */
  launchStates: () => Promise<string[]>;
};

async function audit(admin: Sb, adminId: string, action: string, slug: string, before: unknown, after: unknown) {
  const { error } = await admin.rpc("admin_log", {
    p_admin: adminId,
    p_action: action,
    p_target_type: "metro",
    p_target_id: slug,
    p_reason: null,
    p_before: before ?? null,
    p_after: after ?? null,
    p_approved_by: null,
  });
  if (error) console.error("[metros] admin_log", error.message);
}

const snapshot = (m: MetroRow | null) =>
  m && { label: m.label, covers: m.covers, radius_miles: m.radius_miles, sort_order: m.sort_order, active: m.active, name: m.name, state: m.state, lat: m.lat, lng: m.lng };

/** Add or edit a metro. Returns whether it was saved inactive because it's outside the launch area. */
export async function saveMetro(admin: Sb, adminId: string, input: unknown, deps: MetroDeps) {
  const p = parseInput(MetroInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const all = await loadMetros(admin);
  const before = i.existingSlug ? all.find((m) => m.slug === i.existingSlug) ?? null : null;
  if (i.existingSlug && !before) return fail("That metro doesn't exist any more.");

  let center: CenterPlace | null = null;
  if (i.centerPlaceId && i.centerPlaceId !== before?.center_place_id) {
    center = await deps.lookupCenter(i.centerPlaceId, i.placesSession);
    if (!center) return fail("We couldn't look up that city. Pick it from the list again.");
    if (!/^[A-Z]{2}$/.test(center.state)) return fail("Pick a US city.");
  }
  if (!before && !center) return fail("Pick the metro's center city from the list.");

  const point = center ?? { lat: before!.lat, lng: before!.lng };
  const tooClose = all.find((m) => m.slug !== before?.slug && milesBetween(m, point) < TOO_CLOSE_MILES);
  if (tooClose) return fail(`Too close to ${tooClose.label} (under ${TOO_CLOSE_MILES} mi). Edit that one instead.`);

  const state = center?.state ?? before!.state;
  const outside = !(await deps.launchStates()).includes(state);
  // A new metro outside the launch area is saved switched off; an admin turns it on afterwards (D5).
  const active = outside && !before ? false : i.active;
  const turnedOnOutside = outside && i.active && !active;

  const cols = {
    label: i.label,
    covers: [...new Set(i.covers)],
    radius_miles: i.radiusMiles,
    sort_order: i.sortOrder,
    active,
    updated_by: adminId,
    ...(center && { name: center.name, state: center.state, lat: center.lat, lng: center.lng, center_place_id: center.placeId }),
  };

  if (before) {
    const { error } = await admin.from("metros").update(cols).eq("slug", before.slug);
    if (error) return fail(error.message);
    await audit(admin, adminId, "metro_update", before.slug, snapshot(before), cols);
    return ok({ slug: before.slug, active, outsideLaunchArea: outside, keptOff: turnedOnOutside });
  }

  const slug = i.slug || metroSlug(center!.name, center!.state);
  if (!Slug.safeParse(slug).success) return fail("That slug isn't valid. Use lowercase letters, numbers and dashes.");
  if (all.some((m) => m.slug === slug)) return fail(`The slug ${slug} is already used.`);
  const { error } = await admin.from("metros").insert({ slug, ...cols });
  if (error) return fail(error.message);
  await audit(admin, adminId, "metro_create", slug, null, { slug, ...cols });
  return ok({ slug, active, outsideLaunchArea: outside, keptOff: turnedOnOutside });
}

export const SetMetroActiveInput = z.object({ slug: Slug, active: z.boolean() });

/** Turn a metro on or off. Rows using it keep it; only new picks are affected. */
export async function setMetroActive(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(SetMetroActiveInput, input);
  if (!p.ok) return p;
  const { data: row, error: readError } = await admin.from("metros").select("slug, active").eq("slug", p.data.slug).maybeSingle();
  if (readError) return fail(readError.message);
  if (!row) return fail("That metro doesn't exist.");
  if ((row as { active: boolean }).active === p.data.active) return ok({ slug: p.data.slug, active: p.data.active });
  const { error } = await admin.from("metros").update({ active: p.data.active, updated_by: adminId }).eq("slug", p.data.slug);
  if (error) return fail(error.message);
  await audit(admin, adminId, p.data.active ? "metro_activate" : "metro_deactivate", p.data.slug, { active: !p.data.active }, { active: p.data.active });
  return ok({ slug: p.data.slug, active: p.data.active });
}

/** How many vendors and wedding projects use each metro (for the admin list and the deactivate confirm). */
export async function metroUsage(admin: Sb) {
  const [v, c] = await Promise.all([
    admin.from("vendors").select("metro_slug").not("metro_slug", "is", null),
    admin.from("couple_projects").select("metro_slug").not("metro_slug", "is", null),
  ]);
  const count = (rows: { metro_slug: string }[] | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(r.metro_slug, (m.get(r.metro_slug) ?? 0) + 1);
    return m;
  };
  return { vendors: count(v.data as { metro_slug: string }[] | null), projects: count(c.data as { metro_slug: string }[] | null) };
}
