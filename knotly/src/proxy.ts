// src/proxy.ts — runs before matching requests (Next 16's renamed middleware).
// Only the Website Assistant embed page: it may be framed only by the vendor's own domains
// (CSP frame-ancestors), so a copied snippet can't run the vendor's assistant on another site.
import { NextResponse, type NextRequest } from "next/server";
import { loadWidget } from "@/lib/widget-access";
import { frameAncestors, isWidgetKey } from "@/lib/widget";

export async function proxy(req: NextRequest) {
  const key = req.nextUrl.pathname.split("/")[2] ?? "";
  const widget = isWidgetKey(key) ? await loadWidget(key) : null;
  const res = NextResponse.next();
  res.headers.set("Content-Security-Policy", `frame-ancestors ${frameAncestors(widget?.allowedDomains ?? [])}`);
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export const config = { matcher: ["/embed/:key*"] };
