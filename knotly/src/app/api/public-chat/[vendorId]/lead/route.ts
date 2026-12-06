// src/app/api/public-chat/[vendorId]/lead/route.ts — the contact card in the public-page chat.
// Saves the lead, charges the vendor's lead fee (or locks it until they reload), emails the vendor,
// and, for signed-in couples, moves the chat into Messages right away.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { takeHelpQuota } from "@/lib/help-limit";
import { sendOneEmail } from "@/lib/email";
import { siteUrl } from "@/lib/site";
import { loadChatVendor } from "@/lib/public-chat-vendor";
import { chatViewerId, findChatSession, hashIp } from "@/lib/public-chat-session";
import { widgetAccess } from "@/lib/widget-access";
import { LEAD_IP_VENDOR_LIMIT, LEAD_SUBMIT_LIMIT, LeadInput, consentText } from "@/lib/public-chat";
import { leadEmail } from "@/lib/page-leads";
import { placeDetails } from "@/lib/places";

type Ctx = { params: Promise<{ vendorId: string }> };
const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });

export async function POST(req: Request, { params }: Ctx) {
  const { vendorId } = await params;
  // From the vendor's own website: the lead is free (submit_page_lead checks the chat's channel).
  const widget = await widgetAccess(req, vendorId);
  if (widget === "denied") return fail("This vendor isn't taking messages here right now.", 404);
  const vendor = await loadChatVendor(vendorId, { widget: !!widget });
  if (!vendor) return fail("This vendor isn't taking messages here right now.", 404);

  const parsed = LeadInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Please check the form.");
  const lead = parsed.data;
  // Honeypot filled: pretend it worked so bots learn nothing.
  if (lead.website) return Response.json({ ok: true, status: "new" });

  // Only couples own chats; a vendor trying their own page sends as a visitor.
  const userId = widget ? null : await chatViewerId();

  const session = await findChatSession(vendorId, userId, widget ? widget.sessionHeader : undefined);
  if (!session) return fail("Your chat expired. Please reopen it and try again.", 409);

  const ip = hashIp(req.headers.get("x-forwarded-for"));
  if (!(await takeHelpQuota(`lead:${vendorId}:${ip}`, LEAD_SUBMIT_LIMIT)))
    return fail("You've already sent your details today. The vendor will be in touch.", 429);
  // Many vendors from one address in a day looks automated: still delivered, but free and marked unverified.
  const flagged = !(await takeHelpQuota(`lead-ip:${ip}`, LEAD_IP_VENDOR_LIMIT));

  // Where the wedding is: looked up again here (never the browser's coordinates). Past the vendor's
  // primary coverage the lead isn't charged until they unlock it (vendor-service-area-spec.md).
  const place = lead.locationPlaceId ? await placeDetails(lead.locationPlaceId, "venue", lead.placesSession) : null;

  const { data, error } = await supabaseAdmin.rpc("submit_page_lead", {
    p_session: session.id,
    p_name: lead.name,
    p_email: lead.email,
    p_phone: lead.phone,
    p_wedding_date: lead.weddingDate ?? null,
    p_need: lead.need,
    p_wants_more: widget ? false : lead.wantsMoreEstimates, // never offer other vendors on the vendor's own site
    p_consent: consentText(vendor.businessName),
    p_flagged: flagged,
    p_couple: userId,
    p_location_place_id: place?.placeId ?? null,
    p_location_label: place?.label ?? lead.location ?? null,
    p_lng: place?.lng ?? null,
    p_lat: place?.lat ?? null,
  });
  const row = (Array.isArray(data) ? data[0] : data) as { lead_id: string; lead_status: string; duplicate: boolean } | null;
  if (error || !row) {
    console.error("[public-chat] lead", error?.message);
    return fail("Couldn't send your details. Please try again.", 500);
  }

  if (!row.duplicate && vendor.email) {
    const e = leadEmail({
      businessName: vendor.businessName,
      firstName: lead.name.split(" ")[0],
      weddingDate: lead.weddingDate ?? null,
      need: lead.need,
      locked: row.lead_status === "locked",
      held: row.lead_status === "held",
      link: `${siteUrl()}/vendor/dashboard/leads#page-leads`,
      outOfArea: row.lead_status === "out_of_area" ? await leadDistance(row.lead_id) : null,
    });
    const sent = await sendOneEmail({ to: vendor.email, ...e });
    if (sent.error) console.error("[public-chat] lead email", sent.error);
  }

  // Signed-in couples don't need the signup step: the chat goes to Messages now.
  let threadId: string | null = null;
  if (userId) {
    const { data: t, error: claimError } = await supabaseAdmin.rpc("claim_vendor_chat", { p_session: session.id, p_user: userId });
    if (claimError) console.error("[public-chat] claim", claimError.message);
    threadId = (t as string | null) ?? null;
  }
  return Response.json({ ok: true, duplicate: row.duplicate, threadId });
}

/** Miles and place of a just-saved lead, for the vendor's email. */
async function leadDistance(leadId: string) {
  const { data } = await supabaseAdmin.from("vendor_leads").select("distance_miles, location_label").eq("id", leadId).maybeSingle();
  return data?.distance_miles != null ? { miles: Number(data.distance_miles), place: data.location_label ?? null } : null;
}
