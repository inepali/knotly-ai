// src/lib/widget-access.ts — is this public-chat request coming from a vendor's Website Assistant?
// The embed iframe (served from Knotly, framed only by the vendor's domains via CSP) sends:
//   x-knotly-widget   the vendor's widget key
//   x-knotly-session  `{sessionId}.{token}` kept in the iframe's storage (no third-party cookies)
//   x-knotly-host     the host of the page around it (checked against the vendor's domains)
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isWidgetKey, originAllowed } from "@/lib/widget";

export type WidgetAccess = { key: string; vendorId: string; sessionHeader: string | null; originDomain: string | null };

/** null = not a widget request. "denied" = a widget header that doesn't check out. */
export async function widgetAccess(req: Request, vendorId: string): Promise<WidgetAccess | "denied" | null> {
  const key = req.headers.get("x-knotly-widget");
  if (!key) return null;
  if (!isWidgetKey(key)) return "denied";
  const w = await loadWidget(key);
  if (!w || w.vendorId !== vendorId) return "denied";
  const host = req.headers.get("x-knotly-host");
  return {
    key,
    vendorId,
    sessionHeader: req.headers.get("x-knotly-session"),
    originDomain: host ? originAllowed(`https://${host}`, w.allowedDomains) : null,
  };
}

/** The widget behind a key, only while the vendor has the add-on. */
export async function loadWidget(key: string) {
  if (!isWidgetKey(key)) return null;
  const { data } = await supabaseAdmin
    .from("vendor_widgets")
    .select("vendor_id, allowed_domains, color, position, greeting")
    .eq("key", key)
    .maybeSingle();
  if (!data) return null;
  const { data: on } = await supabaseAdmin.rpc("has_vendor_addon", { p_vendor: data.vendor_id, p_product: "website_assistant" });
  if (on !== true) return null;
  return {
    vendorId: data.vendor_id as string,
    allowedDomains: (data.allowed_domains as string[]) ?? [],
    color: data.color as string,
    position: data.position as "right" | "left",
    greeting: (data.greeting as string | null) ?? null,
  };
}

/** Install check for the settings card: last time the widget was opened, and where. */
export async function touchWidget(key: string, domain: string | null) {
  await supabaseAdmin
    .from("vendor_widgets")
    .update({ last_seen_at: new Date().toISOString(), last_seen_domain: domain })
    .eq("key", key);
}
