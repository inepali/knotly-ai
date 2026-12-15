// src/components/auth/AuthPanel.tsx — the sign-up / sign-in form on its own page.
// It wraps AccountForm (which talks to /api/auth/*) and sends the person to their home once they're in.
"use client";
import { useRouter } from "next/navigation";
import AccountForm from "./AccountForm";
import { homeFor } from "@/lib/auth";

export function AuthPanel({
  mode,
  role,
  coupleNext,
  couplesOpen = true,
  phoneEnabled = false,
  googleEnabled = false,
  notice,
}: {
  mode: "signup" | "signin";
  role?: "couple" | "vendor";
  /** False during Phase 1: sign-up is for vendors only (src/lib/release.ts). */
  couplesOpen?: boolean;
  /** Text-message codes available (src/lib/release.ts smsCodesEnabled). */
  phoneEnabled?: boolean;
  /** "Continue with Google" available (src/lib/oauth-state.ts). */
  googleEnabled?: boolean;
  /** A message to show first (e.g. Google sign-in cancelled). */
  notice?: string;
  /** Where a couple goes instead of their usual home (e.g. Our Wedding prefilled from a listing page). */
  coupleNext?: string;
}) {
  const router = useRouter();
  return (
    <AccountForm
      initialMode={mode}
      initialRole={role}
      couplesOpen={couplesOpen}
      phoneEnabled={phoneEnabled}
      googleEnabled={googleEnabled}
      next={coupleNext}
      initialNotice={notice}
      reason={
        mode === "signup"
          ? couplesOpen
            ? "Choose what you're here to do, then add your email or phone."
            : "Create your free vendor account with your email or phone."
          : // AU-1.6: the subtitle follows where they came from.
            coupleNext?.startsWith("/wedding-vendors/")
            ? "Sign in to keep chatting with this vendor."
            : coupleNext?.startsWith("/join-wedding/")
              ? "Sign in to join the wedding you were invited to."
              : "Welcome back. We'll send you a code to sign in."
      }
      onDone={(signedInAs) => {
        router.push(signedInAs === "couple" && coupleNext ? coupleNext : homeFor(signedInAs));
        router.refresh();
      }}
    />
  );
}
