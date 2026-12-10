// src/components/legal/LegalPage.tsx — layout for /terms and /privacy: title, effective date, a short
// "in plain words" summary, a table of contents, then the numbered sections.
import Link from "next/link";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { Container } from "@/components/ui/Container";
import { LEGAL } from "@/lib/legal";

export type LegalSection = { id: string; title: string; body: React.ReactNode };

export function LegalPage({
  title,
  intro,
  summary,
  sections,
  other,
}: {
  title: string;
  intro: React.ReactNode;
  summary: string[];
  sections: LegalSection[];
  other: { href: string; label: string };
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1 pb-20">
        <Container>
          <div className="mx-auto max-w-3xl py-12 sm:py-16">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl">{title}</h1>
            <p className="mt-3 text-sm text-gray-500">Effective {LEGAL.effective}</p>
            <div className="mt-6 text-lg text-gray-700">{intro}</div>

            <section aria-labelledby="summary" className="mt-8 rounded-2xl bg-cyan-50 p-6 ring-1 ring-cyan-100">
              <h2 id="summary" className="font-semibold text-cyan-900">
                In plain words
              </h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-cyan-950">
                {summary.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-cyan-900/80">This summary helps you read the full text below; the full text is what applies.</p>
            </section>

            <nav aria-label="Contents" className="mt-10">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Contents</h2>
              <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="text-cyan-700 hover:underline">
                      {i + 1}. {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="mt-12 space-y-10">
              {sections.map((s, i) => (
                <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-6">
                  <h2 id={`${s.id}-h`} className="text-xl font-semibold tracking-tight text-gray-900">
                    {i + 1}. {s.title}
                  </h2>
                  <div className="mt-3 space-y-3 text-gray-700 [&_a]:text-cyan-700 [&_a]:underline [&_h3]:mt-5 [&_h3]:font-semibold [&_h3]:text-gray-900 [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
                    {s.body}
                  </div>
                </section>
              ))}
            </div>

            <p className="mt-14 border-t border-gray-200 pt-6 text-sm text-gray-600">
              Questions? Email <a href={`mailto:${LEGAL.email}`} className="text-cyan-700 underline">{LEGAL.email}</a> or use our{" "}
              <Link href="/contact" className="text-cyan-700 underline">
                contact page
              </Link>
              . See also our{" "}
              <Link href={other.href} className="text-cyan-700 underline">
                {other.label}
              </Link>
              .
            </p>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
