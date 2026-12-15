// src/app/contact/page.tsx — public contact page: Knotly's contact details on the left, a message
// form on the right. Messages are saved and emailed to the support mailbox (src/app/contact/actions.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { isPublicRelease } from "@/lib/release";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { Container } from "@/components/ui/Container";
import { CONTACT } from "@/lib/contact";
import { siteUrl } from "@/lib/site";
import ContactForm from "./ContactForm";

const DESCRIPTION = "Questions about planning your wedding or listing your business on Knotly? Send the Knotly team a message.";

export const metadata: Metadata = {
  title: "Contact us · Knotly",
  description: DESCRIPTION,
  alternates: { canonical: `${siteUrl()}/contact` },
};

function Icon({ d }: { d: string }) {
  return (
    <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={d} />
      </svg>
    </span>
  );
}

const ICONS = {
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
};

function Row({ icon, label, children }: { icon: keyof typeof ICONS; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <Icon d={ICONS[icon]} />
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-cyan-100/80">{label}</p>
        <div className="mt-0.5 text-base font-medium text-white">{children}</div>
      </div>
    </div>
  );
}

export default function ContactPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1 pb-20">
        {/* Hero */}
        <section className="py-12 text-center sm:py-16">
          <Container>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={ICONS.mail} />
              </svg>
            </span>
            <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl">Contact the Knotly team</h1>
            <p className="mx-auto mt-4 max-w-xl text-lg text-gray-600">
              Planning a wedding or running a wedding business in the Carolinas? We&apos;re here to help. Send us a message and
              we&apos;ll get back to you.
            </p>
            <p className="mt-3 text-base text-gray-600">
              Quick answers first?{" "}
              <Link href="/faq" className="font-semibold text-cyan-700 underline-offset-4 hover:underline">
                Check the FAQ →
              </Link>
            </p>
          </Container>
        </section>

        <Container>
          <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl bg-white shadow-xl ring-1 shadow-gray-900/5 ring-gray-200 lg:grid-cols-5">
            {/* Contact information */}
            <aside className="relative bg-cyan-800 p-8 text-white sm:p-10 lg:col-span-2">
              <h2 className="font-display text-2xl font-bold">Contact information</h2>
              <p className="mt-3 text-cyan-50/90">Fill out the form and our team will get back to you as soon as we can.</p>

              <div className="mt-10 space-y-7">
                <Row icon="mail" label="Email us">
                  <a href={`mailto:${CONTACT.email}`} className="underline-offset-4 hover:underline">
                    {CONTACT.email}
                  </a>
                </Row>
                {CONTACT.phone && (
                  <Row icon="phone" label="Call us">
                    <a href={`tel:${CONTACT.phone.replace(/[^\d+]/g, "")}`} className="underline-offset-4 hover:underline">
                      {CONTACT.phone}
                    </a>
                  </Row>
                )}
                {CONTACT.office && (
                  <Row icon="pin" label="Office">
                    {CONTACT.office}
                  </Row>
                )}
                {CONTACT.hours && (
                  <Row icon="clock" label="Support hours">
                    {CONTACT.hours.map((h) => (
                      <span key={h} className="block">
                        {h}
                      </span>
                    ))}
                  </Row>
                )}
              </div>

              <div className="mt-10 space-y-3 rounded-2xl bg-white/10 p-5 text-sm ring-1 ring-white/15">
                <p>
                  <span className="font-semibold">Planning a wedding?</span> Post your details once and get free estimates from
                  local vendors.{" "}
                  {/* Before public release couples have their own page; the directory comes later. */}
                  <Link
                    href={isPublicRelease() ? "/wedding-vendors" : "/for-couples"}
                    className="font-semibold text-amber-300 underline-offset-4 hover:underline"
                  >
                    {isPublicRelease() ? "Find vendors" : "For couples"}
                  </Link>
                </p>
                <p>
                  <span className="font-semibold">Wedding vendor?</span> Join free and get leads that match your date, area and
                  prices.{" "}
                  <Link href="/for-vendors" className="font-semibold text-amber-300 underline-offset-4 hover:underline">
                    For vendors
                  </Link>
                </p>
              </div>
            </aside>

            {/* Form */}
            <section aria-labelledby="contact-form-title" className="p-8 sm:p-10 lg:col-span-3">
              <h2 id="contact-form-title" className="flex items-center gap-3 font-display text-2xl font-bold text-gray-900">
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-cyan-700" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12a8 8 0 0 1-11.8 7L4 20l1-4.6A8 8 0 1 1 21 12z" />
                </svg>
                Send us a message
              </h2>
              <ContactForm />
            </section>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
