// src/lib/cron.ts — the one check every /api/cron/* route runs first.
// Vercel Cron sends Authorization: Bearer $CRON_SECRET. With no secret set, every call is
// refused (never compare against "Bearer undefined").

/** A 401 response when the caller isn't Vercel Cron, or null when the call may go ahead. */
export function cronUnauthorized(req: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  return null;
}
