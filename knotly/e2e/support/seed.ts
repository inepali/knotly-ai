// e2e/support/seed.ts — service-role helpers for E2E setup/cleanup. Runs in the test runner only
// (never in the browser). Idempotent: running the seed twice changes nothing.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ACCOUNTS, COUPLE_BASELINE, VENDOR_BASELINE, type Role } from "./accounts";
import { E2E, assertSafeTarget } from "./env";

const TERMS_VERSION = "2026-09"; // same as scripts/seed-test-users.mts

let client: SupabaseClient | null = null;
export function admin(): SupabaseClient {
  assertSafeTarget();
  client ??= createClient(E2E.supabaseUrl, E2E.serviceRoleKey, { auth: { persistSession: false } });
  return client;
}

async function findUserId(email: string): Promise<string | null> {
  // Paged lookup; dev has few users.
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin().auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const hit = data.users.find((u: { id: string; email?: string }) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

/** Find or create the auth user, set the E2E password, and put the profile in the right role. */
export async function ensureAccount(role: Role): Promise<string> {
  const { email, name } = ACCOUNTS[role];
  const profileRole = role === "admin" ? "admin" : role;
  let id = await findUserId(email);
  if (id) {
    const { error } = await admin().auth.admin.updateUserById(id, { password: E2E.password, email_confirm: true });
    if (error) throw new Error(`${email}: ${error.message}`);
  } else {
    const { data, error } = await admin().auth.admin.createUser({
      email,
      password: E2E.password,
      email_confirm: true,
      user_metadata: { role: role === "admin" ? "couple" : role },
    });
    if (error || !data.user) throw new Error(`${email}: ${error?.message}`);
    id = data.user.id as string;
  }
  const { error } = await admin()
    .from("profiles")
    .update({
      role: profileRole,
      full_name: name,
      email,
      is_guest: false,
      terms_version: TERMS_VERSION,
      terms_accepted_at: new Date().toISOString(),
      ...(role === "admin" ? { admin_level: "admin" } : {}),
    })
    .eq("id", id);
  if (error) throw new Error(`${email} profile: ${error.message}`);
  return id;
}

/** The couple's project in its baseline state (also used by cleanup to undo edits). */
export async function seedCouple(coupleId: string): Promise<string> {
  const row = { couple_id: coupleId, ...COUPLE_BASELINE };
  const db = admin();
  const { data: found } = await db.from("couple_projects").select("id").eq("couple_id", coupleId).maybeSingle();
  const res = found
    ? await db.from("couple_projects").update(row).eq("id", found.id).select("id").single()
    : await db.from("couple_projects").insert(row).select("id").single();
  if (res.error) throw new Error(`e2e couple project: ${res.error.message}`);
  const projectId = res.data.id as string;
  const { error } = await db
    .from("project_needs")
    .upsert(COUPLE_BASELINE.needs.map((category) => ({ project_id: projectId, category })), { onConflict: "project_id,category" });
  if (error) throw new Error(`e2e couple needs: ${error.message}`);
  return projectId;
}

export async function seedVendor(vendorId: string) {
  const { packages, ...vendor } = VENDOR_BASELINE;
  const db = admin();
  const { error } = await db.from("vendors").upsert({ id: vendorId, ...vendor });
  if (error) throw new Error(`e2e vendor: ${error.message}`);
  await db.from("vendor_packages").delete().eq("vendor_id", vendorId);
  const { error: pErr } = await db.from("vendor_packages").insert(packages.map((p) => ({ ...p, vendor_id: vendorId })));
  if (pErr) throw new Error(`e2e vendor packages: ${pErr.message}`);
}

/**
 * Extra cleanup steps registered by tests that create rows (docs/TESTING.md §4 rule 4).
 * Add one per table you write to, scoped to the e2e accounts and/or the run marker.
 */
export const CLEANUP_STEPS: { name: string; run: (ids: Record<Role, string>, marker: string) => Promise<void> }[] = [
  {
    name: "reset the e2e couple's wedding to baseline",
    run: async (ids) => void (await seedCouple(ids.couple)),
  },
  {
    name: "reset the e2e vendor to baseline",
    run: async (ids) => seedVendor(ids.vendor),
  },
];
