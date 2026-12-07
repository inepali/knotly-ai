// src/app/api/auth/signup/route.ts
// Step 1 of turning a guest into an account: attach an email/phone and send a code.
// The guest keeps the same user id, so their saved wedding comes along.
import { supabaseServer } from "@/lib/supabase/server";
import { z } from "zod";
import { Identifier, SignupRole, credential, fail, firstIssue } from "@/lib/auth";
import { COUPLES_NOT_OPEN, canCreateCouple, smsCodesEnabled } from "@/lib/release";
import { supabaseAdmin } from "@/lib/supabase/admin";

const NO_CODE_SENT =
  "We couldn't send your code right now. Please try again in a few minutes, or contact us at theknotly@gmail.com.";

// The role is optional here (older clients don't send it); /api/auth/verify checks it again.
const Body = z.intersection(Identifier, z.object({ role: SignupRole.optional() }));

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (parsed.data.method === "phone" && !smsCodesEnabled())
    return fail("Text codes aren't available yet. Please sign up with your email.");
  // Phase 1 (phased-launch-spec.md): no code is sent for a new couple account while couples are closed.
  if (parsed.data.role === "couple" && !canCreateCouple(parsed.data.method === "email" ? parsed.data.identifier : null))
    return Response.json({ ok: false, closed: true, error: COUPLES_NOT_OPEN }, { status: 403 });

  const sb = await supabaseServer();
  let {
    data: { user },
  } = await sb.auth.getUser();
  // Arriving from the sign-up page with no session: start the (anonymous) session here.
  // Supabase only lets an anonymous user attach an email/phone and set a password after
  // verifying it, so sign-up always passes through one.
  if (!user) {
    const { data, error } = await sb.auth.signInAnonymously();
    if (error || !data.user) {
      console.error("[auth/signup] anonymous start", error?.code, error?.message);
      return fail("Couldn't start sign-up. Please try again.");
    }
    user = data.user;
  }
  if (!user.is_anonymous) return fail("You're already signed in.");

  const { data: updated, error } = await sb.auth.updateUser(credential(parsed.data));
  if (error?.code === "email_exists" || error?.code === "phone_exists")
    return Response.json(
      { ok: false, exists: true, error: "You already have an account. Please sign in." },
      { status: 409 }
    );
  if (error) {
    console.error("[auth/signup]", error.code, error.message);
    if (error.code === "over_email_send_rate_limit" || error.code === "over_sms_send_rate_limit")
      return fail("Too many codes sent. Please wait a few minutes and try again.");
    // SMS provider (Twilio) or email sender (SMTP) not set up or failing.
    if (/twilio|sms provider|smtp|sending/i.test(error.message)) return fail(NO_CODE_SENT, 503);
    return fail(error.message);
  }
  // The email/phone must still be waiting for its code. If Supabase attached it straight away
  // ("Confirm email" turned off in Auth settings), no code was sent and the person would be stuck
  // on the code screen with a half-made account. Undo it and say so.
  const u = updated?.user;
  const attachedWithoutCode =
    parsed.data.method === "email"
      ? !!u?.email && !u?.new_email
      : !!u?.phone && !u?.new_phone;
  if (attachedWithoutCode && u) {
    console.error("[auth/signup] attached without a code: turn on Confirm email / Confirm phone in Supabase Auth");
    await sb.auth.signOut();
    const { error: delError } = await supabaseAdmin.auth.admin.deleteUser(u.id);
    if (delError) console.error("[auth/signup] cleanup", delError.message);
    return fail(NO_CODE_SENT, 503);
  }
  return Response.json({ ok: true });
}
