// src/components/ui/SiteFooter.tsx — Pocket-style footer for the public pages. Before public release
// the site is for vendors ("/" is /for-vendors), so it links couples to /for-couples and drops the
// directory link; after release it points to the directory and /for-vendors (see SiteHeader).
import Link from "next/link";
import { isPublicRelease } from "@/lib/release";
import { LEGAL } from "@/lib/legal";
import { Container } from "./Container";
import { Logomark } from "./Logo";

export function SiteFooter({ audience }: { audience?: "couples" } = {}) {
  const open = isPublicRelease();
  return (
    <footer className="mt-auto border-t border-gray-200">
      <Container>
        <div className="flex flex-col items-start justify-between gap-8 py-10 md:flex-row md:items-center">
          <div className="flex items-center text-gray-900">
            <Logomark className="h-9 w-auto flex-none" />
            <div className="ml-4">
              <p className="text-base font-semibold">Knotly</p>
              <p className="text-sm text-gray-600">Wedding planning in the Carolinas.</p>
            </div>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-gray-700">
            {open ? (
              <>
                <Link href="/wedding-vendors" className="hover:text-gray-900">Find vendors</Link>
                <Link href="/for-vendors" className="hover:text-gray-900">For vendors</Link>
              </>
            ) : (
              audience !== "couples" && (
                <Link href="/for-couples" className="hover:text-gray-900">For couples</Link>
              )
            )}
            <Link href="/blog" className="hover:text-gray-900">Blog</Link>
            <Link href="/faq" className="hover:text-gray-900">FAQ</Link>
            <Link href="/contact" className="hover:text-gray-900">Contact</Link>
            <Link href="/signin" className="hover:text-gray-900">Sign in</Link>
          </nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 py-6 text-sm text-gray-500">
          <p>&copy; {new Date().getFullYear()} {LEGAL.company}. All rights reserved.</p>
          <nav aria-label="Legal" className="flex gap-6">
            <Link href="/terms" className="hover:text-gray-900">Terms</Link>
            <Link href="/privacy" className="hover:text-gray-900">Privacy</Link>
          </nav>
        </div>
      </Container>
    </footer>
  );
}
