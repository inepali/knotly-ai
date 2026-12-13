// src/app/error.tsx — shown when a page throws, instead of a blank screen. The error is logged to
// the console (Vercel runtime logs on the server side); people only see a short message.
"use client";
import { useEffect } from "react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/fields";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-6 py-16">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-medium tracking-tight text-gray-900">Something went wrong</h1>
        <p className="mt-3 text-gray-600">Please try again. If it keeps happening, let us know on the Contact page.</p>
        {error.digest && <p className="mt-2 text-xs text-gray-400">Reference: {error.digest}</p>}
        <div className="mt-8 flex justify-center gap-3">
          <button type="button" onClick={reset} className={buttonClasses("primary", "md")}>
            Try again
          </button>
          <Link href="/" className={buttonClasses("secondary", "md")}>
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
