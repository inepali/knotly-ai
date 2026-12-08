// src/app/api/unsubscribe/onboarding/route.ts — "Stop onboarding emails" link in nudge emails
// (admin-dashboard-spec.md §5a). The link carries an HMAC of the user id (EMAIL_LINK_SECRET), so
// nobody can unsubscribe someone else. Account and billing emails are unaffected.
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { checkUnsubscribeToken } from "@/lib/admin/nudges";

const page = (title: string, text: string, status = 200) =>
  new Response(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#1f2937"><h1 style="font-size:1.25rem">${title}</h1><p>${text}</p><p><a href="/">Knotly</a></p></body>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } }
  );

export async function GET(req: Request) {
  const url = new URL(req.url);
  const u = url.searchParams.get("u") ?? "";
  const t = url.searchParams.get("t") ?? "";
  const secret = process.env.EMAIL_LINK_SECRET;
  if (!secret || !/^[0-9a-f-]{36}$/i.test(u) || !checkUnsubscribeToken(u, t, secret)) {
    return page("This link doesn't work", "It may be incomplete. Reply to any Knotly email and we'll stop onboarding emails for you.", 400);
  }
  const { error } = await db.rpc("set_onboarding_email_opt_out", { p_user: u });
  if (error) {
    console.error("[unsubscribe] onboarding", error.message);
    return page("Something went wrong", "Please try again in a minute.", 500);
  }
  return page("You're unsubscribed", "We won't send you any more onboarding tips. Emails about your account, leads and billing still arrive.");
}
