// src/app/for-couples/page.tsx — the couple page while Knotly is vendors-only (phased-launch-spec.md).
// "/" shows /for-vendors until PUBLIC_RELEASE=true, so couples reach their page here (header and
// footer "For couples"). After release proxy.ts redirects /for-couples to "/", where the same page lives.
import type { Metadata } from "next";
import CoupleHome from "@/components/home/CoupleHome";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";

export const revalidate = 3600;

const TITLE = `Wedding Planning for Couples in Charlotte & the Carolinas | ${SITE_NAME}`;
const DESCRIPTION =
  "Post your wedding once and get estimates from Charlotte and Carolinas vendors who are free on your date. Opening soon for couples: join the waitlist.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${siteUrl()}/for-couples` },
  openGraph: { ...OG_BASE, url: `${siteUrl()}/for-couples`, title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function ForCouplesPage() {
  return <CoupleHome />;
}
