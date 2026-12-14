// src/app/not-found.tsx — the 404 page for unknown addresses and every notFound() call.
import type { Metadata } from "next";
import Link from "next/link";
import { isPublicRelease } from "@/lib/release";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { Container } from "@/components/ui/Container";
import { buttonClasses } from "@/components/ui/fields";

export const metadata: Metadata = { title: "Page not found · Knotly", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1 py-16 sm:py-24">
        <Container>
          <div className="mx-auto max-w-lg text-center">
            <p className="text-sm font-semibold text-gray-500">404</p>
            <h1 className="mt-2 text-3xl font-medium tracking-tight text-gray-900">We couldn&apos;t find that page</h1>
            <p className="mt-4 text-gray-600">The link may be old, or the page may have moved.</p>
            <div className="mt-8 flex justify-center gap-3">
              <Link href="/" className={buttonClasses("primary", "md")}>
                Go home
              </Link>
              {isPublicRelease() ? (
                <Link href="/wedding-vendors" className={buttonClasses("secondary", "md")}>
                  Browse vendors
                </Link>
              ) : (
                <Link href="/contact" className={buttonClasses("secondary", "md")}>
                  Contact us
                </Link>
              )}
            </div>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
