// src/components/auth/GoogleButton.tsx — "Continue with Google" (google-sso-spec.md §7). AU-4.1, AU-4.2, AU-4.5
// Follows Google's branding: white button, the standard "G" mark, the words "Continue with Google".
// Google refuses sign-in inside Facebook/Instagram/TikTok in-app browsers, so there we explain instead.
"use client";
import { useState, useSyncExternalStore } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { buttonClasses } from "@/components/ui/fields";
import { saveLastSignIn } from "@/lib/last-signin";

const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|Line\/|Snapchat/i;
const noSubscribe = () => () => {};

export default function GoogleButton({
  intent,
  role,
  acceptedTerms,
  next,
  lastUsed = false,
  disabledHint,
}: {
  intent: "signup" | "signin";
  role?: "couple" | "vendor";
  acceptedTerms?: boolean;
  next?: string;
  /** This device signed in with Google last time: mark the button "Last used". */
  lastUsed?: boolean;
  /** Shown (and the button disabled) until the form is ready, e.g. terms not ticked. */
  disabledHint?: string;
}) {
  // The user agent never changes; false on the server so the first render matches.
  const inApp = useSyncExternalStore(noSubscribe, () => IN_APP.test(navigator.userAgent), () => false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  if (inApp)
    return (
      <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        To use Google, open knotly.net in Safari or Chrome.{" "}
        <button
          type="button"
          className="font-semibold underline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(window.location.href);
              setCopied(true);
            } catch {}
          }}
        >
          {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
    );

  async function start() {
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, role, acceptedTerms: acceptedTerms || undefined, next }),
      });
      const json = await res.json().catch(() => ({ ok: false }));
      if (json.ok && json.redirectTo) {
        // Started in the browser so the PKCE verifier cookie is saved here (see /api/auth/google).
        const { error: oauthError } = await supabaseBrowser().auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: json.redirectTo, queryParams: { prompt: "select_account" } },
        });
        if (!oauthError) {
          saveLastSignIn({ how: "google" });
          return; // the browser is on its way to Google
        }
        console.error("[google]", oauthError.message);
        setError("We couldn't reach Google. Please try again or use your email.");
      } else setError(json.error ?? "We couldn't reach Google. Please try again or use your email.");
    } catch {
      setError("We couldn't reach Google. Please try again or use your email.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={start}
        disabled={busy || !!disabledHint}
        className={`${buttonClasses("outline", "md")} relative flex w-full`}
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        {busy ? "Opening Google…" : "Continue with Google"}
        {lastUsed && !busy && (
          <span className="absolute -top-2 right-3 rounded-full bg-cyan-700 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
            Last used
          </span>
        )}
      </button>
      {disabledHint && <p className="text-xs text-gray-500">{disabledHint}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
