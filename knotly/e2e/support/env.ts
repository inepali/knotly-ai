// e2e/support/env.ts — E2E settings and the DEV-ONLY guard (docs/TESTING.md §4).
// Reads .env.local when present (Node 22's built-in loader; no dotenv needed). Never prints values.
import process from "node:process";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* CI passes variables directly */
}

// knotly-dev's project ref (not a secret — it's in .mcp.json and supabase/tests/run.sh).
export const DEV_PROJECT_REF = "fzwsrsihofffzhkjymut";
const PROD_HOSTS = ["knotly.net", "www.knotly.net"];

// One marker per run, shared by every worker (set in the config process, inherited by workers).
// Anything a test creates includes it, so cleanup can find it.
export const RUN_ID = (process.env.E2E_RUN_ID ??= Math.random().toString(36).slice(2, 8));
export const MARKER = `E2E ${RUN_ID}`;

const baseURL =(process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const E2E = {
  baseURL,
  /** Start `pnpm dev` only when no BASE_URL was given. */
  startServer: !process.env.BASE_URL,
  bypassSecret: process.env.VERCEL_AUTOMATION_BYPASS_SECRET || undefined,
  supabaseUrl: process.env.E2E_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  serviceRoleKey: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  password: process.env.E2E_PASSWORD ?? "",
  emailDomain: process.env.E2E_EMAIL_DOMAIN ?? "knotly.net",
};

/**
 * Throws unless we're pointed at knotly-dev and not at a production domain.
 * Called by every setup step that touches data. Never weaken this.
 */
export function assertSafeTarget() {
  const host = new URL(E2E.baseURL).hostname;
  if (PROD_HOSTS.includes(host)) throw new Error(`Refusing to run E2E against production (${host}).`);
  if (!E2E.supabaseUrl.includes(DEV_PROJECT_REF)) {
    throw new Error("Refusing to run E2E: the Supabase URL is not the knotly-dev project.");
  }
  const missing = [
    !E2E.serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY (or E2E_SUPABASE_SERVICE_ROLE_KEY)",
    !E2E.password && "E2E_PASSWORD",
  ].filter(Boolean);
  if (missing.length) throw new Error(`E2E setup is missing: ${missing.join(", ")}. See docs/TESTING.md §7.`);
}
