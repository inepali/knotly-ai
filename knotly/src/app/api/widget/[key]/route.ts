// src/app/api/widget/[key]/route.ts — the launcher's look, for widget.js on the vendor's site.
// Public and cacheable: only what the button needs (color, side, label). 404 when the add-on is off.
import { loadWidget } from "@/lib/widget-access";
import { loadChatVendor } from "@/lib/public-chat-vendor";
import { talkLabel } from "@/lib/public-chat";

const cors = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300, s-maxage=300" };

export async function GET(_req: Request, { params }: RouteContext<"/api/widget/[key]">) {
  const { key } = await params;
  const widget = await loadWidget(key);
  const vendor = widget ? await loadChatVendor(widget.vendorId, { widget: true }) : null;
  if (!widget || !vendor) return Response.json({ ok: false }, { status: 404, headers: cors });
  return Response.json(
    { ok: true, color: widget.color, position: widget.position, label: talkLabel(vendor.agentName, vendor.businessName) },
    { headers: cors }
  );
}
