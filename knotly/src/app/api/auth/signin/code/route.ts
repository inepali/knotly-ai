// src/app/api/auth/signin/code/route.ts — AU-1.2, AU-1.4, AU-1.8 (docs/specs/auth-login-spec.md)
// Sign in with a code, step 1: send a one-time code to an existing account's email or phone.
// The reply is the same whether or not an account exists (shouldCreateUser: false sends nothing
// to a stranger), so this can't be used to find out who has a Knotly account.
import { supabaseServer } from "@/lib/supabase/server";
import { Identifier, credential, fail, firstIssue } from "@/lib/auth";

export async function POST(req: Request) {
  const parsed = Identifier.safeParse(await req.json());
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithOtp({
    ...credential(parsed.data),
    options: { shouldCreateUser: false },
  } as Parameters<typeof sb.auth.signInWithOtp>[0]);

  if (error?.code === "over_email_send_rate_limit" || error?.code === "over_sms_send_rate_limit" || error?.status === 429)
    return fail("Too many codes sent. Please wait a few minutes and try again.", 429);
  // Anything else (including "no such user") is logged, not shown.
  if (error) console.error("[auth/signin/code]", error.code, error.message);

  return Response.json({ ok: true });
}
