// src/app/api/auth/verify/route.ts
// Step 2 of sign-up: check the code, then set the password and record terms.
// Supabase only lets an anonymous user set a password after the email/phone is verified.
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { Identifier, Password, SignupRole, fail, firstIssue } from "@/lib/auth";
import { finishAccount } from "@/lib/auth-finish";
import { COUPLES_NOT_OPEN, canCreateCouple } from "@/lib/release";

const Body = z.intersection(
  Identifier,
  z.object({
    code: z.string().regex(/^\d{6,10}$/, "Enter the code we sent you."),
    password: Password,
    acceptedTerms: z.literal(true, "Please accept the terms."),
    role: SignupRole.default("couple"),
  })
);

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { method, identifier, code, password, role } = parsed.data;
  // Phase 1 (phased-launch-spec.md): the real gate. An existing admin keeps their role below.
  if (role === "couple" && !canCreateCouple(method === "email" ? identifier : null))
    return Response.json({ ok: false, closed: true, error: COUPLES_NOT_OPEN }, { status: 403 });

  const sb = await supabaseServer();
  const { data, error } =
    method === "email"
      ? await sb.auth.verifyOtp({ email: identifier.toLowerCase(), token: code, type: "email_change" })
      : await sb.auth.verifyOtp({ phone: identifier, token: code, type: "phone_change" });
  if (error || !data.user) return fail("That code didn't work. Check it or request a new one.");

  const { error: pwError } = await sb.auth.updateUser({ password });
  if (pwError) {
    console.error("[auth/verify] password", pwError.code, pwError.message);
    return fail(pwError.message);
  }

  const { role: finalRole, claimedChats } = await finishAccount(data.user.id, { role, method, identifier });
  return Response.json({ ok: true, role: finalRole, claimedChats });
}
