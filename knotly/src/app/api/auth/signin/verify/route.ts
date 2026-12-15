// src/app/api/auth/signin/verify/route.ts — AU-1.2, AU-1.9 (docs/specs/auth-login-spec.md)
// Sign in with a code, step 2: check the code (which signs the person in), then finish like a
// password sign-in: look up the role, fold in this visit's guest wedding, claim public-page chats.
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { Identifier, fail, firstIssue } from "@/lib/auth";
import { completeSignIn } from "@/lib/auth-session";
import { claimChatsFromCookies } from "@/lib/public-chat-session";

const Body = z.intersection(
  Identifier,
  z.object({ code: z.string().regex(/^\d{6,10}$/, "Enter the code we sent you.") })
);

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { method, identifier, code } = parsed.data;

  const sb = await supabaseServer();
  const {
    data: { user: before },
  } = await sb.auth.getUser();
  const guestId = before?.is_anonymous ? before.id : null;

  const { data, error } =
    method === "email"
      ? await sb.auth.verifyOtp({ email: identifier.toLowerCase(), token: code, type: "email" })
      : await sb.auth.verifyOtp({ phone: identifier, token: code, type: "sms" });
  if (error || !data.user) return fail("That code didn't work. Check it or request a new one.");

  const done = await completeSignIn(guestId, data.user.id);
  // Chats from vendors' public pages on this device move into Messages (couples only; checked in SQL).
  await claimChatsFromCookies(data.user.id);
  return Response.json({ ok: true, ...done });
}
