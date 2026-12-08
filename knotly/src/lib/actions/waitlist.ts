// src/lib/actions/waitlist.ts — "tell me when Knotly opens" (phased-launch-spec.md §5).
// Couples while PUBLIC_RELEASE is off; vendors whose coverage doesn't reach the Carolinas yet.
// Written with the service role (the table has no client policies). A repeat email is fine:
// the unique index absorbs it and the person sees the same thank-you, so nobody can probe the list.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";

export const JoinWaitlistInput = z.object({
  kind: z.enum(["couple", "vendor"]).default("couple"),
  email: z
    .string()
    .trim()
    .max(254, "That email is too long.")
    .pipe(z.email("Enter a valid email."))
    .transform((e) => e.toLowerCase()),
  weddingDate: z.iso.date().optional().or(z.literal("").transform(() => undefined)),
  city: z.string().trim().max(200).optional(),
  category: z.string().trim().max(60).optional(),
  source: z.string().trim().max(60).optional(),
  // The vendor page the couple came from (SEO pass 2). Ignored when it isn't a real id.
  vendorId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  // Honeypot: a hidden field people never fill in.
  website: z.string().max(0, "Something went wrong.").optional(),
});
export type JoinWaitlistInput = z.input<typeof JoinWaitlistInput>;

export async function joinWaitlist(admin: Sb, input: unknown) {
  const p = parseInput(JoinWaitlistInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const { error } = await admin.from("waitlist").insert({
    kind: i.kind,
    email: i.email,
    wedding_date: i.weddingDate ?? null,
    city: i.city || null,
    category: i.category || null,
    source: i.source || null,
    vendor_id: i.vendorId ?? null,
  });
  // 23505 = already on the list: same answer as a new signup.
  if (error && error.code !== "23505") {
    console.error("[waitlist]", error.code, error.message);
    return fail("Couldn't save that. Please try again.");
  }
  return ok({ joined: true });
}
