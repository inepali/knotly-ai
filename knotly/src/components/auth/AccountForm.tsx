// src/components/auth/AccountForm.tsx — sign up, sign in and reset a password, for everyone.
// Talks to /api/auth/*; the role is chosen only when creating an account.
// Story IDs (AU-*) are in docs/specs/auth-login-spec.md.
"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fieldClasses, buttonClasses } from "@/components/ui/fields";
import GoogleButton from "./GoogleButton";
import { clearLastSignIn, lastSignInRaw, readLastSignIn, saveLastSignIn } from "@/lib/last-signin";

// signup → code: create an account (AU-2).
// identify → signinCode (default) or signinPassword: sign in, email/phone first (AU-1).
// forgot → reset: email/phone a code, then set a new password (which also signs in) (AU-3).
type Mode = "signup" | "code" | "identify" | "signinCode" | "signinPassword" | "forgot" | "reset";
type Method = "email" | "phone";
export type Role = "couple" | "vendor" | "admin";

const TITLES: Record<Mode, string> = {
  signup: "Create your Knotly account",
  code: "Check your messages",
  identify: "Sign in to Knotly",
  signinCode: "Check your messages",
  signinPassword: "Enter your password",
  forgot: "Reset your password",
  reset: "Choose a new password",
};
const SUBMIT: Record<Mode, string> = {
  signup: "Create account",
  code: "Verify and finish",
  identify: "Continue",
  signinCode: "Sign in",
  signinPassword: "Sign in",
  forgot: "Send reset code",
  reset: "Reset password",
};
const LAST_USED: Record<"google" | "code" | "password", string> = {
  google: "Google",
  code: "a code",
  password: "your password",
};
const RESEND_SECONDS = 30;
const noSubscribe = () => () => {};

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
  // AU-1.5: how this device signed in last time; null on the server so the first render matches.
  const rememberedRaw = useSyncExternalStore(noSubscribe, lastSignInRaw, () => null);
  const [forgotDevice, setForgotDevice] = useState(false);
  const remembered = forgotDevice ? null : readLastSignIn(rememberedRaw);

  const [mode, setMode] = useState<Mode>(initialMode === "signin" ? "identify" : initialMode);
  const [role, setRole] = useState<"couple" | "vendor">(couplesOpen ? initialRole : "vendor");
  // Typed values win; until then the remembered ones fill in.
  const [pickedMethod, setMethod] = useState<Method | null>(null);
  const [typed, setIdentifier] = useState<string | null>(null);
  const method: Method = pickedMethod ?? (phoneEnabled && remembered?.method === "phone" ? "phone" : "email");
  const identifier = typed ?? (remembered && remembered.method === method ? (remembered.identifier ?? "") : "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [busy, setBusy] = useState(false);
  // Signed in: the form stays put (disabled) while the dashboard opens, with no extra screen.
  const [leaving, setLeaving] = useState(false);
  // AU-1.4: "Resend code" waits a little after each send.
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (mode !== "signinCode") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [mode]);
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));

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

  function finish(signedInAs: Role, how?: "code" | "password") {
    if (how) saveLastSignIn({ how, method, identifier: identifier.trim() });
    setLeaving(true);
    onDone(signedInAs);
  }

  function forgetDevice() {
    clearLastSignIn();
    setForgotDevice(true);
    setIdentifier("");
    setMethod(null);
  }

  async function requestReset() {
    const r = await post("/api/auth/reset/request", {});
    if (r.ok)
      go("reset", `If there's an account for ${identifier.trim()}, we sent it a code. It can take a minute to arrive.`);
  }

  async function sendSignInCode() {
    const r = await post("/api/auth/signin/code", {});
    if (!r.ok) return;
    const t = Date.now();
    setResendAt(t + RESEND_SECONDS * 1000);
    setNow(t);
    if (mode !== "signinCode") go("signinCode");
    else setNotice("We sent a new code. It can take a minute to arrive.");
  }

  async function verifySignInCode(value: string) {
    const r = await post("/api/auth/signin/verify", { code: value.trim() });
    if (r.ok) finish(r.role ?? "couple", "code");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "signup") {
      if (password.length < 8) return setError("Use at least 8 characters for your password.");
      if (!terms) return setError("Please accept the terms.");
      const r = await post("/api/auth/signup", { role });
      if (r.ok) setMode("code");
      else if (r.exists) go("identify", "Looks like you already have an account. Sign in to continue.");
    } else if (mode === "code") {
      const r = await post("/api/auth/verify", { code: code.trim(), password, acceptedTerms: terms, role });
      if (r.ok) finish(r.role ?? role, "code");
    } else if (mode === "identify") {
      // AU-1.5: someone who signed in with a password on this device last time goes straight to it.
      const same =
        remembered?.how === "password" &&
        remembered.method === method &&
        remembered.identifier?.toLowerCase() === identifier.trim().toLowerCase();
      if (same) go("signinPassword");
      else await sendSignInCode();
    } else if (mode === "signinCode") {
      await verifySignInCode(code);
    } else if (mode === "signinPassword") {
      const r = await post("/api/auth/signin", { password });
      if (r.ok) finish(r.role ?? "couple", "password");
    } else if (mode === "forgot") {
      await requestReset();
    } else if (mode === "reset") {
      if (password.length < 8) return setError("Use at least 8 characters for your password.");
      if (password !== confirm) return setError("The passwords don't match.");
      const r = await post("/api/auth/reset/confirm", { code: code.trim(), password });
      if (r.ok) finish(r.role ?? "couple", "password");
    }
  }

  // AU-1.2: a pasted or autofilled code signs in by itself; typed digits wait for the button.
  function onCodeChange(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    const pasted = digits.length - code.length >= 6;
    setCode(digits);
    if (mode === "signinCode" && pasted && !busy && !leaving) void verifySignInCode(digits);
  }

  const field = fieldClasses;
  const tab = (m: Method) =>
    `flex-1 rounded-md px-3 py-1 text-sm ${
      method === m ? "bg-cyan-700 text-white" : "text-gray-600"
    }`;
  const link = "underline disabled:opacity-50 disabled:no-underline";
  const askIdentifier = mode === "signup" || mode === "identify" || mode === "forgot";
  const askCode = mode === "code" || mode === "reset" || mode === "signinCode";
  const askPassword = mode === "signup" || mode === "signinPassword" || mode === "reset";
  const where = method === "email" ? "email" : "phone number";
  const changeIdentifier = (
    <button type="button" className={link} onClick={() => go("identify")}>
      Use a different {method === "email" ? "email" : "number"}
    </button>
  );

  const subtitle =
    notice ||
    (mode === "forgot"
      ? phoneEnabled
        ? "Enter the email or phone on your account and we'll send you a code."
        : "Enter the email on your account and we'll send you a code."
      : mode === "code"
        ? `Enter the code we sent to ${identifier.trim()}.`
        : mode === "signinCode"
          ? `We sent a sign-in code to ${identifier.trim()}. Enter it below.`
          : mode === "signinPassword"
            ? ""
            : // `reason` is written for the page's own step; the other one gets a plain line.
              (mode === "identify") === (initialMode === "signin")
              ? reason
              : mode === "identify"
                ? "Welcome back. We'll send you a code to sign in."
                : "Choose what you're here to do, then add your email or phone.");

  return (
    <form
      onSubmit={submit}
      className="my-2 w-full max-w-sm rounded-3xl bg-white p-6 text-left shadow-xl shadow-gray-900/10 ring-1 ring-gray-900/5"
    >
      {/* AU-1.7: keyed by step so each one eases in and its first field takes focus. */}
      <div key={mode} className="animate-step-in space-y-4">
        <p className="text-lg font-medium tracking-tight text-gray-900">{TITLES[mode]}</p>
        {subtitle && <p className="text-sm text-gray-600">{subtitle}</p>}

        {mode === "signinPassword" && (
          <p className="flex items-center justify-between gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm">
            <span className="truncate text-gray-800">{identifier.trim()}</span>
            <button type="button" className="shrink-0 text-xs font-medium text-cyan-700 underline" onClick={() => go("identify")}>
              Change
            </button>
          </p>
        )}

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

        {googleEnabled && (mode === "signup" || mode === "identify") && (
          <>
            <GoogleButton
              intent={mode === "signup" ? "signup" : "signin"}
              role={mode === "signup" ? role : undefined}
              acceptedTerms={mode === "signup" ? terms : undefined}
              next={next}
              lastUsed={mode === "identify" && remembered?.how === "google"}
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
              aria-label={method === "email" ? "Email" : "Phone"}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={method === "email" ? "you@example.com" : "+17045551234"}
              className={field}
              required
              autoFocus={mode !== "signup"}
            />
          </>
        )}

        {mode === "identify" && remembered && !notice && (
          <p className="-mt-2 text-xs text-gray-500">
            Last time you signed in with {LAST_USED[remembered.how]}.{" "}
            {remembered.identifier && (
              <button type="button" className={link} onClick={forgetDevice}>
                Not you?
              </button>
            )}
          </p>
        )}

        {askCode && (
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Code"
            maxLength={10}
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            placeholder="Code"
            className={`${field} tracking-widest`}
            required
            autoFocus
          />
        )}

        {askPassword && (
          <input
            type="password"
            autoComplete={mode === "signinPassword" ? "current-password" : "new-password"}
            aria-label={mode === "reset" ? "New password" : "Password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              mode === "signinPassword"
                ? "Password"
                : mode === "reset"
                  ? "New password (8+ characters)"
                  : "Password (8+ characters)"
            }
            className={field}
            required
            autoFocus={mode === "signinPassword"}
          />
        )}
        {mode === "reset" && (
          <input
            type="password"
            autoComplete="new-password"
            aria-label="Confirm new password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Confirm new password"
            className={field}
            required
          />
        )}

        {mode === "signinPassword" && (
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

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="space-y-1 text-xs text-gray-500">
          {mode === "identify" && (
            <p>
              New to Knotly?{" "}
              <button type="button" className={link} onClick={() => go("signup")}>
                Create an account
              </button>
            </p>
          )}
          {mode === "signinCode" && (
            <>
              <p>
                <button type="button" className={link} disabled={busy || resendIn > 0} onClick={sendSignInCode}>
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
                </button>{" "}
                ·{" "}
                <button type="button" className={link} onClick={() => go("signinPassword")}>
                  Use my password instead
                </button>
              </p>
              <p>
                No code? Check the {where}, or{" "}
                <button type="button" className={link} onClick={() => go("signup")}>
                  create an account
                </button>
                . {changeIdentifier}
              </p>
            </>
          )}
          {mode === "signinPassword" && (
            <p>
              <button type="button" className={link} disabled={busy} onClick={sendSignInCode}>
                {method === "email" ? "Email me a code instead" : "Text me a code instead"}
              </button>
            </p>
          )}
          {mode === "signup" && (
            <p>
              Already have an account?{" "}
              <button type="button" className={link} onClick={() => go("identify")}>
                Sign in
              </button>
            </p>
          )}
          {mode === "code" && (
            <p>
              Wrong {method}?{" "}
              <button type="button" className={link} onClick={() => go("signup")}>
                Go back
              </button>
            </p>
          )}
          {mode === "forgot" && (
            <p>
              <button type="button" className={link} onClick={() => go("identify")}>
                Back to sign in
              </button>
            </p>
          )}
          {mode === "reset" && (
            <p>
              No code?{" "}
              <button type="button" className={link} disabled={busy} onClick={requestReset}>
                Send another
              </button>{" "}
              ·{" "}
              <button type="button" className={link} onClick={() => go("forgot")}>
                Use a different {method}
              </button>
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
