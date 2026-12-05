// src/lib/widget.ts — Website Assistant widget helpers shared by the settings action and the
// embed routes (vendor-website-widget-spec.md). Pure functions; no server-only imports.
import { randomBytes } from "node:crypto";

const ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Public widget key: vw_ + 24 random letters/digits. Not a secret; domains are the guard. */
export function newWidgetKey() {
  const bytes = randomBytes(24);
  let s = "vw_";
  for (const b of bytes) s += ALNUM[b % ALNUM.length];
  return s;
}

export const isWidgetKey = (k: string) => /^vw_[A-Za-z0-9]{24}$/.test(k);

/** "https://www.Smith-Photo.com/about" → "smith-photo.com". Null when it isn't a public host. */
export function normalizeDomain(input: string): string | null {
  let v = input.trim().toLowerCase();
  if (!v) return null;
  if (!/^[a-z]+:\/\//.test(v)) v = `https://${v}`;
  let host: string;
  try {
    host = new URL(v).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  if (host.endsWith(".local") || host === "localhost") return null;
  return host;
}

/** Does the page's origin belong to one of the vendor's domains (subdomains included)? */
export function originAllowed(origin: string | null | undefined, allowed: string[]): string | null {
  if (!origin) return null;
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
  const bare = host.replace(/^www\./, "");
  return allowed.some((d) => bare === d || bare.endsWith(`.${d}`)) ? bare : null;
}

/** frame-ancestors for the embed page: each domain and its subdomains, https only. */
export function frameAncestors(allowed: string[]) {
  if (allowed.length === 0) return "'none'";
  return allowed.flatMap((d) => [`https://${d}`, `https://*.${d}`]).join(" ");
}

/** The snippet a vendor pastes before </body>. */
export function embedSnippet(siteUrl: string, key: string) {
  // knotly.net redirects to www; give vendors the address that answers directly.
  const base = siteUrl.replace(/^https:\/\/knotly\.net\/?$/, "https://www.knotly.net");
  return `<script src="${base}/widget.js" data-knotly-key="${key}" async></script>`;
}
