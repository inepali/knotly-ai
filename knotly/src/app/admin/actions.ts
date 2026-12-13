"use server";
// Server actions for Knotly admins. Each re-checks profiles.role = 'admin', then uses the
// service-role client; the database functions check the admin again (assert_admin).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { removeAvatar, saveAvatar } from "@/lib/actions/avatar";
import { sendReferralRewardEmails } from "@/lib/referral-emails";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { adminOrError } from "@/lib/admin-session";
import { notify } from "@/lib/email";
import { banSpamCouple, resolveSpamReport } from "@/lib/actions/spam";
import { removeMetroPricing, savePricing, type PricingInput } from "@/lib/actions/pricing";
import { saveAddonPricing, saveReferralReward, type AddonPricingInput, type ReferralRewardInput } from "@/lib/actions/catalog-pricing";
import {
  saveAiPricing,
  saveVendorAiOverride,
  type AiPricingInput,
  type VendorAiOverrideInput,
  saveWebsiteAssistantPricing,
  type WebsiteAssistantPricingInput,
} from "@/lib/actions/ai-pricing";
import { adminMarkCallDone, adminReviewIdentity, adminRevokeVerification, adminSetBookingUrl } from "@/lib/actions/verification";
import { releaseLaunchAreaLeads } from "@/lib/launch-area";
import { saveMetro, setMetroActive, type MetroInput } from "@/lib/metros";
import { deletePromo, savePromo, setPromoActive, type PromoInput } from "@/lib/home-promos";
import { saveFounderProgram, type FounderProgramInput } from "@/lib/founders";
import { cityLabel, placeDetails } from "@/lib/places";

type Result = { ok: true } | { ok: false; error: string };

// Settings and revoking verification are owner-only (admin-dashboard-spec.md A10).
async function ownerOrError() {
  const me = await adminOrError();
  if (me.error !== undefined) return me;
  if (me.level !== "owner") return { error: "Only a Knotly owner can change this." as const };
  return me;
}

export async function resolveSpamReportAction(reportId: string, approve: boolean): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await resolveSpamReport(supabaseAdmin, me.userId, { reportId, approve }, { send: notify });
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/spam-reports");
  return { ok: true };
}

// Bans the couple's sign-in for good and credits every vendor they cost a lead.
export async function banSpamCoupleAction(coupleId: string): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await banSpamCouple(supabaseAdmin, me.userId, { coupleId }, {
    send: notify,
    ban: async (id) => {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { ban_duration: "876000h" }); // ~100 years
      return { error: error ? { message: error.message } : null };
    },
  });
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/spam-reports");
  return { ok: true };
}

// Pricing (pricing_config). Applies to new estimates, texts and reloads.
/** Every page that shows a Knotly price, so a change in Admin → Pricing shows at once (no deploy). */
function revalidatePricingPages() {
  revalidatePath("/admin/pricing");
  revalidatePath("/");
  revalidatePath("/for-vendors");
  revalidatePath("/wedding-vendors", "layout");
  revalidatePath("/client/dashboard/add-ons");
  revalidatePath("/vendor/dashboard", "layout");
}

export async function savePricingAction(input: PricingInput): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await savePricing(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePricingPages();
  return { ok: true };
}

// AI allowance (vendor-ai-allowance-spec.md). Applies to the next AI reply.
export async function saveAiPricingAction(input: AiPricingInput): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveAiPricing(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePricingPages();
  return { ok: true };
}

export async function saveWebsiteAssistantPricingAction(input: WebsiteAssistantPricingInput): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveWebsiteAssistantPricing(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePricingPages();
  revalidatePath("/vendor/dashboard/agent");
  return { ok: true };
}

export async function saveVendorAiOverrideAction(input: VendorAiOverrideInput): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveVendorAiOverride(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePricingPages();
  return { ok: true };
}

export async function removeMetroPricingAction(metroSlug: string): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await removeMetroPricing(supabaseAdmin, { metroSlug });
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/pricing");
  return { ok: true };
}

// Vendor verification (vendor-referrals-verification-spec.md).
async function verificationAction(
  fn: (adminId: string) => Promise<{ ok: true; data?: unknown } | { ok: false; error: string }>,
  vendorId?: string,
  ownerOnly = false
): Promise<Result> {
  const me = ownerOnly ? await ownerOrError() : await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await fn(me.userId);
  if (!r.ok) return { ok: false, error: r.error };
  // Verified now: leads that waited for a vendor based outside NC/SC are released (phased launch).
  if (vendorId && (r.data as { verified?: boolean } | undefined)?.verified)
    await releaseLaunchAreaLeads(vendorId).catch((e) => console.error("[launch-area] release", e));
  revalidatePath("/admin/verifications");
  // A vendor who just became Verified may have paid out a referral: send those emails now
  // (the nightly cron catches anything missed).
  await sendReferralRewardEmails().catch((e) => console.error("[referrals] emails", e));
  return { ok: true };
}
export const markCallDoneAction = async (i: { vendorId: string; spokeWith: string; notes?: string }) =>
  verificationAction((a) => adminMarkCallDone(supabaseAdmin, a, i), i.vendorId);
export const reviewIdentityAction = async (i: { vendorId: string; approve: boolean; note?: string }) =>
  verificationAction((a) => adminReviewIdentity(supabaseAdmin, a, i), i.vendorId);
// Owner only; admins use "Request owner approval" on the vendor page.
export const revokeVerificationAction = async (i: { vendorId: string; reason: string }) =>
  verificationAction((a) => adminRevokeVerification(supabaseAdmin, a, i), undefined, true);
// Social accounts confirmed on the owner call (vendor-social-links-knotly-score-spec.md).
export const setSocialLinkStatusAction = async (i: { linkId: string; confirmed: boolean }) =>
  verificationAction(async (a) => {
    if (!/^[0-9a-f-]{36}$/i.test(i.linkId)) return { ok: false as const, error: "Link not found." };
    const { error } = await supabaseAdmin.rpc("admin_set_social_link_status", {
      p_admin: a,
      p_link: i.linkId,
      p_confirmed: i.confirmed,
    });
    return error ? { ok: false as const, error: error.message } : { ok: true as const };
  });
export const setBookingUrlAction = async (url: string) =>
  verificationAction((a) => adminSetBookingUrl(supabaseAdmin, a, url), undefined, true);

// Account block in the admin sidebar.
export async function signOutAction() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/signin");
}
export async function uploadAvatarAction(form: FormData): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveAvatar(await supabaseServer(), me.userId, form.get("avatar"));
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin", "layout");
  return { ok: true };
}
export async function removeAvatarAction(): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await removeAvatar(await supabaseServer(), me.userId);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// Metro areas (metro-areas-spec.md). Any admin can add, edit, switch off and back on (D2).
async function lookupMetroCenter(placeId: string, session?: string | null) {
  const p = await placeDetails(placeId, "city", session);
  if (!p) return null;
  const state = cityLabel(p.address)?.split(", ").pop() ?? "";
  return { name: p.name, state, lat: p.lat, lng: p.lng, placeId: p.placeId };
}

async function activeLaunchStates() {
  const { data } = await supabaseAdmin.from("launch_regions").select("code").eq("active", true);
  return ((data ?? []) as { code: string }[]).map((r) => r.code);
}

function revalidateMetros() {
  revalidatePath("/admin/metros");
  revalidatePath("/client/dashboard/our-wedding");
  revalidatePath("/vendor/dashboard/business");
  revalidatePath("/wedding-vendors", "layout");
  revalidatePath("/sitemap.xml");
}

export async function saveMetroAction(
  input: MetroInput
): Promise<{ ok: true; slug: string; active: boolean; keptOff: boolean } | { ok: false; error: string }> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveMetro(supabaseAdmin, me.userId, input, { lookupCenter: lookupMetroCenter, launchStates: activeLaunchStates });
  if (!r.ok) return { ok: false, error: r.error };
  revalidateMetros();
  return { ok: true, slug: r.data.slug, active: r.data.active, keptOff: r.data.keptOff };
}

export async function setMetroActiveAction(slug: string, active: boolean): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await setMetroActive(supabaseAdmin, me.userId, { slug, active });
  if (!r.ok) return { ok: false, error: r.error };
  revalidateMetros();
  return { ok: true };
}

// Couple add-on prices and the referral reward (catalog-pricing.ts). Owner-only, like other prices.
export async function saveAddonPricingAction(input: AddonPricingInput): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveAddonPricing(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePricingPages();
  return { ok: true };
}

export async function saveReferralRewardAction(input: ReferralRewardInput): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveReferralReward(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePricingPages();
  return { ok: true };
}

// Homepage promos (home-promos-spec.md). Any admin can add, edit, switch on/off and delete.
function revalidatePromos() {
  revalidatePath("/admin/promos");
  revalidatePath("/");
}

export async function savePromoAction(input: PromoInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await savePromo(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePromos();
  return { ok: true, id: r.data.id };
}

export async function setPromoActiveAction(id: string, active: boolean): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await setPromoActive(supabaseAdmin, me.userId, { id, active });
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePromos();
  return { ok: true };
}

export async function deletePromoAction(id: string): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await deletePromo(supabaseAdmin, me.userId, { id });
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePromos();
  return { ok: true };
}

// Founder Members (founder-vendors-spec.md): spots, bonus and referrals needed. Owner-only, like prices.
export async function saveFounderProgramAction(input: FounderProgramInput): Promise<Result> {
  const me = await ownerOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveFounderProgram(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePricingPages();
  revalidatePath("/admin/promos");
  return { ok: true };
}
