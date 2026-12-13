// src/app/api/referral-flyer/route.ts — the vendor's referral flyer as a PDF (vendor-referral-flyer-spec.md §4).
//   GET ?color=%23007595  →  application/pdf, one Letter sheet with two half-letter flyers.
// Only `color` comes from the request; the code and names come from the signed-in vendor's own row.
import { vendorOrError } from "@/lib/vendor-session";
import { takeHelpQuota } from "@/lib/help-limit";
import { loadFlyerData } from "@/lib/flyer/load";
import { buildFlyerPdf } from "@/lib/flyer/pdf";
import { FLYER_DEFAULT_COLOR, HEX_COLOR } from "@/lib/flyer/colors";
import { flyerFileName } from "@/lib/flyer/copy";

/** Flyers per vendor per day: plenty for trying colors, small enough to stop a runaway script. */
const FLYER_DAILY_LIMIT = 30;

export async function GET(req: Request) {
  const color = new URL(req.url).searchParams.get("color") ?? FLYER_DEFAULT_COLOR;
  if (!HEX_COLOR.test(color)) return new Response("Pick a color like #007595.", { status: 400 });

  const me = await vendorOrError();
  if (me.error !== undefined) return new Response(me.error, { status: me.error === "Please sign in." ? 401 : 403 });

  if (!(await takeHelpQuota(`flyer:u:${me.userId}`, FLYER_DAILY_LIMIT)))
    return new Response("You've made a lot of flyers today. Please try again tomorrow.", { status: 429 });

  const data = await loadFlyerData(me.sb, me.userId);
  if (!data) return new Response("Save your business details to get your referral code first.", { status: 409 });

  const pdf = buildFlyerPdf({ ...data, color });
  // Uint8Array.from made a buffer of exactly this size, so the whole ArrayBuffer is the file.
  return new Response(pdf.buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${flyerFileName(data.code)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
