// src/app/api/places/autocomplete/route.ts — place suggestions for the venue / wedding area / home
// city pickers and the public-page contact card. Proxied so the Google key stays on the server.
//   GET ?q=asheville&kind=venue|city&session=<token>
// 503 { disabled: true } when Places isn't set up: the picker then works as a plain text box.
import { z } from "zod";
import { autocomplete, isSessionToken, placesEnabled } from "@/lib/places";
import { takeHelpQuota } from "@/lib/help-limit";
import { hashIp } from "@/lib/public-chat-session";

// Generous for typing (a few calls per pick), small enough to cap a scripted abuser's bill.
const PLACES_DAILY_LIMIT = 400;

const Query = z.object({
  q: z.string().trim().min(2).max(120),
  kind: z.enum(["venue", "city"]).default("venue"),
  session: z.string().refine(isSessionToken),
});

export async function GET(req: Request) {
  if (!placesEnabled()) return Response.json({ disabled: true, suggestions: [] }, { status: 503 });
  const url = new URL(req.url);
  const p = Query.safeParse(Object.fromEntries(url.searchParams));
  if (!p.success) return Response.json({ suggestions: [] });

  const ip = hashIp(req.headers.get("x-forwarded-for"));
  if (!(await takeHelpQuota(`places:${ip}`, PLACES_DAILY_LIMIT)))
    return Response.json({ suggestions: [], error: "Too many searches today. Type the name instead." }, { status: 429 });

  const suggestions = await autocomplete(p.data.q, p.data.kind, p.data.session);
  return Response.json({ suggestions }, { headers: { "Cache-Control": "no-store" } });
}
