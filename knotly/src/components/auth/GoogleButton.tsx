// src/components/auth/GoogleButton.tsx — "Continue with Google" (google-sso-spec.md §7).
// Default: Google's own button (Google Identity Services). Google signs the person in on knotly.net
// itself, so its chooser says "continue to knotly.net", then hands us an ID token that
// /api/auth/google/token turns into a Knotly session.
// Fallback: the redirect flow through Supabase (/api/auth/google → Google → /auth/callback), used when
// NEXT_PUBLIC_GOOGLE_CLIENT_ID isn't set, and in an installed home-screen app, where Google's popup
// can't hand the result back reliably.
// Google refuses sign-in inside Facebook/Instagram/TikTok in-app browsers, so there we explain instead.
"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { buttonClasses } from "@/components/ui/fields";

const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|Line\/|Snapchat/i;
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || "";
const GSI_SRC = "https://accounts.google.com/gsi/client";
const TRY_AGAIN = "We couldn't reach Google. Please try again or use your email.";
const noSubscribe = () => () => {};

type GsiCredential = { credential?: string };
type Gsi = {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  cancel: () => void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: Gsi } };
  }
}

let gsiLoading: Promise<Gsi> | null = null;
/** Loads Google's script once per page. */
function loadGsi(): Promise<Gsi> {
  const ready = () => window.google?.accounts?.id;
  if (ready()) return Promise.resolve(ready()!);
  gsiLoading ??= new Promise<Gsi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GSI_SRC;
    s.async = true;
    s.onload = () => (ready() ? resolve(ready()!) : reject(new Error("gsi missing")));
    s.onerror = () => {
      gsiLoading = null;
      reject(new Error("gsi failed to load"));
    };
    document.head.appendChild(s);
  });
  return gsiLoading;
}

/** A random nonce and its SHA-256 hex: Google gets the hash, Supabase gets the raw value. */
async function makeNonce() {
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}

const GoogleMark = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export default function GoogleButton({
  intent,
  role,
  acceptedTerms,
  next,
  disabledHint,
}: {
  intent: "signup" | "signin";
  role?: "couple" | "vendor";
  acceptedTerms?: boolean;
  next?: string;
  /** Shown (and the button disabled) until the form is ready, e.g. terms not ticked. */
  disabledHint?: string;
}) {
  // The user agent never changes; false on the server so the first render matches.
  const inApp = useSyncExternalStore(noSubscribe, () => IN_APP.test(navigator.userAgent), () => false);
  // Installed home-screen app (iOS/Android PWA): use the redirect flow.
  const standalone = useSyncExternalStore(
    noSubscribe,
    () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    () => false
  );
  const useGsi = !!CLIENT_ID && !standalone;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [attempt, setAttempt] = useState(0); // bump to get a fresh nonce after a failed try
  const slot = useRef<HTMLDivElement>(null);
  // Google calls back once; read the latest choices from here rather than a stale closure.
  const choices = useRef({ intent, role, acceptedTerms, next });
  useEffect(() => {
    choices.current = { intent, role, acceptedTerms, next };
  }, [intent, role, acceptedTerms, next]);

  const ready = !disabledHint;

  useEffect(() => {
    if (!useGsi || !ready || inApp) return;
    let cancelled = false;
    (async () => {
      try {
        const [gsi, nonce] = await Promise.all([loadGsi(), makeNonce()]);
        if (cancelled || !slot.current) return;
        gsi.initialize({
          client_id: CLIENT_ID,
          nonce: nonce.hashed,
          context: intent === "signup" ? "signup" : "signin",
          ux_mode: "popup",
          use_fedcm_for_button: true,
          itp_support: true,
          callback: async ({ credential }: GsiCredential) => {
            if (!credential) return;
            setError("");
            setBusy(true);
            const c = choices.current;
            try {
              const res = await fetch("/api/auth/google/token", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  credential,
                  nonce: nonce.raw,
                  intent: c.intent,
                  role: c.role,
                  acceptedTerms: c.acceptedTerms || undefined,
                  next: c.next,
                }),
              });
              const json = await res.json().catch(() => ({ ok: false }));
              if (json.ok && json.redirectTo) {
                window.location.assign(json.redirectTo);
                return; // keep "busy" while the page changes
              }
              setError(json.error ?? TRY_AGAIN);
            } catch {
              setError(TRY_AGAIN);
            }
            setBusy(false);
            setAttempt((n) => n + 1); // a nonce is good for one token
          },
        });
        const width = Math.round(Math.min(400, Math.max(200, slot.current.parentElement?.clientWidth ?? 320)));
        slot.current.replaceChildren();
        gsi.renderButton(slot.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          logo_alignment: "center",
          width,
        });
      } catch (e) {
        console.error("[google]", e);
        if (!cancelled) setError(TRY_AGAIN);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [useGsi, ready, inApp, intent, attempt]);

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

  /** Fallback: the redirect flow through Supabase. */
  async function startRedirect() {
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
        if (!oauthError) return; // the browser is on its way to Google
        console.error("[google]", oauthError.message);
        setError(TRY_AGAIN);
      } else setError(json.error ?? TRY_AGAIN);
    } catch {
      setError(TRY_AGAIN);
    }
    setBusy(false);
  }

  // Our own look-alike: the redirect fallback, or a greyed stand-in until the form is ready
  // (Google's button can't be disabled, so it only appears once it may be pressed).
  const ownButton = (
    <button
      type="button"
      onClick={startRedirect}
      disabled={busy || !ready}
      className={`${buttonClasses("outline", "md")} flex w-full`}
    >
      <GoogleMark />
      {busy ? "Opening Google…" : "Continue with Google"}
    </button>
  );

  return (
    <div className="space-y-1">
      {useGsi && ready ? (
        <div className="relative flex min-h-[44px] justify-center">
          <div ref={slot} aria-busy={busy} className={busy ? "pointer-events-none opacity-50" : undefined} />
          {busy && <p className="absolute inset-0 grid place-items-center text-sm text-gray-600">Signing you in…</p>}
        </div>
      ) : (
        ownButton
      )}
      {disabledHint && <p className="text-xs text-gray-500">{disabledHint}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
