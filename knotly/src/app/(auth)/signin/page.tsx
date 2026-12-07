// src/app/(auth)/signin/page.tsx — one sign-in for couples, vendors and admins.
// /signin?next=/wedding-vendors/… brings a couple back to the vendor page they were chatting on.
import type { Metadata } from "next";
import { AuthPanel } from "@/components/auth/AuthPanel";
import { redirectUnfinishedAccount } from "@/lib/unfinished-account";
import { safeReturnPath } from "@/lib/public-chat";
import { isPublicRelease, smsCodesEnabled } from "@/lib/release";
import { googleSignInEnabled } from "@/lib/oauth-state";

export const metadata: Metadata = { title: "Sign in · Knotly" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; error?: string | string[] }> }) {
  const { next, error } = await searchParams;
  await redirectUnfinishedAccount();
  return (
    <AuthPanel
      mode="signin"
      couplesOpen={isPublicRelease()}
      phoneEnabled={smsCodesEnabled()}
      googleEnabled={googleSignInEnabled()}
      notice={error === "google" ? "Google sign-in was cancelled or didn't finish. Try again or use your email." : undefined}
      coupleNext={safeReturnPath(Array.isArray(next) ? next[0] : next) ?? undefined}
    />
  );
}
