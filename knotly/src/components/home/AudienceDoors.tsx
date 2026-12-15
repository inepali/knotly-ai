// src/components/home/AudienceDoors.tsx — the home page's two equal "doors": one for couples, one
// for vendors. Same size, same button style, so neither side reads as an afterthought (Knotly needs
// both) (HP-2.1). The couple button follows the release flag (HP-2.2): waitlist in Phase 1, sign-up after launch.
import { Button } from "@/components/ui/Button";
import Link from "next/link";
import { Icon, type IconName } from "@/components/marketing/Marketing";

type Door = {
  icon: IconName;
  title: string;
  body: string;
  badge: string | null;
  cta: { href: string; label: string };
  more: { href: string; label: string };
};

export function AudienceDoors({ couplesOpen, coupleCta }: { couplesOpen: boolean; coupleCta: { href: string; label: string } }) {
  const doors: Door[] = [
    {
      icon: "gift",
      title: "Planning a wedding?",
      body: "Tell us your date and budget. Vendors who are free send you prices.",
      badge: couplesOpen ? null : "Opening soon",
      cta: coupleCta,
      more: { href: "/for-couples", label: "How it works for couples" },
    },
    {
      icon: "inbox",
      title: "Wedding vendor?",
      body: "Get couples whose date and budget already fit you. Free to join.",
      badge: "Open now",
      cta: { href: "/signup?role=vendor", label: "Join as a vendor, free" },
      more: { href: "/for-vendors", label: "How it works for vendors" },
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {doors.map((d) => (
        <div key={d.title} className="flex flex-col rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70 sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600">
              <Icon name={d.icon} />
            </span>
            {d.badge && <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800 ring-1 ring-cyan-100">{d.badge}</span>}
          </div>
          <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-gray-900">{d.title}</h2>
          <p className="mt-2 flex-1 text-base text-gray-600">{d.body}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Button href={d.cta.href} color="cyan" size="lg">
              {d.cta.label}
            </Button>
            <Link href={d.more.href} className="text-sm font-semibold text-cyan-700 hover:underline">
              {d.more.label} →
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
