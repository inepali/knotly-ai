// src/lib/actions/category-lock.ts — "What you do" is locked once saved (vendor-category-lock-spec.md).
// Vendors ask for a change; a Knotly admin releases it (the vendor then chooses again) or declines.
// The database enforces the lock (vendors_category_lock trigger) and decides each request once.
import { z } from "zod";
import { Category } from "@/agent/shared";
import { categoryLabel } from "@/lib/categories";
import { fail, ok, parseInput, type Sb } from "./result";
import type { CategoryRequest } from "@/lib/category-lock";

export { categoryBanner, needsCategoryConfirm, type CategoryRequest } from "@/lib/category-lock";

const Id = z.uuid("That request doesn't exist.");

export const RequestCategoryChangeInput = z.object({
  to: Category,
  note: z.string().max(500, "Keep the note under 500 characters.").optional(),
});
export type RequestCategoryChangeInput = z.input<typeof RequestCategoryChangeInput>;

export const CategoryRequestIdInput = z.object({ requestId: Id });
export type CategoryRequestIdInput = z.input<typeof CategoryRequestIdInput>;

export const ThreadIdInput = z.object({ threadId: z.uuid("That lead doesn't exist.") });
export type ThreadIdInput = z.input<typeof ThreadIdInput>;

export const DecideCategoryRequestInput = z.object({
  requestId: Id,
  release: z.boolean(),
  note: z.string().max(1000).optional(),
});
export type DecideCategoryRequestInput = z.input<typeof DecideCategoryRequestInput>;

export const ReleaseVendorCategoryInput = z.object({
  vendorId: z.uuid(),
  note: z.string().trim().min(1, "Add a note saying why.").max(1000),
});
export type ReleaseVendorCategoryInput = z.input<typeof ReleaseVendorCategoryInput>;

// Database errors the vendor or admin can act on; anything else gets a generic line.
const KNOWN = [
  "Your category is locked. Request a change instead.",
  "Your category isn't locked. Choose it on the Business page.",
  "Choose a different category.",
  "That category isn't available.",
  "You already have a request waiting.",
  "That request isn't waiting anymore.",
  "Save your business first.",
  "This request was already decided.",
  "Add a note for the vendor.",
  "Add a note saying why.",
  "This vendor's category isn't locked.",
  "You changed your category, so you can't respond to this lead.",
];
export function friendlyError(message: string | undefined, fallback = "Something went wrong. Please try again.") {
  return KNOWN.find((k) => message?.includes(k)) ?? fallback;
}

// --- Vendor -------------------------------------------------------------------------------------

export async function latestCategoryRequest(sb: Sb, vendorId: string): Promise<CategoryRequest | null> {
  const { data } = await sb
    .from("vendor_category_change_requests")
    .select("id, from_category, to_category, status, admin_note, created_at, decided_at")
    .eq("vendor_id", vendorId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as CategoryRequest | null) ?? null;
}

export async function requestCategoryChange(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(RequestCategoryChangeInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb.rpc("vendor_request_category_change", {
    p_to: p.data.to,
    p_note: p.data.note?.trim() || null,
  });
  if (error) return fail(friendlyError(error.message, "We couldn't send your request. Please try again."));
  return ok({ requestId: data as string });
}

export async function cancelCategoryChange(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(CategoryRequestIdInput, input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("vendor_cancel_category_change", { p_request: p.data.requestId });
  if (error) return fail(friendlyError(error.message));
  return ok({ cancelled: true });
}

/** Pass on a lead that's read-only because the vendor changed category. Free; the couple isn't told. */
export async function passCategoryChangedLead(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(ThreadIdInput, input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("vendor_pass_category_changed_lead", { p_thread: p.data.threadId });
  if (error) return fail("That lead isn't available anymore.");
  return ok({ passed: true });
}

/**
 * After a category change: the couples whose slot this vendor just gave up. Their waves run again so
 * the next vendor in line is asked (posting.ts advanceWaves). Service-role client.
 */
export async function projectsToRefill(db: Sb, vendorId: string, oldCategory: string) {
  const { data } = await db
    .from("threads")
    .select("project_id")
    .eq("vendor_id", vendorId)
    .eq("origin", "post")
    .eq("category", oldCategory)
    .eq("status", "category_changed");
  return [...new Set(((data ?? []) as { project_id: string }[]).map((r) => r.project_id))];
}

// --- Admin --------------------------------------------------------------------------------------

type Send = (to: string, subject: string, text: string, link: string) => Promise<unknown>;

export type AdminCategoryRequest = {
  id: string;
  vendor_id: string;
  business_name: string;
  vendor_email: string | null;
  slug: string | null;
  metro_slug: string | null;
  current_category: string;
  from_category: string;
  to_category: string;
  vendor_note: string | null;
  status: CategoryRequest["status"];
  created_at: string;
  decided_at: string | null;
  decided_by_name: string | null;
  admin_note: string | null;
  signed_up_at: string | null;
  website: string | null;
  is_test: boolean;
  open_leads: number;
  estimates: number;
  lead_fee_cents: number;
  packages: number;
  assignee_id: string | null;
};

export async function loadCategoryRequests(db: Sb, adminId: string, status: string | null = "pending") {
  const { data, error } = await db.rpc("admin_category_requests", { p_admin: adminId, p_status: status });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminCategoryRequest[];
}

async function vendorEmail(db: Sb, vendorId: string) {
  const { data } = await db.from("profiles").select("email").eq("id", vendorId).maybeSingle();
  return (data as { email?: string | null } | null)?.email ?? null;
}

export function decisionEmail(release: boolean, current: string, note: string | null) {
  if (release)
    return {
      subject: "You can change what you do on Knotly",
      text:
        "We've unlocked your category. Open your Business page, choose the right category for your business, and save. " +
        "Leads you haven't answered in your old category stay in Leads as read-only. Lead fees already charged aren't refundable." +
        (note ? ` Note from Knotly: ${note}` : ""),
    };
  return {
    subject: "About your category change request",
    text: `We kept your category as ${categoryLabel(current)}.${note ? ` ${note}` : ""}`,
  };
}

export async function decideCategoryRequest(
  db: Sb,
  adminId: string,
  input: unknown,
  deps: { send: Send; siteUrl: string }
) {
  const p = parseInput(DecideCategoryRequestInput, input);
  if (!p.ok) return p;
  const note = p.data.note?.trim() || null;
  if (!p.data.release && !note) return fail("Add a note for the vendor.");
  const { data: vendorId, error } = await db.rpc("admin_decide_category_request", {
    p_admin: adminId,
    p_request: p.data.requestId,
    p_release: p.data.release,
    p_note: note,
  });
  if (error) return fail(friendlyError(error.message));
  const id = vendorId as string;
  const [{ data: v }, to] = await Promise.all([
    db.from("vendors").select("category").eq("id", id).maybeSingle(),
    vendorEmail(db, id),
  ]);
  if (to) {
    const m = decisionEmail(p.data.release, (v as { category?: string } | null)?.category ?? "", note);
    try {
      await deps.send(to, m.subject, m.text, `${deps.siteUrl}/vendor/dashboard/business`);
    } catch (e) {
      console.error("[category-lock] email", e instanceof Error ? e.message : e);
    }
  }
  return ok({ vendorId: id });
}

export async function releaseVendorCategory(db: Sb, adminId: string, input: unknown, deps: { send: Send; siteUrl: string }) {
  const p = parseInput(ReleaseVendorCategoryInput, input);
  if (!p.ok) return p;
  const { error } = await db.rpc("admin_release_vendor_category", {
    p_admin: adminId,
    p_vendor: p.data.vendorId,
    p_note: p.data.note,
  });
  if (error) return fail(friendlyError(error.message));
  const to = await vendorEmail(db, p.data.vendorId);
  if (to) {
    const m = decisionEmail(true, "", p.data.note);
    try {
      await deps.send(to, m.subject, m.text, `${deps.siteUrl}/vendor/dashboard/business`);
    } catch (e) {
      console.error("[category-lock] email", e instanceof Error ? e.message : e);
    }
  }
  return ok({ released: true });
}
