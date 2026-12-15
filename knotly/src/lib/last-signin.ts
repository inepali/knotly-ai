// src/lib/last-signin.ts — how this device signed in last time (localStorage, browser only). AU-1.5
// The sign-in card uses it to prefill the email/phone, mark "Last used" on Google, and skip
// straight to the password for someone who prefers it. Nothing here is a secret.
export type LastSignIn = {
  how: "google" | "code" | "password";
  method?: "email" | "phone";
  identifier?: string;
};

const KEY = "knotly:last-signin";

export function readLastSignIn(raw: string | null): LastSignIn | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LastSignIn>;
    if (v.how !== "google" && v.how !== "code" && v.how !== "password") return null;
    return {
      how: v.how,
      method: v.method === "phone" ? "phone" : v.method === "email" ? "email" : undefined,
      identifier: typeof v.identifier === "string" ? v.identifier.slice(0, 254) : undefined,
    };
  } catch {
    return null;
  }
}

/** The stored value as a string (stable between renders, for useSyncExternalStore). */
export function lastSignInRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveLastSignIn(v: LastSignIn) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
}

export function clearLastSignIn() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
