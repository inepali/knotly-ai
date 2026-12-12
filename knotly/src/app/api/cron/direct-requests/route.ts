// src/app/api/cron/direct-requests/route.ts — expire direct requests and remind vendors
// (client-direct-request-spec.md §6). Runs expire_direct_requests() (holds released, the couple is
// told), then emails a reminder for each 'sent' request that expires within 24 hours (once each).
// Scheduled in vercel.json; Vercel Cron sends Authorization: Bearer $CRON_SECRET.
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { notifyRequest } from "@/lib/direct-request-notify";

export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { data: expired, error } = await db.rpc("expire_direct_requests");
  if (error) {
    console.error("[cron/direct-requests] expire", error.message);
    return new Response(error.message, { status: 500 });
  }
  const expiredIds = (Array.isArray(expired) ? expired : []).map((x) => (typeof x === "string" ? x : (x as { expire_direct_requests?: string }).expire_direct_requests)).filter((x): x is string => !!x);
  for (const id of expiredIds) await notifyRequest(id, "expired");

  const soon = new Date(Date.now() + 24 * 3_600_000).toISOString();
  const { data: due, error: dueError } = await db
    .from("direct_requests")
    .update({ reminded_at: new Date().toISOString() })
    .eq("status", "sent")
    .is("reminded_at", null)
    .lte("expires_at", soon)
    .select("id");
  if (dueError) console.error("[cron/direct-requests] reminders", dueError.message);
  const reminders = (due ?? []) as { id: string }[];
  for (const r of reminders) await notifyRequest(r.id, "reminder");

  return Response.json({ expired: expiredIds.length, reminded: reminders.length });
}
