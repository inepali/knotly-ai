// src/components/auth/AccountForm.tsx — sign up, sign in and reset a password, for everyone.
// Talks to /api/auth/*; the role is chosen only when creating an account.
"use client";
import { useState } from "react";
import { fieldClasses, buttonClasses } from "@/components/ui/fields";
import GoogleButton from "./GoogleButton";

// signup → code: create an account.  signin: password sign-in.
// forgot → reset: email/phone a code, then set a new password (which also signs in).
type Mode = "signup" | "code" | "signin" | "forgot" | "reset";
type Method = "email" | "phone";
export type Role = "couple" | "vendor" | "admin";

const TITLES: Record<Mode, string> = {
  signup: "Create your Knotly account",
  code: "Check your messages",
  signin: "Sign in to Knotly",
  forgot: "Reset your password",
  reset: "Choose a new password",
};
const SUBMIT: Record<Mode, string> = {
  signup: "Create account",
  code: "Verify and finish",
  signin: "Sign in",
  forgot: "Send reset code",
  reset: "Reset password",
};

export default function AccountForm({
  initialMode,
  initialRole = "couple",
  couplesOpen = true,
  phoneEnabled = false,
  googleEnabled = false,
  next,
  initialNotice = "",
  reason,
  onDone,
}: {
  initialMode: "signup" | "signin";
  initialRole?: "couple" | "vendor";
  /** False during Phase 1 (PUBLIC_RELEASE off): new accounts are vendor accounts only. */
  couplesOpen?: boolean;
  /** Text-message codes work (Twilio set up). Off: email only. */
  phoneEnabled?: boolean;
  /** "Continue with Google" is set up (src/lib/oauth-state.ts googleSignInEnabled). */
  googleEnabled?: boolean;
  /** Where a couple returns after Google (already cleaned by safeReturnPath). */
  next?: string;
  /** A message to show first, e.g. after a cancelled Google sign-in. */
  initialNotice?: string;
  reason: string;
  onDone: (role: Role) => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [role, setRole] = useState<"couple" | "vendor">(couplesOpen ? initialRole : "vendor");
  const [method, setMethod] = useState<Method>("email");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [busy, setBusy] = useState(false);
  // Signed in: the form stays put (disabled) while the dashboard opens, with no extra screen.
  const [leaving, setLeaving] = useState(false);

  async function post(url: string, body: object) {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, identifier: identifier.trim(), ...body }),
      });
      const json = await res.json().catch(() => ({ ok: false, error: "Something went wrong." }));
      if (!json.ok) setError(json.error ?? "Something went wrong.");
      return json;
    } finally {
      setBusy(false);
    }
  }

  function go(next: Mode, message = "") {
    setMode(next);
    setNotice(message);
    setError("");
    setCode("");
    if (next !== "code") setPassword("");
    setConfirm("");
  }

  function finish(signedInAs: Role) {
    setLeaving(true);
    onDone(signedInAs);
  }

  async function requestReset() {
    const r = await post("/api/auth/reset/request", {});
    if (r.ok)
      go("reset", `If there's an account for ${identifier.trim()}, we sent it a code. It can take a minute to arrive.`);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "signup") {
      if (password.length < 8) return setError("Use at least 8 characters for your password.");
      if (!terms) return setError("Please accept the terms.");
      const r = await post("/api/auth/signup", { role });
      if (r.ok) setMode("code");
      else if (r.exists) go("signin", "Looks like you already have an account. Sign in to continue.");
    } else if (mode === "code") {
      const r = await post("/api/auth/verify", { code: code.trim(), password, acceptedTerms: terms, role });
      if (r.ok) finish(r.role ?? role);
    } else if (mode === "signin") {
      const r = await post("/api/auth/signin", { password });
      if (r.ok) finish(r.role ?? "couple");
    } else if (mode === "forgot") {
      await requestReset();
    } else if (mode === "reset") {
      if (password.length < 8) return setError("Use at least 8 characters for your password.");
      if (password !== confirm) return setError("The passwords don't match.");
      const r = await post("/api/auth/reset/confirm", { code: code.trim(), password });
      if (r.ok) finish(r.role ?? "couple");
    }
  }

  const field = fieldClasses;
  const tab = (m: Method) =>
    `flex-1 rounded-md px-3 py-1 text-sm ${
      method === m ? "bg-cyan-700 text-white" : "text-gray-600"
    }`;
  const link = "underline disabled:opacity-50";
  const askIdentifier = mode === "signup" || mode === "signin" || mode === "forgot";
  const askCode = mode === "code" || mode === "reset";

  return (
    <form
      onSubmit={submit}
      className="my-2 max-w-sm space-y-4 rounded-3xl bg-white p-6 text-left shadow-xl shadow-gray-900/10 ring-1 ring-gray-900/5"
    >
      <p className="text-lg font-medium tracking-tight text-gray-900">{TITLES[mode]}</p>
      <p className="text-sm text-gray-600">
        {notice ||
          (mode === "forgot"
            ? phoneEnabled
              ? "Enter the email or phone on your account and we'll send you a code."
              : "Enter the email on your account and we'll send you a code."
            : mode === "code"
              ? `Enter the code we sent to ${identifier.trim()}.`
              : reason)}
      </p>

      {mode === "signup" && !couplesOpen && (
        <p className="rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-900">
          Knotly is open to wedding vendors in the Carolinas first. Planning a wedding?{" "}
          <a href="/coming-soon" className="font-semibold underline">
            Join the couple waitlist
          </a>
          .
        </p>
      )}

      {mode === "signup" && couplesOpen && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Account type">
          {(
            [
              ["couple", "Planning a wedding"],
              ["vendor", "Wedding vendor"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={role === value}
              onClick={() => setRole(value)}
              className={`rounded-lg border px-3 py-2 text-sm ${
                role === value
                  ? "border-cyan-700 bg-cyan-700 text-white"
                  : "border-gray-300 text-gray-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {googleEnabled && (mode === "signup" || mode === "signin") && (
        <>
          <GoogleButton
            intent={mode}
            role={mode === "signup" ? role : undefined}
            acceptedTerms={mode === "signup" ? terms : undefined}
            next={next}
            disabledHint={mode === "signup" && !terms ? "Tick the terms box below first." : undefined}
          />
          <div className="flex items-center gap-3 text-xs text-gray-500">
            <span className="h-px flex-1 bg-gray-200" />
            or
            <span className="h-px flex-1 bg-gray-200" />
          </div>
        </>
      )}

      {askIdentifier && (
        <>
          {phoneEnabled && (
            <div className="flex gap-1 rounded-lg bg-gray-100 p-1">
              <button type="button" className={tab("email")} onClick={() => setMethod("email")}>
                Email
              </button>
              <button type="button" className={tab("phone")} onClick={() => setMethod("phone")}>
                Phone
              </button>
            </div>
          )}
          <input
            type={method === "email" ? "email" : "tel"}
            autoComplete={method === "email" ? "email" : "tel"}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={method === "email" ? "you@example.com" : "+17045551234"}
            className={field}
            required
          />
        </>
      )}

      {askCode && (
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Code"
          className={`${field} tracking-widest`}
          required
          autoFocus
        />
      )}

      {(mode === "signup" || mode === "signin" || mode === "reset") && (
        <input
          type="password"
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "signin" ? "Password" : mode === "reset" ? "New password (8+ characters)" : "Password (8+ characters)"}
          className={field}
          required
        />
      )}
      {mode === "reset" && (
        <input
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Confirm new password"
          className={field}
          required
        />
      )}

      {mode === "signin" && (
        <p className="-mt-1 text-right text-xs">
          <button type="button" className={link} onClick={() => go("forgot")}>
            Forgot password?
          </button>
        </p>
      )}

      {mode === "signup" && (
        <label className="flex gap-2 text-sm text-gray-800">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>I agree to Knotly&apos;s{" "}
          <a href="/terms" target="_blank" rel="noreferrer" className="font-medium text-cyan-700 underline">
            Terms
          </a>{" "}
          and{" "}
          <a href="/privacy" target="_blank" rel="noreferrer" className="font-medium text-cyan-700 underline">
            Privacy Policy
          </a>
          , including AI-assisted messaging.</span>
        </label>
      )}

      <button
        disabled={busy || leaving}
        className={`${buttonClasses("primary", "md")} w-full`}
      >
        {leaving ? "Signing in…" : busy ? "Please wait…" : SUBMIT[mode]}
      </button>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <p className="text-xs text-gray-500">
        {mode === "signin" && (
          <>
            New to Knotly?{" "}
            <button type="button" className={link} onClick={() => go("signup")}>
              Create an account
            </button>
          </>
        )}
        {mode === "signup" && (
          <>
            Already have an account?{" "}
            <button type="button" className={link} onClick={() => go("signin")}>
              Sign in
            </button>
          </>
        )}
        {mode === "code" && (
          <>
            Wrong {method}?{" "}
            <button type="button" className={link} onClick={() => go("signup")}>
              Go back
            </button>
          </>
        )}
        {mode === "forgot" && (
          <button type="button" className={link} onClick={() => go("signin")}>
            Back to sign in
          </button>
        )}
        {mode === "reset" && (
          <>
            No code?{" "}
            <button type="button" className={link} disabled={busy} onClick={requestReset}>
              Send another
            </button>{" "}
            ·{" "}
            <button type="button" className={link} onClick={() => go("forgot")}>
              Use a different {method}
            </button>
          </>
        )}
      </p>
    </form>
  );
}
