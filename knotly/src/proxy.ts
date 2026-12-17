// src/proxy.ts — runs before matching requests (Next 16's renamed middleware).
// 1. "/" before public release: serve /for-vendors there (rewrite, so the address stays knotly.net).
//    Phase 1 is vendor onboarding only (phased-launch-spec.md); the couple home page at src/app/page.tsx
//    takes over "/" when PUBLIC_RELEASE=true (and /for-couples, its Phase 1 address, then redirects
//    there). Until then "/" is the vendor page's canonical URL and /for-vendors points to it
//    (vendorLandingUrl in src/lib/vendor-landing.ts); after release /for-vendors is its own page again.
// 2. The Website Assistant embed page: it may be framed only by the vendor's own domains
//    (CSP frame-ancestors), so a copied snippet can't run the vendor's assistant on another site.
import { NextResponse, type NextRequest } from "next/server";
import { loadWidget } from "@/lib/widget-access";
import { frameAncestors, isWidgetKey } from "@/lib/widget";
import { isPublicRelease } from "@/lib/release";

export async function proxy(req: NextRequest) {
  if (req.nextUrl.pathname === "/") {
    if (isPublicRelease()) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/for-vendors";
    return NextResponse.rewrite(url);
  }
  // /for-couples is the couple page's address only until release; then "/" is the couple page.
  // Temporary (307), since the flag can be switched back.
  if (req.nextUrl.pathname === "/for-couples") {
    if (!isPublicRelease()) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url, 307);
  }
  const key = req.nextUrl.pathname.split("/")[2] ?? "";
  const widget = isWidgetKey(key) ? await loadWidget(key) : null;
  const res = NextResponse.next();
  res.headers.set("Content-Security-Policy", `frame-ancestors ${frameAncestors(widget?.allowedDomains ?? [])}`);
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export const config = { matcher: ["/", "/for-couples", "/embed/:key*"] };
