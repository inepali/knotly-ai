// src/app/coming-soon/page.tsx — the waitlist while Knotly is vendors-only (phased-launch-spec.md).
// ?kind=vendor is for vendors whose coverage doesn't reach the Carolinas yet. After the public
// release a couple who lands here is sent to sign up instead.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { Container } from "@/components/ui/Container";
import { isPublicRelease } from "@/lib/release";
import { categoryFromParam } from "@/lib/vendor-seo";
import { coupleCtaLink, listingNoun, lowerNoun, placeName } from "@/lib/listing";
import { cityBySlug } from "@/lib/public-listing";
import WaitlistForm from "./WaitlistForm";

export const metadata: Metadata = { title: "Coming soon · Knotly", robots: { index: false } };
export const dynamic = "force-dynamic";

type Search = { kind?: string | string[]; metro?: string | string[]; need?: string | string[]; vendor?: string | string[] };
const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export default async function ComingSoonPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const kind = one(sp.kind) === "vendor" ? "vendor" : "couple";
  // From a listing or vendor page (SEO pass 2): keep the city, vendor type and vendor they picked.
  const city = one(sp.metro) ? await cityBySlug(one(sp.metro)!) : null;
  const need = one(sp.need) ? categoryFromParam(one(sp.need)!) : null;
  const vendor = one(sp.vendor);
  const vendorId = vendor && /^[0-9a-f-]{36}$/i.test(vendor) ? vendor : undefined;
  if (kind === "couple" && isPublicRelease())
    redirect(coupleCtaLink({ open: true, metro: city?.slug, category: need, vendorId }).href);

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1 py-12 sm:py-20">
        <Container>
          <div className="mx-auto max-w-lg">
          <h1 className="text-3xl font-medium tracking-tight text-gray-900">
            {kind === "couple" ? "Knotly opens for couples soon" : "Knotly is in the Carolinas first"}
          </h1>
          <p className="mt-4 text-gray-600">
            {kind === "couple"
              ? "We're getting Charlotte and Carolinas wedding vendors ready first, so when you post your wedding, the right vendors are already here. Leave your email and we'll tell you the day we open."
              : "Right now Knotly works with vendors based in, or travelling to, North and South Carolina. Leave your email and we'll invite you when we reach your area."}
          </p>
          <div className="mt-8">
            {kind === "couple" && need && (
              <p className="mb-3 text-sm text-gray-600">
                We&apos;ll tell you when you can get estimates from {lowerNoun(listingNoun(need))}
                {city ? ` in ${placeName(city)}` : ""}.
              </p>
            )}
            <WaitlistForm
              kind={kind}
              source={kind === "couple" ? (vendorId ? "vendor_page" : need ? "listing" : "coming_soon") : "vendor_area"}
              defaultCity={city ? placeName(city) : ""}
              category={need ?? undefined}
              vendorId={vendorId}
            />
          </div>
          {kind === "couple" && (
            <p className="mt-6 text-sm text-gray-600">
              Are you a wedding vendor?{" "}
              <Link href="/for-vendors" className="text-cyan-700 underline">
                Set up your free vendor page
              </Link>
            </p>
          )}
          </div>
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
