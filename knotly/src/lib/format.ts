// src/lib/format.ts — small, pure formatting helpers shared by server code, emails and client
// components. No server-only imports here.

/** Escape text for HTML element content and quoted attributes. */
export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain text → email HTML: blank lines become paragraphs, single newlines <br>. */
export const textToHtml = (text: string) => `<p>${escapeHtml(text).replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>")}</p>`;

/** Cents → "$5" or "$1.99" (cents shown only when there are any). */
export const usdCents = (cents: number) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);

/** Whole dollars → "$2,500". */
export const usdWhole = (n: number) => `$${n.toLocaleString("en-US")}`;

/** A display name → a stable key: "Gaṭhbandhan Rose" → "gathbandhan_rose" (max 40 chars). */
export const keyFromName = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // drop accents: "ā" → "a"
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");
