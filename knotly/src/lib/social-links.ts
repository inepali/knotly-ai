// src/lib/social-links.ts — the vendor's profiles on other sites (vendor-social-links-knotly-score-spec.md).
// Pure (no server imports) so the dashboard form and the server action share the same rules.
// Couples never get the URLs: the public page shows only the platforms Knotly confirmed.

export type Platform =
  | "google"
  | "instagram"
  | "facebook"
  | "tiktok"
  | "youtube"
  | "pinterest"
  | "theknot"
  | "weddingwire"
  | "zola"
  | "yelp"
  | "vimeo"
  | "other";

export const MAX_SOCIAL_LINKS = 12;

/** Display names, in the order the form lists them. Google is picked with the place search, not a URL. */
export const PLATFORMS: { key: Platform; label: string; hosts: string[] }[] = [
  { key: "google", label: "Google Business Profile", hosts: [] },
  { key: "instagram", label: "Instagram", hosts: ["instagram.com"] },
  { key: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com", "m.facebook.com"] },
  { key: "tiktok", label: "TikTok", hosts: ["tiktok.com"] },
  { key: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be", "m.youtube.com"] },
  { key: "pinterest", label: "Pinterest", hosts: ["pinterest.com", "pin.it"] },
  { key: "theknot", label: "The Knot", hosts: ["theknot.com"] },
  { key: "weddingwire", label: "WeddingWire", hosts: ["weddingwire.com"] },
  { key: "zola", label: "Zola", hosts: ["zola.com"] },
  { key: "yelp", label: "Yelp", hosts: ["yelp.com"] },
  { key: "vimeo", label: "Vimeo", hosts: ["vimeo.com"] },
  { key: "other", label: "Other", hosts: [] },
];

export const platformLabel = (p: string) => PLATFORMS.find((x) => x.key === p)?.label ?? "Other";

const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");
const hostMatches = (host: string, allowed: string) => host === allowed || host.endsWith(`.${allowed}`);

/** Parse a pasted address: https only (http is upgraded), a real public host. Null when it isn't one. */
export function parseLink(raw: string): URL | null {
  const t = raw.trim();
  if (!t || t.length > 500) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.protocol = "https:";
  const h = url.hostname.toLowerCase();
  if (
    !h.includes(".") ||
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.startsWith("[") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(h) ||
    url.username ||
    url.password
  )
    return null;
  return url;
}

/** Which platform a URL belongs to ("other" when it's none of the known ones). */
export function detectPlatform(url: URL): Platform {
  const host = bareHost(url.hostname);
  return PLATFORMS.find((p) => p.hosts.some((a) => hostMatches(host, a)))?.key ?? "other";
}

/** "@ink.ivory" style handle from the path, when the platform has one. */
export function handleOf(url: URL, platform: Platform): string | null {
  const first = url.pathname.split("/").filter(Boolean)[0];
  if (!first) return null;
  if (platform === "tiktok" || platform === "youtube") return first.startsWith("@") ? first : null;
  if (platform === "instagram" || platform === "pinterest") return `@${first}`;
  if (platform === "facebook") return first === "profile.php" ? null : first;
  return null;
}

export type CleanLink = { platform: Platform; url: string; handle: string | null };

/**
 * Check a pasted link against the chosen platform (or detect it). The URL is kept without query
 * string or fragment (tracking junk). Returns an error message for the form instead of throwing.
 */
export function cleanLink(raw: string, chosen?: Platform | null): CleanLink | { error: string } {
  const url = parseLink(raw);
  if (!url) return { error: "That doesn't look like a web address." };
  const detected = detectPlatform(url);
  const platform = chosen && chosen !== "google" ? chosen : detected;
  if (platform === "google") return { error: "Pick your Google Business Profile with the search box instead." };
  if (platform !== "other" && detected !== platform)
    return { error: `That isn't ${/^[AEIOU]/.test(platformLabel(platform)) ? "an" : "a"} ${platformLabel(platform)} address.` };
  if (platform === "other" && detected !== "other") {
    // They chose Other for a site we know: file it under the right platform.
    return finish(url, detected);
  }
  return finish(url, platform);
}

function finish(url: URL, platform: Platform): CleanLink {
  url.search = "";
  url.hash = "";
  const href = url.toString().replace(/\/$/, "");
  return { platform, url: href, handle: handleOf(url, platform) };
}
