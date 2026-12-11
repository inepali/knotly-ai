// src/lib/analytics-redact.ts: what a page view may tell Vercel Web Analytics.
// Private links carry a token that works like a password (a partner's invite, a review request,
// a guest's RSVP link), so the token is replaced before anything leaves the browser. Query
// strings are dropped except campaign tags (utm_*), so no other secret can ride along.

/** Paths whose last part is a secret token: /join-wedding/{token}, /review/{token}, /t/{token}. */
const TOKEN_PATHS = /^\/(join-wedding|review|t)\/[^/]+/;
const KEEP_PARAMS = /^utm_(source|medium|campaign|term|content)$/;

export function redactAnalyticsUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw.split(/[?#]/)[0].replace(TOKEN_PATHS, "/$1/[token]");
  }
  url.pathname = url.pathname.replace(TOKEN_PATHS, "/$1/[token]");
  for (const key of [...url.searchParams.keys()]) if (!KEEP_PARAMS.test(key)) url.searchParams.delete(key);
  url.hash = "";
  return url.toString();
}
