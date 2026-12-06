// src/lib/actions/social-links.ts — the vendor's social links (Business page). Vendors add and
// remove their own (RLS); only Knotly marks one confirmed. Google is a place id picked from search.
import { z } from "zod";
import { cleanLink, MAX_SOCIAL_LINKS, type Platform } from "@/lib/social-links";
import { fail, ok, parseInput, type Sb } from "./result";

export type SocialLink = {
  id: string;
  platform: Platform;
  url: string | null;
  handle: string | null;
  label: string | null;
  status: "added" | "confirmed";
};

const PlatformKey = z.enum([
  "google", "instagram", "facebook", "tiktok", "youtube", "pinterest",
  "theknot", "weddingwire", "zola", "yelp", "vimeo", "other",
]);

export const AddSocialLinkInput = z.union([
  z.object({ platform: PlatformKey.exclude(["google"]).nullable().optional(), url: z.string().max(500) }),
  z.object({
    platform: z.literal("google"),
    placeId: z.string().regex(/^[A-Za-z0-9_-]{10,300}$/, "Pick your business from the list."),
    placesSession: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).nullable().optional(),
  }),
]);
export type AddSocialLinkInput = z.input<typeof AddSocialLinkInput>;

export type LookupBusiness = (
  placeId: string,
  kind: "venue",
  sessionToken?: string | null
) => Promise<{ placeId: string; label: string } | null>;

export async function listSocialLinks(sb: Sb, userId: string): Promise<SocialLink[]> {
  const { data } = await sb
    .from("vendor_social_links")
    .select("id, platform, url, handle, label, status")
    .eq("vendor_id", userId)
    .order("created_at");
  return (data ?? []) as SocialLink[];
}

export async function addSocialLink(sb: Sb, userId: string, input: unknown, deps: { lookupPlace?: LookupBusiness } = {}) {
  const p = parseInput(AddSocialLinkInput, input);
  if (!p.ok) return p;
  const i = p.data;

  const { count } = await sb.from("vendor_social_links").select("id", { count: "exact", head: true }).eq("vendor_id", userId);
  if ((count ?? 0) >= MAX_SOCIAL_LINKS) return fail(`You can add up to ${MAX_SOCIAL_LINKS} links.`);

  let row: Record<string, unknown>;
  if ("placeId" in i) {
    if (!deps.lookupPlace) return fail("Business search isn't available right now. Try again later.");
    const place = await deps.lookupPlace(i.placeId, "venue", i.placesSession);
    if (!place) return fail("We couldn't find that business on Google. Pick it from the list again.");
    row = { vendor_id: userId, platform: "google", place_id: place.placeId, label: place.label };
  } else {
    const c = cleanLink(i.url, i.platform ?? null);
    if ("error" in c) return fail(c.error);
    row = { vendor_id: userId, platform: c.platform, url: c.url, handle: c.handle };
  }

  const { data, error } = await sb
    .from("vendor_social_links")
    .insert(row)
    .select("id, platform, url, handle, label, status")
    .single();
  if (error?.code === "23505") return fail("You've already added that one.");
  if (error?.code === "23503") return fail("Save your business details first.");
  if (error) return fail(error.message);
  return ok(data as SocialLink);
}

export const RemoveSocialLinkInput = z.object({ id: z.uuid("Link not found.") });

export async function removeSocialLink(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(RemoveSocialLinkInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb.from("vendor_social_links").delete().eq("id", p.data.id).eq("vendor_id", userId).select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Link not found.");
  return ok({ removed: p.data.id });
}
