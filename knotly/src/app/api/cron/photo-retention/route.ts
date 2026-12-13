// src/app/api/cron/photo-retention/route.ts — delete guest photos a year (+30 days) after the wedding.
// Scheduled daily in vercel.json. (Guests lose access at 3 months; that's by date, no job needed:
// see isPhotoWallArchived.)
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { removeObjects } from "@/lib/storage";
import { cronUnauthorized } from "@/lib/cron";

export async function GET(req: Request) {
  const denied = cronUnauthorized(req);
  if (denied) return denied;
  const { data, error } = await db.rpc("expired_guest_photos", { p_limit: 500 });
  if (error) return new Response(error.message, { status: 500 });
  const rows = (data ?? []) as { id: string; path: string }[];
  if (rows.length) {
    await removeObjects("guest-photos", rows.map((r) => r.path));
    await db.from("guest_photos").delete().in("id", rows.map((r) => r.id));
  }
  return Response.json({ deleted: rows.length });
}
