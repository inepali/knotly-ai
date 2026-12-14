// src/app/page.tsx — "/": the couple home after public release (src/components/home/CoupleHome.tsx).
// Before release proxy.ts serves /for-vendors here instead, and the couple page lives at /for-couples.
import type { Metadata } from "next";
import CoupleHome from "@/components/home/CoupleHome";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";

export const revalidate = 3600;

// Search wording first ("wedding vendors" + the place), brand last: "Knotly" alone is shared with
// unrelated businesses, so the brand is always tied to "wedding" (SEO pass 2).
const TITLE = `Wedding Vendors in Charlotte & the Carolinas | ${SITE_NAME}`;
const DESCRIPTION =
  "Post your wedding once and get free estimates from Charlotte and Carolinas photographers, DJs, florists and more who are free on your date. Vendors join free.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: siteUrl() },
  openGraph: { ...OG_BASE, url: siteUrl(), title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function Home() {
  return <CoupleHome />;
}
