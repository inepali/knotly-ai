// src/lib/actions/posting.ts — "Post to vendors": match vendors in SQL, then ask them in
// waves so tokens are only spent on vendors whose estimates the couple can actually see.
//
//   postProject            validate, stamp posted_at, queue matched vendors, start the first wave
//   requestMoreEstimates   "Get 5 more estimates" for one category
//   advanceWaves           re-match short categories, then ask the next queued vendors until each hits its cap
//   estimateProgress       per-category counts for the Estimates page
//
// Reads and ownership checks use the couple's client (RLS). Creating other people's threads
// and messages needs the service role, so the fan-out uses supabaseAdmin after ownership is proven.
import { z } from "zod";
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { runVendorAgent } from "@/agent/vendor/responder";
import { notify } from "@/lib/email";
import { sendWalletAlert } from "@/lib/wallet-alerts";
import { Category } from "@/agent/shared";
import { categoryLabel } from "@/lib/categories";
import { waveSize, weightedShuffle } from "@/lib/matching";
import { getProject, locationMissing } from "./wedding";
import { fail, ok, parseInput, type Sb } from "./result";
import { usdWhole as usd } from "@/lib/format";

export const MORE_ESTIMATES_STEP = 5;
export const MAX_ESTIMATE_CAP = 50;
const MAX_ROUNDS = 8; // safety stop for one advanceWaves call

export const RequestMoreEstimatesInput = z.object({ category: Category });
export type RequestMoreEstimatesInput = z.input<typeof RequestMoreEstimatesInput>;

type ProjectRow = {
  id: string;
  wedding_date: string | null;
  metro_slug: string | null;
  guest_count: number | null;
  budget_total: number | null;
  style: string | null;
  love_story?: string | null;
  project_details?: string | null;
  posted_at: string | null;
};

type NeedRow = { category: string; budget: number | null; estimate_cap: number; service_hours?: number | null };

type PostThread = {
  id: string;
  vendor_id?: string;
  status: string;
  queue_rank: number | null;
  /** The category this post was sent for (kept if the vendor later changes theirs). */
  category?: string | null;
  vendors: { category: string } | null;
  quotes: { id: string }[];
};

const metroName = (slug: string) =>
  slug
    .replace(/-([a-z]{2})$/, (_, st: string) => `, ${st.toUpperCase()}`)
    .replace(/(^|[s-])([a-z])/g, (_, a: string, b: string) => a.replace("-", " ") + b.toUpperCase());

/** The plain-language summary vendors (and their agent) read. No AI involved. */
export function projectPostBody(p: ProjectRow, need: NeedRow) {
  const when = p.wedding_date
    ? new Date(`${p.wedding_date}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "long" })
    : "a date to be set";
  const budget = need.budget ?? p.budget_total;
  return [
    `A couple is planning a wedding on ${when}${p.metro_slug ? ` near ${metroName(p.metro_slug)}` : ""}` +
      `${p.guest_count ? ` for about ${p.guest_count} guests` : ""}${p.style ? ` (style: ${p.style})` : ""}.`,
    `They're looking for a ${categoryLabel(need.category).toLowerCase()}` +
      `${need.service_hours ? ` for about ${need.service_hours} hour${need.service_hours === 1 ? "" : "s"} of service` : ""}` +
      `${budget ? ` and have ${usd(budget)} in mind${need.budget ? " for this" : " in total for the wedding"}` : ""}.`,
    ...(p.love_story?.trim() ? [`Their story: ${p.love_story.trim()}`] : []),
    ...(p.project_details?.trim() ? [`Details and expectations: ${p.project_details.trim()}`] : []),
    "Please send an estimate if you're available.",
  ].join(" ");
}

type Match = {
  vendor_id: string;
  distance_miles: number | string | null;
  in_area: boolean | null;
  // The paid coverage area that matched (vendor-coverage-areas-spec.md); null = home base.
  zone_id?: string | null;
  zone_label?: string | null;
};

/**
 * Queue order: every vendor within primary coverage first (weighted-random, as before), then
 * vendors reaching in from their extra reach, nearest first. Couples fill up on local vendors
 * before anyone has to travel. Unknown distance counts as in area.
 */
export function orderMatches(matches: Match[], shuffle: (ids: string[]) => string[] = weightedShuffle) {
  const miles = (m: Match) => (m.distance_miles == null ? null : Number(m.distance_miles));
  const local = matches.filter((m) => m.in_area !== false);
  const far = matches
    .filter((m) => m.in_area === false)
    .sort((a, b) => (miles(a) ?? 0) - (miles(b) ?? 0));
  const byId = new Map(matches.map((m) => [m.vendor_id, m]));
  return [...shuffle(local.map((m) => m.vendor_id)), ...far.map((m) => m.vendor_id)].map((id) => byId.get(id)!);
}

/**
 * Vendors who can't answer couples yet (based outside NC/SC and not Verified: phased-launch-spec.md
 * D14). Unknown (not found, read failed) counts as able: the database refuses their estimates and
 * messages anyway (guard_vendor_can_connect), this only keeps them out of the couple's slots.
 */
async function lockedVendors(vendorIds: string[]) {
  if (!vendorIds.length) return new Set<string>();
  const { data } = await supabaseAdmin.from("vendors").select("id, launch_area_ok").in("id", vendorIds);
  return new Set(
    ((data ?? []) as { id: string; launch_area_ok: boolean | null }[]).filter((v) => v.launch_area_ok === false).map((v) => v.id)
  );
}

/**
 * Match vendors for one category and queue them (in area first). Returns how many were queued.
 * Vendors who can't connect yet get a view-only 'locked' thread with the post (so they see the
 * lead in Leads) but no queue spot: they never take one of the couple's estimate slots. They join
 * the end of the queue once Verified (release_launch_area_leads).
 */
async function queueMatches(project: ProjectRow, category: string) {
  const db = supabaseAdmin;
  const { data: matches, error } = await db.rpc("match_project_vendors", {
    p_project: project.id,
    p_category: category,
  });
  if (error) return { error: error.message, queued: 0 };
  const all = (matches ?? []) as Match[];
  if (!all.length) return { error: null, queued: 0 };
  const blocked = await lockedVendors(all.map((m) => m.vendor_id));
  const list = all.filter((m) => !blocked.has(m.vendor_id));
  const locked = all.filter((m) => blocked.has(m.vendor_id));

  // Equal weights until billing exists; then pass a weight that gives Pro vendors PRO_WEIGHT.
  const ordered = orderMatches(list);
  if (ordered.length) {
    const { data: last } = await db
      .from("threads")
      .select("queue_rank")
      .eq("project_id", project.id)
      .eq("origin", "post")
      .order("queue_rank", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    const start = (last?.queue_rank ?? 0) + 1;

    const { error: insertError } = await db.from("threads").upsert(
      ordered.map((m, i) => ({
        project_id: project.id,
        vendor_id: m.vendor_id,
        status: "queued",
        origin: "post",
        category,
        queue_rank: start + i,
      })),
      { onConflict: "project_id,vendor_id", ignoreDuplicates: true }
    );
    if (insertError) return { error: insertError.message, queued: 0 };
  }

  if (locked.length) {
    const lockError = await lockThreads(project, category, locked.map((m) => m.vendor_id));
    if (lockError) return { error: lockError, queued: 0 };
  }

  // How far each vendor is (vendors only; couples can't read thread_distances).
  const measured = all.filter((m) => m.distance_miles != null && m.in_area != null);
  if (measured.length) {
    const { data: rows } = await db
      .from("threads")
      .select("id, vendor_id")
      .eq("project_id", project.id)
      .in("vendor_id", measured.map((m) => m.vendor_id));
    const threadOf = new Map(((rows ?? []) as { id: string; vendor_id: string }[]).map((r) => [r.vendor_id, r.id]));
    const { error: distError } = await db.from("thread_distances").upsert(
      measured
        .filter((m) => threadOf.has(m.vendor_id))
        .map((m) => ({
          thread_id: threadOf.get(m.vendor_id),
          distance_miles: Number(m.distance_miles),
          in_area: m.in_area,
          zone_id: m.zone_id ?? null,
          zone_label: m.zone_id ? (m.zone_label ?? null) : null,
        })),
      { onConflict: "thread_id" }
    );
    if (distError) console.error("[posting] thread distances", distError.message);
  }
  return { error: null, queued: ordered.length };
}

/** View-only threads for vendors who can't connect yet, each with the post so Leads can show it. */
async function lockThreads(project: ProjectRow, category: string, vendorIds: string[]) {
  const db = supabaseAdmin;
  const { error } = await db.from("threads").upsert(
    vendorIds.map((vendor_id) => ({ project_id: project.id, vendor_id, status: "locked", origin: "post", category, queue_rank: null })),
    { onConflict: "project_id,vendor_id", ignoreDuplicates: true }
  );
  if (error) return error.message;
  const [{ data: rows }, { data: need }] = await Promise.all([
    db.from("threads").select("id, status").eq("project_id", project.id).in("vendor_id", vendorIds),
    db.from("project_needs").select("category, budget, estimate_cap, service_hours").eq("project_id", project.id).eq("category", category).maybeSingle(),
  ]);
  const fresh = ((rows ?? []) as { id: string; status: string }[]).filter((r) => r.status === "locked");
  if (!fresh.length) return null;
  const n = (need as NeedRow | null) ?? { category, budget: null, estimate_cap: 0 };
  const { error: msgError } = await db.from("messages").insert(
    fresh.map((t) => ({
      thread_id: t.id,
      sender: "system",
      status: "sent",
      body: projectPostBody(project, n),
      payload: postPayload(project, n),
    }))
  );
  return msgError?.message ?? null;
}

const postPayload = (project: ProjectRow, need: NeedRow) => ({
  type: "project_post",
  category: need.category,
  weddingDate: project.wedding_date,
  metro: project.metro_slug,
  guestCount: project.guest_count,
  style: project.style,
  budget: need.budget ?? project.budget_total,
});

/** True when a thread already carries the post (a vendor released from 'locked' after verification). */
async function hasPost(threadId: string) {
  const { data } = await supabaseAdmin
    .from("messages")
    .select("id")
    .eq("thread_id", threadId)
    .eq("payload->>type", "project_post")
    .limit(1);
  return Array.isArray(data) && data.length > 0;
}

export async function postProject(sb: Sb, userId: string) {
  const project = (await getProject(sb, userId)) as ProjectRow | null;
  if (!project) return fail("Save your wedding details first.");

  const { data: needs } = await sb
    .from("project_needs")
    .select("category, budget, estimate_cap, service_hours")
    .eq("project_id", project.id);
  const missing = [
    !project.wedding_date && "your wedding date",
    !project.metro_slug && "your city",
    !(needs ?? []).length && "at least one vendor type you need",
    // Vendors check the distance to the venue (or the area, before booking). Needs Places set up.
    locationMissing(project as Record<string, unknown>, !!process.env.GOOGLE_PLACES_API_KEY) &&
      "your venue (or the area if it isn't booked yet) on the Venue page",
  ].filter(Boolean) as string[];
  if (missing.length) return fail(`Add ${missing.join(", ")} before posting.`);

  // First post: match every need. After that, only needs that have no vendors queued yet
  // (categories added since), so edits don't re-ask anyone.
  const first = !project.posted_at;
  let toMatch = (needs as NeedRow[]).map((n) => n.category);
  if (!first) {
    const { data: threads } = await supabaseAdmin
      .from("threads")
      .select("category, vendors(category)")
      .eq("project_id", project.id)
      .eq("origin", "post");
    const have = new Set(
      ((threads ?? []) as unknown as { category?: string | null; vendors: { category: string } | null }[]).map(
        (t) => t.category ?? t.vendors?.category
      )
    );
    toMatch = toMatch.filter((c) => !have.has(c));
  }

  if (first) {
    const { error } = await sb
      .from("couple_projects")
      .update({ posted_at: new Date().toISOString() })
      .eq("id", project.id);
    if (error) return fail(error.message);
  }

  const queued: Record<string, number> = {};
  for (const category of toMatch) {
    const r = await queueMatches(project, category);
    if (r.error) return fail(r.error);
    queued[category] = r.queued;
  }

  after(() => advanceWaves(project.id));
  return ok({ firstPost: first, matched: queued });
}

export async function requestMoreEstimates(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(RequestMoreEstimatesInput, input);
  if (!p.ok) return p;
  const project = await getProject(sb, userId);
  if (!project) return fail("Save your wedding details first.");

  const { data: need } = await sb
    .from("project_needs")
    .select("estimate_cap")
    .eq("project_id", project.id)
    .eq("category", p.data.category)
    .maybeSingle();
  if (!need) return fail("That isn't one of the vendor types you need.");

  const cap = Math.min(MAX_ESTIMATE_CAP, need.estimate_cap + MORE_ESTIMATES_STEP);
  const { error } = await sb
    .from("project_needs")
    .update({ estimate_cap: cap })
    .eq("project_id", project.id)
    .eq("category", p.data.category);
  if (error) return fail(error.message);

  after(() => advanceWaves(project.id));
  return ok({ category: p.data.category, cap });
}

export const SetCapInput = z.object({ category: z.string().min(1).max(60), cap: z.number().int().min(1).max(MAX_ESTIMATE_CAP) });

/**
 * The couple sets how many estimates + direct requests they want for a category (default from
 * Admin → Pricing). It can't go below what's already in use. Raising it asks the next vendors.
 */
export async function setRequestCap(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SetCapInput, input);
  if (!p.ok) return p;
  const project = await getProject(sb, userId);
  if (!project) return fail("Save your wedding details first.");
  const { data: need } = await sb
    .from("project_needs")
    .select("estimate_cap")
    .eq("project_id", project.id)
    .eq("category", p.data.category)
    .maybeSingle();
  if (!need) return fail("That isn't one of the vendor types you need.");
  const { data: used } = await sb.rpc("request_slots_used", { p_project: project.id, p_category: p.data.category });
  const inUse = typeof used === "number" ? used : 0;
  if (p.data.cap < inUse) return fail(`You already have ${inUse} in this category. Withdraw one to lower the limit.`);
  const { error } = await sb
    .from("project_needs")
    .update({ estimate_cap: p.data.cap })
    .eq("project_id", project.id)
    .eq("category", p.data.category);
  if (error) return fail(error.message);
  if (p.data.cap > need.estimate_cap) after(() => advanceWaves(project.id));
  return ok({ category: p.data.category, cap: p.data.cap, inUse });
}

/** Pay as you go needs the $1 lead fee available; Basic/Pro always can. Unknown (RPC error) → yes:
 * the estimate itself still can't be created without the fee (quotes trigger). */
async function canTakeLead(vendorId: string) {
  const { data } = await supabaseAdmin.rpc("vendor_can_take_lead", { v: vendorId });
  return data !== false;
}

/** Per-category counts for a project, read with the service role (the couple can't see queued vendors). */
async function loadCategoryState(projectId: string) {
  const db = supabaseAdmin;
  const [{ data: needs }, { data: threads }, { data: requests }] = await Promise.all([
    db.from("project_needs").select("category, budget, estimate_cap, service_hours").eq("project_id", projectId),
    db
      .from("threads")
      .select("id, vendor_id, status, queue_rank, category, vendors(category), quotes(id)")
      .eq("project_id", projectId)
      .eq("origin", "post"),
    // Direct requests share the couple's per-category cap (client-direct-request-spec.md, D2).
    db.from("direct_requests").select("vendor_id, category").eq("project_id", projectId).in("status", ["sent", "clarifying", "proposed", "accepted"]),
  ]);
  const all = (threads ?? []) as unknown as PostThread[];
  const open = (requests ?? []) as { vendor_id: string; category: string }[];
  return ((needs ?? []) as NeedRow[]).map((n) => {
    const mine = all.filter((t) => (t.category ?? t.vendors?.category) === n.category);
    const posted = new Set(mine.filter((t) => t.status !== "queued").map((t) => t.vendor_id));
    const requested = new Set(open.filter((r) => r.category === n.category && !posted.has(r.vendor_id)).map((r) => r.vendor_id)).size;
    return {
      need: n,
      estimates: mine.filter((t) => t.quotes.length > 0).length,
      inFlight: mine.filter((t) => t.status === "open" && t.quotes.length === 0).length + requested,
      queued: mine
        .filter((t) => t.status === "queued")
        .sort((a, b) => (a.queue_rank ?? 0) - (b.queue_rank ?? 0)),
    };
  });
}

/**
 * Ask the next queued vendors, category by category, until each has its cap of estimates
 * or runs out of matches. Declines free their slot, so the loop keeps going until a round
 * asks nobody. Safe to call repeatedly (post, "get more", cron): a thread is claimed with
 * a conditional update so it's never asked twice.
 */
export async function advanceWaves(projectId: string) {
  const db = supabaseAdmin;
  const { data: project } = await db
    .from("couple_projects")
    .select("id, wedding_date, metro_slug, guest_count, budget_total, style, love_story, project_details, posted_at")
    .eq("id", projectId)
    .single();
  if (!project?.posted_at) return { asked: 0 };

  let asked = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let state = await loadCategoryState(projectId);
    // Vendors can become eligible after the post: a top-up, a cheaper package, a raised budget,
    // a new vendor. Before the first round, re-match any category still short of its cap. Anyone
    // who already has a thread on this project is skipped by match_project_vendors.
    if (round === 0) {
      let added = 0;
      for (const s of state) {
        if (s.estimates + s.inFlight + s.queued.length >= s.need.estimate_cap) continue;
        const r = await queueMatches(project as ProjectRow, s.need.category);
        if (r.error) console.error("[posting] re-match", s.need.category, r.error);
        added += r.queued;
      }
      if (added) state = await loadCategoryState(projectId);
    }
    const claimed: { id: string; need: NeedRow }[] = [];

    for (const s of state) {
      let n = waveSize(s.need.estimate_cap, s.estimates, s.inFlight, s.queued.length);
      for (const t of s.queued) {
        if (n <= 0) break;
        // Matching already skips vendors who can't cover the $1 lead fee, but a wave can come
        // days later. Skip them now and ask the next in line, so the couple isn't kept waiting.
        if (t.vendor_id && !(await canTakeLead(t.vendor_id))) {
          await db.from("threads").update({ status: "skipped" }).eq("id", t.id).eq("status", "queued");
          await sendWalletAlert(db, t.vendor_id, notify); // "New leads are paused" (once a day)
          continue;
        }
        n--;
        const { data } = await db
          .from("threads")
          .update({ status: "open" })
          .eq("id", t.id)
          .eq("status", "queued")
          .select("id");
        if (!data?.length) continue; // someone else got it
        if (!(await hasPost(t.id)))
          await db.from("messages").insert({
            thread_id: t.id,
            sender: "system",
            status: "sent",
            body: projectPostBody(project as ProjectRow, s.need),
            payload: postPayload(project as ProjectRow, s.need),
          });
        claimed.push({ id: t.id, need: s.need });
      }
    }
    if (!claimed.length) break;
    asked += claimed.length;

    // Run the vendors' agents side by side; a failure frees that slot instead of stalling the wave.
    await Promise.all(
      claimed.map(async ({ id }) => {
        try {
          await runVendorAgent(id);
        } catch (e) {
          console.error("[posting] vendor agent failed", id, e instanceof Error ? e.message : e);
          await db.from("threads").update({ status: "failed" }).eq("id", id).eq("status", "open");
        }
      })
    );
  }
  return { asked };
}

/** Everything the Estimates page needs about progress, per needed category. */
export async function estimateProgress(sb: Sb, userId: string) {
  const project = await getProject(sb, userId);
  if (!project) return ok({ posted: false, categories: [] });
  const state = await loadCategoryState(project.id);
  return ok({
    posted: !!project.posted_at,
    categories: state.map((s) => ({
      category: s.need.category,
      cap: s.need.estimate_cap,
      estimates: s.estimates,
      waiting: s.inFlight,
      // vendors still to ask: more estimates can come
      remaining: s.queued.length,
    })),
  });
}
