"use server";
// Server actions behind the vendor dashboard's forms. Each one re-checks who is signed in
// (and that they're a vendor), then calls the shared server function in src/lib/actions.
import { revalidatePath } from "next/cache";
import { refreshVendorPublicPages, vendorPlace } from "@/lib/vendor-public-refresh";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { removeAvatar, saveAvatar } from "@/lib/actions/avatar";
import { vendorOrError } from "@/lib/vendor-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendOneEmail } from "@/lib/email";
import { requestSiteUrl } from "@/lib/site";
import { coverageStripe, createBillingPortalSession, createWalletReloadSession, createWebsiteAssistantSession } from "@/lib/stripe";
import {
  addCoverageArea,
  keepCoverageArea,
  removeCoverageArea,
  type AddCoverageAreaInput,
} from "@/lib/actions/coverage-areas";
import { openBilling, rotateWidgetKey, saveWidget, startWebsiteAssistant, type SaveWidgetInput } from "@/lib/actions/website-assistant";
import { startWalletReload, type StartWalletReloadInput } from "@/lib/actions/wallet";
import { reportSpamLead, type ReportSpamInput } from "@/lib/actions/spam";
import {
  decideOutOfAreaLead,
  pageLeadTranscript,
  setPageLeadStatus,
  type DecideOutOfAreaLeadInput,
  type SetPageLeadStatusInput,
} from "@/lib/page-leads";
import { placeDetails } from "@/lib/places";
import { advanceWaves } from "@/lib/actions/posting";
import {
  cancelCategoryChange,
  passCategoryChangedLead,
  projectsToRefill,
  requestCategoryChange,
  type CategoryRequestIdInput,
  type RequestCategoryChangeInput,
  type ThreadIdInput,
} from "@/lib/actions/category-lock";
import { addSocialLink, removeSocialLink, type AddSocialLinkInput } from "@/lib/actions/social-links";
import { randomUUID } from "node:crypto";
import { markCallBooked, submitBusinessIdentity, verificationDocPath } from "@/lib/actions/verification";
import { applyReferralCode, setReferralCode } from "@/lib/referrals";
import { uploadProblem, uploadTicket, verifyUpload } from "@/lib/storage";
import type { BusinessIdentityForm } from "@/lib/verification";
import { cancelReviewRequest, sendReviewRequest } from "@/lib/actions/review-requests";
import {
  deletePackageAndAvatar,
  removePackageAvatar,
  requestPackageAvatarUpload,
  setPackageAvatar,
  type PackageIdInput,
  type RequestPackageAvatarUploadInput,
  type SetPackageAvatarInput,
} from "@/lib/actions/vendor-package-avatar";
import type { CancelReviewRequestInput, SendReviewRequestInput } from "@/lib/review-requests";
import {
  deleteAddOn,
  deleteTestimonial,
  publishProfile,
  saveAddOns,
  saveBusinessProfile,
  savePackages,
  saveServiceArea,
  type SaveServiceAreaInput,
  updateAddOn,
  updatePackage,
  type DeleteItemInput,
  type PublishProfileInput,
  type SaveAddOnsInput,
  type SaveBusinessProfileInput,
  type SavePackagesInput,
  type UpdateAddOnInput,
  type UpdatePackageInput,
} from "@/lib/actions/vendor-profile";
import {
  removeRule,
  saveAgentIdentity,
  saveCustomInstructions,
  saveRule,
  setAutonomy,
  type RemoveRuleInput,
  type SaveAgentIdentityInput,
  type SaveCustomInstructionsInput,
  type SaveRuleInput,
  type SetAutonomyInput,
} from "@/lib/actions/vendor-agent-settings";
import { resetFeedToken } from "@/lib/actions/calendar-feed";
import {
  saveConsultHours,
  setAvailability,
  type SaveConsultHoursInput,
  type SetAvailabilityInput,
} from "@/lib/actions/availability";

import {
  addPortfolioImage,
  addPortfolioVideo,
  deletePortfolioImage,
  deletePortfolioVideo,
  reorderPortfolio,
  requestPortfolioUpload,
  updatePortfolioImage,
  type AddPortfolioImageInput,
  type AddPortfolioVideoInput,
  type DeletePortfolioItemInput,
  type ReorderPortfolioInput,
  type RequestPortfolioUploadInput,
  type UpdatePortfolioImageInput,
} from "@/lib/actions/vendor-portfolio";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Runs a shared action as the signed-in vendor and refreshes the dashboard's pages. With
 * `publicPage`, the change is one couples see, so the cached public pages are refreshed too.
 */
async function run(
  fn: (sb: NonNullable<Awaited<ReturnType<typeof vendorOrError>>["sb"]>, userId: string) => Promise<{ ok: boolean; error?: string }>,
  publicPage = false
): Promise<Result> {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await fn(me.sb, me.userId);
  if (!r.ok) return { ok: false, error: r.error ?? "Something went wrong." };
  revalidatePath("/vendor/dashboard", "layout");
  if (publicPage) await refreshVendorPublicPages(me.userId, { notify: true });
  return { ok: true };
}
const runPublic = (fn: Parameters<typeof run>[0]) => run(fn, true);

// Review requests: ask a past client (by email, or a couple from Knotly) to write a review.
export async function sendReviewRequestAction(i: SendReviewRequestInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await sendReviewRequest(me.sb, me.userId, i, { admin: supabaseAdmin, send: sendOneEmail, siteUrl: await requestSiteUrl() });
  if (r.ok) revalidatePath("/vendor/dashboard/business");
  return r.ok ? { ok: true as const, emailed: r.data.emailed } : { ok: false as const, error: r.error };
}
export const cancelReviewRequestAction = async (i: CancelReviewRequestInput) => run((sb, u) => cancelReviewRequest(sb, u, i));

// The first save creates the business row, which is when the $10 signup credit can be granted.
export async function saveBusinessAction(i: SaveBusinessProfileInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const { data: before } = await me.sb.from("vendors").select("category").eq("id", me.userId).maybeSingle();
  const placeBefore = await vendorPlace(me.userId); // city, category or slug can change here
  const r = await saveBusinessProfile(me.sb, me.userId, i, { admin: supabaseAdmin });
  if (!r.ok) return { ok: false as const, error: r.error ?? "Something went wrong." };
  // A released vendor chose a new category: their unanswered old-category leads went read-only in
  // the database (vendors_category_switched), so those couples' next vendors in line are asked.
  const oldCategory = (before as { category?: string } | null)?.category;
  if (oldCategory && i.category && i.category !== oldCategory) {
    const projects = await projectsToRefill(supabaseAdmin, me.userId, oldCategory);
    if (projects.length) after(async () => {
      for (const id of projects) await advanceWaves(id).catch((e) => console.error("[category] refill", id, e));
    });
  }
  revalidatePath("/vendor/dashboard", "layout");
  await refreshVendorPublicPages(me.userId, { before: placeBefore, notify: true });
  return { ok: true as const, signupCreditCents: r.data.signupCreditCents };
}
// "What you do" change requests (vendor-category-lock-spec.md).
export const requestCategoryChangeAction = async (i: RequestCategoryChangeInput) =>
  run((sb, u) => requestCategoryChange(sb, u, i));
export const cancelCategoryChangeAction = async (i: CategoryRequestIdInput) => run((sb, u) => cancelCategoryChange(sb, u, i));
export const passCategoryChangedLeadAction = async (i: ThreadIdInput) => run((sb, u) => passCategoryChangedLead(sb, u, i));
export const saveServiceAreaAction = async (i: SaveServiceAreaInput) =>
  runPublic((sb, u) => saveServiceArea(sb, u, i, { lookupPlace: placeDetails }));
// Social links (vendor-social-links-knotly-score-spec.md). Google is looked up again on the server.
export const addSocialLinkAction = async (i: AddSocialLinkInput) =>
  runPublic((sb, u) => addSocialLink(sb, u, i, { lookupPlace: placeDetails }));
export const removeSocialLinkAction = async (id: string) => runPublic((sb, u) => removeSocialLink(sb, u, { id }));
export const publishAction = async (i: PublishProfileInput) => runPublic((sb, u) => publishProfile(sb, u, i));
export const deleteReviewAction = async (i: DeleteItemInput) => runPublic((sb, u) => deleteTestimonial(sb, u, i));

export const addPackagesAction = async (i: SavePackagesInput) => runPublic((sb, u) => savePackages(sb, u, i));
export const updatePackageAction = async (i: UpdatePackageInput) => runPublic((sb, u) => updatePackage(sb, u, i));
export const deletePackageAction = async (i: DeleteItemInput) => runPublic((sb, u) => deletePackageAndAvatar(sb, u, i));

// Package images: the browser gets an upload ticket, sends the file to storage, then sets it here.
export async function requestPackageAvatarUploadAction(i: RequestPackageAvatarUploadInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  return requestPackageAvatarUpload(me.sb, me.userId, i);
}
export const setPackageAvatarAction = async (i: SetPackageAvatarInput) => runPublic((sb, u) => setPackageAvatar(sb, u, i));
export const removePackageAvatarAction = async (i: PackageIdInput) => runPublic((sb, u) => removePackageAvatar(sb, u, i));
export const addAddOnsAction = async (i: SaveAddOnsInput) => runPublic((sb, u) => saveAddOns(sb, u, i));
export const updateAddOnAction = async (i: UpdateAddOnInput) => runPublic((sb, u) => updateAddOn(sb, u, i));
export const deleteAddOnAction = async (i: DeleteItemInput) => runPublic((sb, u) => deleteAddOn(sb, u, i));

export const setAutonomyAction = async (i: SetAutonomyInput) => run((sb, u) => setAutonomy(sb, u, i));
export const saveRuleAction = async (i: SaveRuleInput) => run((sb, u) => saveRule(sb, u, i));
export const removeRuleAction = async (i: RemoveRuleInput) => run((sb, u) => removeRule(sb, u, i));
export const saveCustomInstructionsAction = async (i: SaveCustomInstructionsInput) =>
  run((sb, u) => saveCustomInstructions(sb, u, i));
export const saveAgentIdentityAction = async (i: SaveAgentIdentityInput) => runPublic((sb, u) => saveAgentIdentity(sb, u, i));

// Portfolio: the browser gets upload tickets, sends the files to storage, then records them here.
export async function requestPortfolioUploadAction(i: RequestPortfolioUploadInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  return requestPortfolioUpload(me.sb, me.userId, i);
}
// The public page and listings read on each request, so the dashboard refresh is enough.
export const addPortfolioImageAction = async (i: AddPortfolioImageInput) => runPublic((sb, u) => addPortfolioImage(sb, u, i));
export const updatePortfolioImageAction = async (i: UpdatePortfolioImageInput) => runPublic((sb, u) => updatePortfolioImage(sb, u, i));
export const deletePortfolioImageAction = async (i: DeletePortfolioItemInput) => runPublic((sb, u) => deletePortfolioImage(sb, u, i));
export const reorderPortfolioAction = async (i: ReorderPortfolioInput) => runPublic((sb, u) => reorderPortfolio(sb, u, i));
export const addPortfolioVideoAction = async (i: AddPortfolioVideoInput) => runPublic((sb, u) => addPortfolioVideo(sb, u, i));
export const deletePortfolioVideoAction = async (i: DeletePortfolioItemInput) => runPublic((sb, u) => deletePortfolioVideo(sb, u, i));

export async function signOutAction() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/signin");
}

// The photo shows in the sidebar on every page the vendor can open (dashboard and Messages).
export async function uploadAvatarAction(form: FormData): Promise<Result> {
  const r = await run((sb, u) => saveAvatar(sb, u, form.get("avatar")));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
export async function removeAvatarAction(): Promise<Result> {
  const r = await run((sb, u) => removeAvatar(sb, u));
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export const resetCalendarLinkAction =async () => run((sb, u) => resetFeedToken(sb, u));
export const setAvailabilityAction =async (i: SetAvailabilityInput) => run((sb, u) => setAvailability(sb, u, i));
export const saveConsultHoursAction = async (i: SaveConsultHoursInput) => run((sb, u) => saveConsultHours(sb, u, i));

// Wallet reload: returns the Stripe Checkout URL; the browser goes there. The webhook credits it.
export async function startWalletReloadAction(i: StartWalletReloadInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await startWalletReload(me.sb, me.userId, i, { createSession: createWalletReloadSession, siteUrl: await requestSiteUrl() });
  return r.ok ? { ok: true as const, url: r.data.url } : { ok: false as const, error: r.error };
}

// Website Assistant add-on: Stripe Checkout (subscription with the trial), billing portal, widget settings.
export async function startWebsiteAssistantAction() {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await startWebsiteAssistant(me.sb, me.userId, { createSession: createWebsiteAssistantSession, siteUrl: await requestSiteUrl() });
  return r.ok ? { ok: true as const, url: r.data.url } : { ok: false as const, error: r.error };
}

export async function openBillingAction() {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await openBilling(me.sb, me.userId, { createPortal: createBillingPortalSession, siteUrl: await requestSiteUrl() });
  return r.ok ? { ok: true as const, url: r.data.url } : { ok: false as const, error: r.error };
}

export async function saveWidgetAction(i: SaveWidgetInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await saveWidget(supabaseAdmin, me.userId, i);
  if (r.ok) revalidatePath("/vendor/dashboard/agent");
  return r;
}

export async function rotateWidgetKeyAction() {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await rotateWidgetKey(supabaseAdmin, me.userId);
  if (r.ok) revalidatePath("/vendor/dashboard/agent");
  return r;
}

// Report a charged lead as spam (within 14 days). An admin reviews it; approval returns the fee.
export const reportSpamLeadAction = async (i: ReportSpamInput) => run((sb, u) => reportSpamLead(sb, u, i));

// Leads from the chat on the public page: contacted / converted / spam (spam may give the fee back).
export async function setPageLeadStatusAction(i: SetPageLeadStatusInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await setPageLeadStatus(me.sb, me.userId, i);
  if (!r.ok) return { ok: false as const, error: r.error };
  revalidatePath("/vendor/dashboard", "layout");
  return { ok: true as const, creditedCents: r.data.creditedCents };
}
/** Out-of-area page lead: unlock ($1, or locked until a reload) or pass (free). */
export async function decideOutOfAreaLeadAction(i: DecideOutOfAreaLeadInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await decideOutOfAreaLead(me.sb, me.userId, i);
  if (!r.ok) return { ok: false as const, error: r.error };
  revalidatePath("/vendor/dashboard", "layout");
  return { ok: true as const, status: r.data.status };
}
export async function pageLeadTranscriptAction(leadId: string) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await pageLeadTranscript(me.sb, leadId);
  return r.ok ? { ok: true as const, messages: r.data } : { ok: false as const, error: r.error };
}

// ---- Verification (vendor-referrals-verification-spec.md) ----------------------------------------

/** "Have a referral code?" — link this vendor to the vendor who referred them. */
export async function applyReferralCodeAction(code: string) {
  return run((sb) => applyReferralCode(sb, code));
}

/** "Edit code" on Refer a Friend: the vendor's own referral code. The old one keeps working. */
export async function setReferralCodeAction(code: string) {
  return run((sb) => setReferralCode(sb, code));
}

export async function markCallBookedAction() {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await markCallBooked(me.sb);
  revalidatePath("/vendor/dashboard", "layout");
  return r;
}

const DOC_EXT: Record<string, "pdf" | "jpg" | "png"> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

// The browser uploads the EIN letter straight to private storage with this one-time ticket.
export async function requestVerificationUploadAction(i: { contentType: string; bytes: number }) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const ext = DOC_EXT[String(i?.contentType)];
  const problem = ext ? uploadProblem("verification", i.contentType, Number(i.bytes)) : "Upload a PDF, JPG or PNG.";
  if (problem || !ext) return { ok: false as const, error: problem ?? "Upload a PDF, JPG or PNG." };
  const path = verificationDocPath(me.userId, ext, randomUUID());
  const ticket = await uploadTicket("verification", path, { contentType: i.contentType, bytes: Math.floor(i.bytes) });
  return { ok: true as const, data: { path, ticket } };
}

export async function submitBusinessIdentityAction(i: BusinessIdentityForm) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  if (typeof i?.docPath === "string" && i.docPath.startsWith(`${me.userId}/`)) {
    const bad = await verifyUpload("verification", i.docPath);
    if (bad) return { ok: false as const, error: bad };
  }
  const r = await submitBusinessIdentity(supabaseAdmin, me.userId, i);
  if (r.ok) revalidatePath("/vendor/dashboard", "layout");
  return r;
}

// Coverage areas (vendor-coverage-areas-spec.md): paid extra cities and metros. Billing changes
// go through Stripe on the server; vendor_coverage_areas is written with the service role after
// the caller is known to be this vendor. A change to areas also changes listing pages.
const coverageDeps = async () => ({ stripe: coverageStripe, siteUrl: await requestSiteUrl(), lookupPlace: placeDetails });

export async function addCoverageAreaAction(i: AddCoverageAreaInput) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await addCoverageArea(me.sb, supabaseAdmin, me.userId, i, await coverageDeps());
  if (!r.ok) {
    // The real price differs from the one shown: send it back so the vendor confirms it.
    if (r.error === "PRICE_CHANGED" && "priceCents" in r)
      return { ok: false as const, error: "PRICE_CHANGED", priceCents: r.priceCents as number, label: (r as { label?: string }).label ?? "" };
    return { ok: false as const, error: r.error };
  }
  if (!r.data.url) {
    revalidatePath("/vendor/dashboard/business");
    await refreshVendorPublicPages(me.userId, { notify: false });
  }
  return { ok: true as const, url: r.data.url, label: r.data.label };
}

export async function removeCoverageAreaAction(areaId: string) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await removeCoverageArea(supabaseAdmin, me.userId, { areaId }, await coverageDeps());
  if (!r.ok) return { ok: false as const, error: r.error };
  revalidatePath("/vendor/dashboard/business");
  return { ok: true as const, endsAt: r.data.endsAt };
}

export async function keepCoverageAreaAction(areaId: string) {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await keepCoverageArea(supabaseAdmin, me.userId, { areaId }, await coverageDeps());
  if (!r.ok) return { ok: false as const, error: r.error };
  revalidatePath("/vendor/dashboard/business");
  return { ok: true as const };
}

/** Stripe Customer Portal (card, invoices), back to the coverage section. */
export async function openCoverageBillingAction() {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const { data: vendor } = await me.sb.from("vendors").select("stripe_customer_id").eq("id", me.userId).maybeSingle();
  const customer = vendor?.stripe_customer_id as string | null | undefined;
  if (!customer) return { ok: false as const, error: "There's no billing to manage yet." };
  const s = await createBillingPortalSession(customer, `${await requestSiteUrl()}/vendor/dashboard/business#coverage-areas`);
  return s.ok ? { ok: true as const, url: s.url } : { ok: false as const, error: s.error };
}
