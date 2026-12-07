// src/lib/google-landing.ts — where someone lands after Google sign-in.
import { homeFor } from "@/lib/auth";

/** Couples may return to `next` (already cleaned); everyone else goes home. `roleNotice` adds ?notice=role. */
export function landingFor(role: string, next: string | null, roleNotice = false): string {
  const dest = role === "couple" && next ? next : homeFor(role);
  return roleNotice ? `${dest}${dest.includes("?") ? "&" : "?"}notice=role` : dest;
}
