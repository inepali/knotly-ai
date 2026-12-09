// /join-wedding/[token] — the link in a partner invite email. Shows whose wedding it is and lets
// the invited person join after signing in or creating an account with the invited email.
// Spec: couple-partner-access-spec.md.
import type { Metadata } from "next";
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { ACCEPT_ERRORS, hashInviteToken, isInviteToken, maskEmail } from "@/lib/actions/partner";
import { weddingDateLabel } from "@/lib/timeline";
import JoinWeddingButton from "@/components/auth/JoinWeddingButton";

export const metadata: Metadata = { title: "Join your wedding · Knotly", robots: { index: false, follow: false } };

type Peek = { status: string; email: string; invited_name: string | null; inviter_name: string; partner_names: string | null; wedding_date: string | null };

function Frame({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-md px-4 py-16 text-center">{children}</main>;
}

export default async function JoinWeddingPage(props: PageProps<"/join-wedding/[token]">) {
  const { token } = await props.params;
  const { data } = isInviteToken(token)
    ? await supabaseAdmin.rpc("partner_invite_peek", { p_token_hash: hashInviteToken(token) }).maybeSingle()
    : { data: null };
  const invite = data as Peek | null;
  if (!invite || invite.status !== "pending") {
    return (
      <Frame>
        <h1 className="font-display text-xl font-semibold">This invite can&apos;t be used</h1>
        <p className="mt-2 text-sm text-gray-600">{ACCEPT_ERRORS[invite?.status ?? "not_found"] ?? ACCEPT_ERRORS.not_found}</p>
      </Frame>
    );
  }

  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const signedIn = user && !user.is_anonymous ? user : null;
  const { data: profile } = signedIn ? await sb.from("profiles").select("role, email").eq("id", signedIn.id).maybeSingle() : { data: null };
  const here = `/join-wedding/${token}`;
  const date = weddingDateLabel(invite.wedding_date);

  return (
    <Frame>
      <p className="text-xs font-semibold tracking-[0.2em] text-gray-500 uppercase">You&apos;re invited</p>
      <h1 className="font-display mt-2 text-2xl font-semibold">{invite.partner_names || "Your wedding"}</h1>
      {date && <p className="mt-1 text-sm text-gray-600">{date}</p>}
      <p className="mt-4 text-sm text-gray-700">
        {invite.inviter_name} invited you to plan together on Knotly. You&apos;ll both see and edit the same wedding: guests,
        budget, vendors and messages.
      </p>

      <div className="mt-8">
        {!signedIn ? (
          <>
            <p className="text-sm text-gray-600">
              Use <strong>{maskEmail(invite.email)}</strong>, the email the invite was sent to.
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <Link href={`/signup?role=couple&next=${encodeURIComponent(here)}`} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-800">
                Create my account
              </Link>
              <Link href={`/signin?next=${encodeURIComponent(here)}`} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:border-gray-400">
                I have an account
              </Link>
            </div>
          </>
        ) : profile?.role !== "couple" ? (
          <p className="text-sm text-gray-700">{ACCEPT_ERRORS.not_couple}</p>
        ) : (
          <>
            <p className="text-sm text-gray-600">Signed in as {profile?.email ?? signedIn.email}.</p>
            <JoinWeddingButton token={token} />
          </>
        )}
      </div>
    </Frame>
  );
}
