// src/lib/turnstile.ts — Cloudflare Turnstile ("are you a person?") for anonymous public-page chats.
// Off when TURNSTILE_SECRET_KEY isn't set (local dev). Preview can use Cloudflare's test keys
// (site key 1x00000000000000000000AA / secret 1x0000000000000000000000000000000AA always pass).
import "server-only";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const turnstileEnabled = () => !!process.env.TURNSTILE_SECRET_KEY && !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** True when Cloudflare confirms the token (each token works once, for 5 minutes). */
export async function verifyTurnstile(token: string | undefined, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set("remoteip", ip);
    const res = await fetch(VERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
    const out = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!out.success) console.warn("[turnstile] failed", out["error-codes"]);
    return out.success === true;
  } catch (e) {
    console.error("[turnstile] verify", e instanceof Error ? e.message : e);
    return false;
  }
}
