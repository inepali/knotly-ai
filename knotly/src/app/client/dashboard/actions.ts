"use server";
// Server actions behind the couple dashboard's forms. Each one re-checks who is signed in,
// then calls the shared function in src/lib/actions (the shared server functions).
import { revalidatePath } from "next/cache";
import { refreshVendorPublicPages } from "@/lib/vendor-public-refresh";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { removeAvatar, saveAvatar } from "@/lib/actions/avatar";
import { coupleOrError } from "@/lib/couple-session";
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { refreshVendorEmbedding } from "@/lib/embeddings";
import { placeDetails } from "@/lib/places";
import { submitClientReview } from "@/lib/actions/review-requests";
import type { WriteReviewInput } from "@/lib/review-requests";
import { startAddonCheckout } from "@/lib/actions/addons";
import {
  deleteEvent,
  deleteHousehold,
  importHouseholds,
  saveEvent,
  saveHousehold,
  setGuestCountFromList,
  type DeleteHouseholdInput,
  type HouseholdInput,
  type ImportHouseholdsInput,
  type SaveEventInput,
  setEventVisibility,
  type EventVisibilityInput,
} from "@/lib/actions/guests";
import {
  addSitePhoto,
  checkSlug,
  moveSitePhoto,
  publishSite,
  removeSitePhoto,
  requestSitePhotoUpload,
  saveSite,
  setSitePassword,
  type PublishSiteInput,
  type SaveSiteInput,
  type SetSitePasswordInput,
  type SitePhotoInput,
  type SitePhotoRef,
  type SiteUploadInput,
  applyTraditions,
} from "@/lib/actions/website";
import {
  addSubtask,
  addTask,
  removeTask,
  setSubtask,
  setTaskReminders,
  updateTask,
  type AddTaskInput,
  type UpdateTaskInput,
} from "@/lib/actions/checklist";
import { saveRsvpSettings, sendRsvpReminders, type SaveRsvpSettingsInput } from "@/lib/actions/rsvp";
import { notify, sendEmailBatch, sendPartnerInviteEmail, sendRsvpReminder } from "@/lib/email";
import { saveDesign, sendInvitations, type SaveDesignInput, type SendInvitationsInput } from "@/lib/actions/invitations";
import {
  deleteGiftNote,
  deleteRegistryFund,
  deleteRegistryItem,
  deleteRegistryLink,
  removeClaim,
  saveRegistryFund,
  saveRegistryIntro,
  saveRegistryItem,
  saveRegistryLink,
  type IdInput,
  type IntroInput,
  type SaveFundInput,
  type SaveItemInput,
  type SaveLinkInput,
} from "@/lib/actions/registry";
import { addTables, deleteTable, saveTable, setSeats, type AddTablesInput, type SaveTableInput, type SetSeatsInput, type TableIdInput } from "@/lib/actions/seating";
import { deletePhotos, moderatePhotos, setPhotoSettings, type DeletePhotosInput, type ModerateInput, type PhotoSettingsInput } from "@/lib/actions/photo-share";
import {
  acceptPartnerInvite,
  cancelPartnerInvite,
  invitePartner,
  leaveWedding,
  removePartner,
  type InvitePartnerInput,
} from "@/lib/actions/partner";
import { coupleEmails } from "@/lib/couple-members";
import {
  applyTimelineTemplate,
  deleteTimelineContact,
  deleteTimelineItem,
  resetTimelineLink,
  saveTimelineContact,
  saveTimelineItem,
  type SaveTimelineContactInput,
  type SaveTimelineItemInput,
  type TimelineTemplateInput,
  type TimelineIdInput,
} from "@/lib/actions/timeline";
import {
  deleteShot,
  moveShot,
  resetShotListLink,
  resetShotStarter,
  saveShot,
  saveShotSettings,
  setShotHidden,
  setShotPack,
  setShotShare,
  type HideShotInput,
  type MoveShotInput,
  type SaveShotInput,
  type ShotIdInput,
  type ShotPackInput,
  type ShotSettingsInput,
  type ShotShareInput,
} from "@/lib/actions/shot-list";
import { deleteGift, importFromRegistry, markThanked, saveGift, type GiftIdInput, type SaveGiftInput, type ThankedInput } from "@/lib/actions/thank-you";
import { createCheckoutSession } from "@/lib/stripe";
import { requestSiteUrl, siteUrl } from "@/lib/site";
import { getProject, saveWeddingForm, type SaveWeddingFormInput } from "@/lib/actions/wedding";
import { requireWeddingPhone, saveWeddingContact, type SaveContactInput } from "@/lib/actions/couple-contact";
import { advanceWaves, postProject, requestMoreEstimates } from "@/lib/actions/posting";
import { saveVenueDetails, type SaveVenueDetailsInput } from "@/lib/actions/venue";
import { deletePartyMember, savePartyMember, type DeletePartyMemberInput, type SavePartyMemberInput } from "@/lib/actions/wedding-party";
import type { PartyMember } from "@/lib/wedding-party";
import {
  applyDefaultBudgetSplit,
  planBudget,
  recordBooking,
  type PlanBudgetInput,
  type RecordBookingInput,
} from "@/lib/actions/budget";

type Result = { ok: true } | { ok: false; error: string };
const DASH = "/client/dashboard";

function refresh() {
  revalidatePath(DASH, "layout");
}

export async function signOutAction() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/signin");
}

export async function uploadAvatarAction(formData: FormData): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveAvatar(me.sb, me.userId, formData.get("avatar"));
  if (!r.ok) return r;
  revalidatePath("/", "layout"); // the photo also shows in the sidebar on Messages
  return { ok: true };
}

export async function removeAvatarAction(): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await removeAvatar(me.sb, me.userId);
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Our Wedding's input, plus the owner's phone and contact preferences from The basics. */
export type OurWeddingInput = SaveWeddingFormInput & { contact?: SaveContactInput };

/** Save Our Wedding. A new venue/area on a posted wedding re-measures vendors not yet answered. */
async function saveWedding(sb: Parameters<typeof saveWeddingForm>[0], userId: string, input: OurWeddingInput) {
  const r = await saveWeddingForm(sb, userId, input, { lookupPlace: placeDetails });
  // The owner's phone (required before asking vendors) and no-text / no-call choices.
  if (r.ok && input.contact) {
    const c = await saveWeddingContact(sb, userId, input.contact);
    if (!c.ok) return c;
  }
  // A raised "Vendors" count on a posted wedding asks the next vendors in line (safe to repeat).
  if (r.ok && r.data.wedding.posted_at && input.needBudgets?.some((b) => b.cap !== undefined)) {
    const id = r.data.wedding.id as string;
    after(() => advanceWaves(id));
  }
  if (r.ok && r.data.locationChanged && r.data.wedding.posted_at) {
    const { error } = await supabaseAdmin.rpc("refresh_project_distances", { p_project: r.data.wedding.id });
    if (error) console.error("[wedding] refresh distances", error.message);
  }
  return r;
}

export async function saveWeddingAction(input: OurWeddingInput): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveWedding(me.sb, me.userId, input);
  if (!r.ok) return r;
  refresh();
  return { ok: true };
}

/** Where the wedding is, as the Venue page sends it. Only these fields go to the wedding save. */
export type VenueLocationInput = Pick<SaveWeddingFormInput, "venue" | "venuePlaceId" | "venueNotBooked" | "area" | "areaPlaceId" | "placesSession">;

/**
 * Save the Venue page: the venue/area goes through the Our Wedding save (same columns, same
 * distance refresh), then the details. Both pages then show the same venue.
 */
export async function saveVenueAction(location: VenueLocationInput, details: SaveVenueDetailsInput): Promise<Result & { needBooked?: boolean }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const loc = await saveWedding(me.sb, me.userId, {
    venue: location.venue,
    venuePlaceId: location.venuePlaceId,
    venueNotBooked: location.venueNotBooked,
    area: location.area,
    areaPlaceId: location.areaPlaceId,
    placesSession: location.placesSession,
  });
  if (!loc.ok) return loc;
  const r = await saveVenueDetails(me.sb, me.userId, details, { lookupPlace: placeDetails });
  if (!r.ok) return r;
  refresh();
  return { ok: true, needBooked: r.data.needBooked };
}

/** Wedding Party: add or edit a member. Returns the saved row so the board updates in place. */
export async function savePartyMemberAction(input: SavePartyMemberInput): Promise<Result & { member?: PartyMember }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await savePartyMember(me.sb, me.userId, input);
  if (!r.ok) return r;
  revalidatePath(`${DASH}/wedding-party`);
  return { ok: true, member: r.data.member };
}

export async function deletePartyMemberAction(input: DeletePartyMemberInput): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await deletePartyMember(me.sb, me.userId, input);
  if (!r.ok) return r;
  revalidatePath(`${DASH}/wedding-party`);
  return { ok: true };
}

/** Save the form, then post it, so "Post to vendors" always posts what's on screen. */
export async function saveAndPostAction(input: OurWeddingInput): Promise<Result & { matched?: Record<string, number> }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const saved = await saveWedding(me.sb, me.userId, input);
  if (!saved.ok) return saved;
  // No vendor is asked until the owner's phone is on file (no way to skip; only texts/calls opt out).
  const phone = await requireWeddingPhone(me.sb);
  if (!phone.ok) return phone;
  const posted = await postProject(me.sb, me.userId);
  if (!posted.ok) return posted;
  refresh();
  return { ok: true, matched: posted.data.matched };
}

export async function moreEstimatesAction(category: string): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const phone = await requireWeddingPhone(me.sb);
  if (!phone.ok) return phone;
  const r = await requestMoreEstimates(me.sb, me.userId, { category });
  if (!r.ok) return r;
  refresh();
  return { ok: true };
}

/** Our Wedding → "How many per category": estimates + direct requests together. */
export async function planBudgetAction(input: PlanBudgetInput): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await planBudget(me.sb, me.userId, input);
  if (!r.ok) return r;
  refresh();
  return { ok: true };
}

export async function suggestBudgetAction(): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await applyDefaultBudgetSplit(me.sb, me.userId);
  if (!r.ok) return r;
  refresh();
  return { ok: true };
}

export async function recordBookingAction(input: RecordBookingInput): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await recordBooking(me.sb, me.userId, input);
  if (!r.ok) return r;
  refresh();
  return { ok: true };
}

// Add-ons: Stripe Checkout. Returns the hosted checkout URL; the browser goes there.
export async function startAddonCheckoutAction(keys: string[]): Promise<Result & { url?: string }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await startAddonCheckout(me.sb, me.userId, { keys }, { createSession: createCheckoutSession, siteUrl: await requestSiteUrl() });
  return r.ok ? { ok: true, url: r.data.url } : r;
}

// Guest List (free). Each action re-checks the signed-in couple; RLS keeps rows to their own wedding.
type Shared<I> = (sb: NonNullable<Awaited<ReturnType<typeof coupleOrError>>["sb"]>, userId: string, input: I) => Promise<{ ok: boolean; error?: string }>;
async function asCouple<I>(fn: Shared<I>, input: I): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await fn(me.sb, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error ?? "Something went wrong." };
  refresh();
  return { ok: true };
}
export const saveHouseholdAction = async (i: HouseholdInput) => asCouple(saveHousehold, i);
export const deleteHouseholdAction = async (i: DeleteHouseholdInput) => asCouple(deleteHousehold, i);
export const importHouseholdsAction = async (i: ImportHouseholdsInput) => asCouple(importHouseholds, i);
export const applyGuestCountAction = async () => asCouple((sb, u) => setGuestCountFromList(sb, u), undefined);
export const saveEventAction = async (i: SaveEventInput) => asCouple(saveEvent, i);
export const deleteEventAction = async (i: DeleteHouseholdInput) => asCouple(deleteEvent, i);
export const setEventVisibilityAction = async (i: EventVisibilityInput) => {
  const r = await asCouple(setEventVisibility, i);
  if (r.ok) revalidatePath("/w/[slug]", "page");
  return r;
};

// Tasks & Checklist (free). RLS keeps tasks to the couple's own wedding.
export const addTaskAction = async (i: AddTaskInput) => asCouple(addTask, i);
export const updateTaskAction = async (i: UpdateTaskInput) => asCouple(updateTask, i);
export const removeTaskAction = async (id: string) => asCouple(removeTask, { id });
export const addSubtaskAction = async (itemId: string, title: string) => asCouple(addSubtask, { itemId, title });
export const setSubtaskAction = async (id: string, change: { done?: boolean; remove?: boolean }) => asCouple(setSubtask, { id, ...change });
export const setTaskRemindersAction = async (on: boolean) => asCouple(setTaskReminders, { on });

// Wedding Website (add-on). RLS also refuses writes without an active add-on.
export const saveSiteAction = async (i: SaveSiteInput) => asCouple(saveSite, i);
/** Add tradition packs (events, "Our traditions", FAQs) to the couple's site. */
export const applyTraditionsAction = async (packs: string[]) => {
  const r = await asCouple(applyTraditions, { packs });
  if (r.ok) revalidatePath("/w/[slug]", "page");
  return r;
};
export const checkSlugAction = async (slug: string) => asCouple(checkSlug, { slug });
export const setSitePasswordAction = async (i: SetSitePasswordInput) => asCouple(setSitePassword, i);
export const publishSiteAction = async (i: PublishSiteInput) => {
  const r = await asCouple(publishSite, i);
  if (r.ok) revalidatePath("/w/[slug]", "page");
  return r;
};
// Returns data (the upload ticket) and doesn't refresh, unlike asCouple.
export async function requestSitePhotoUploadAction(i: SiteUploadInput) {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  return requestSitePhotoUpload(me.sb, me.userId, i);
}
export const addSitePhotoAction = async (i: SitePhotoInput) => asCouple(addSitePhoto, i);
export const removeSitePhotoAction = async (i: SitePhotoRef) => asCouple(removeSitePhoto, i);
export const moveSitePhotoAction = async (i: SitePhotoRef) => asCouple(moveSitePhoto, i);

// RSVP (add-on).
export const saveRsvpSettingsAction = async (i: SaveRsvpSettingsInput) => asCouple(saveRsvpSettings, i);
export async function sendRsvpRemindersAction(): Promise<Result & { sent?: number }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await sendRsvpReminders(me.sb, me.userId, { send: sendRsvpReminder, siteUrl: await requestSiteUrl() });
  if (!r.ok) return r;
  refresh();
  return { ok: true, sent: r.data.sent };
}

// Gift Registry (add-on).
export const saveRegistryIntroAction = async (i: IntroInput) => asCouple(saveRegistryIntro, i);
export const saveRegistryLinkAction = async (i: SaveLinkInput) => asCouple(saveRegistryLink, i);
export const deleteRegistryLinkAction = async (i: IdInput) => asCouple(deleteRegistryLink, i);
export const saveRegistryFundAction = async (i: SaveFundInput) => asCouple(saveRegistryFund, i);
export const deleteRegistryFundAction = async (i: IdInput) => asCouple(deleteRegistryFund, i);
export const saveRegistryItemAction = async (i: SaveItemInput) => asCouple(saveRegistryItem, i);
export const deleteRegistryItemAction = async (i: IdInput) => asCouple(deleteRegistryItem, i);
export const removeClaimAction = async (i: IdInput) => asCouple(removeClaim, i);
export const deleteGiftNoteAction = async (i: IdInput) => asCouple(deleteGiftNote, i);

// Save-the-Dates & Invitations (add-on).
export const saveDesignAction = async (i: SaveDesignInput) => asCouple(saveDesign, i);
export async function sendInvitationsAction(i: SendInvitationsInput): Promise<Result & { sent?: number; failed?: number }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await sendInvitations(me.sb, me.userId, i, { sendBatch: sendEmailBatch, siteUrl: await requestSiteUrl() });
  if (!r.ok) return r;
  refresh();
  return { ok: true, sent: r.data.sent, failed: r.data.failed };
}

// Seating Chart (add-on).
export const saveTableAction = async (i: SaveTableInput) => asCouple(saveTable, i);
export const addTablesAction = async (i: AddTablesInput) => asCouple(addTables, i);
export const deleteTableAction = async (i: TableIdInput) => asCouple(deleteTable, i);
export const setSeatsAction = async (i: SetSeatsInput) => asCouple(setSeats, i);

// Guest Photo Sharing (add-on).
export const setPhotoSettingsAction = async (i: PhotoSettingsInput) => asCouple(setPhotoSettings, i);
export const moderatePhotosAction = async (i: ModerateInput) => asCouple(moderatePhotos, i);
export const deletePhotosAction = async (i: DeletePhotosInput) => asCouple(deletePhotos, i);

// Thank-You Tracker (add-on).
export const saveGiftAction = async (i: SaveGiftInput) => asCouple(saveGift, i);
export const markThankedAction = async (i: ThankedInput) => asCouple((sb, u, x) => markThanked(sb, u, x), i);
export const deleteGiftAction = async (i: GiftIdInput) => asCouple(deleteGift, i);
export async function importGiftsAction(): Promise<Result & { added?: number; matched?: number }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await importFromRegistry(me.sb, me.userId);
  if (!r.ok) return r;
  refresh();
  return { ok: true, ...r.data };
}

// Reviews a vendor asked this couple for. Written as "Verified Knotly client".
export async function submitClientReviewAction(i: WriteReviewInput & { requestId: string }) {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await submitClientReview(me.sb, supabaseAdmin, me.userId, i);
  if (!r.ok) return { ok: false as const, error: r.error };
  after(() => refreshVendorEmbedding(r.data.vendorId));
  await refreshVendorPublicPages(r.data.vendorId); // show the new review on the cached public page
  revalidatePath("/client/dashboard", "layout");
  return { ok: true as const };
}

// Wedding-Day Timeline (add-on).
async function asCoupleData<I, T>(fn: (sb: NonNullable<Awaited<ReturnType<typeof coupleOrError>>["sb"]>, userId: string, input: I) => Promise<{ ok: true; data: T } | { ok: false; error: string }>, input: I) {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await fn(me.sb, me.userId, input);
  if (!r.ok) return { ok: false as const, error: r.error };
  refresh();
  return { ok: true as const, data: r.data };
}
export const saveTimelineItemAction = async (i: SaveTimelineItemInput) => asCoupleData(saveTimelineItem, i);
export const deleteTimelineItemAction = async (i: TimelineIdInput) => asCouple(deleteTimelineItem, i);
export const applyTimelineTemplateAction = async (i: TimelineTemplateInput) => asCouple(applyTimelineTemplate, i);
export const saveTimelineContactAction = async (i: SaveTimelineContactInput) => asCouple(saveTimelineContact, i);
export const deleteTimelineContactAction = async (i: TimelineIdInput) => asCouple(deleteTimelineContact, i);
export const resetTimelineLinkAction = async () => asCouple((sb, u) => resetTimelineLink(sb, u), undefined);

// Photo Shot List (add-on).
export const saveShotAction = async (i: SaveShotInput) => asCoupleData(saveShot, i);
export const deleteShotAction = async (i: ShotIdInput) => asCoupleData(deleteShot, i);
export const setShotHiddenAction = async (i: HideShotInput) => asCouple(setShotHidden, i);
export const moveShotAction = async (i: MoveShotInput) => asCouple(moveShot, i);
export const resetShotStarterAction = async () => asCouple((sb, u) => resetShotStarter(sb, u), undefined);
export const saveShotSettingsAction = async (i: ShotSettingsInput) => asCouple(saveShotSettings, i);
export const setShotPackAction = async (i: ShotPackInput) => asCouple(setShotPack, i);
export const setShotShareAction = async (i: ShotShareInput) => asCouple(setShotShare, i);
export const resetShotListLinkAction = async () => asCouple((sb, u) => resetShotListLink(sb, u), undefined);

// Partner access (couple-partner-access-spec.md).
export async function invitePartnerAction(i: InvitePartnerInput) {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const [{ data: profile }, project] = await Promise.all([
    me.sb.from("profiles").select("full_name, email").eq("id", me.userId).maybeSingle(),
    getProject(me.sb, me.userId),
  ]);
  const inviterName = profile?.full_name?.trim().split(/\s+/)[0] || profile?.email?.split("@")[0] || "Your partner";
  const r = await invitePartner(me.sb, i, {
    send: (to, link, who, names) => sendPartnerInviteEmail({ to, link, inviterName: who, names }),
    baseUrl: siteUrl(),
    inviterName,
    names: (project?.partner_names as string | null) ?? null,
  });
  if (!r.ok) return { ok: false as const, error: r.error };
  refresh();
  return { ok: true as const };
}
export const cancelPartnerInviteAction = async () => asCouple((sb) => cancelPartnerInvite(sb), undefined);
export const removePartnerAction = async () => asCouple((sb) => removePartner(sb), undefined);
export async function leaveWeddingAction() {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await leaveWedding(me.sb);
  if (!r.ok) return { ok: false as const, error: r.error };
  redirect("/client/dashboard/our-wedding");
}

/** From /join-wedding/[token]: join as partner, tell the other partner, land on Our Wedding. */
export async function acceptPartnerInviteAction(token: string) {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const r = await acceptPartnerInvite(supabaseAdmin, me.userId, token);
  if (!r.ok) return { ok: false as const, error: r.error };
  const project = await getProject(me.sb, me.userId);
  if (project) {
    const { data: prof } = await supabaseAdmin.from("profiles").select("full_name, email").eq("id", me.userId).maybeSingle();
    const who = prof?.full_name?.trim() || prof?.email || "Your partner";
    for (const to of await coupleEmails(project.id as string, me.userId))
      await notify(to, `${who} joined your wedding on Knotly`, `${who} accepted your invite and can now plan with you.`, `${siteUrl()}/client/dashboard/our-wedding`).catch(() => {});
  }
  refresh();
  redirect("/client/dashboard/our-wedding?joined=1");
}
