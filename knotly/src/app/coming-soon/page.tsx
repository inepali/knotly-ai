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
import WaitlistForm from "./WaitlistForm";

export const metadata: Metadata = { title: "Coming soon · Knotly", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ComingSoonPage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  const raw = (await searchParams).kind;
  const kind = (Array.isArray(raw) ? raw[0] : raw) === "vendor" ? "vendor" : "couple";
  if (kind === "couple" && isPublicRelease()) redirect("/signup?role=couple");

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1 py-12 sm:py-20">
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
            <WaitlistForm kind={kind} source={kind === "couple" ? "coming_soon" : "vendor_area"} />
          </div>
          {kind === "couple" && (
            <p className="mt-6 text-sm text-gray-600">
              Are you a wedding vendor?{" "}
              <Link href="/signup?role=vendor" className="text-cyan-700 underline">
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
