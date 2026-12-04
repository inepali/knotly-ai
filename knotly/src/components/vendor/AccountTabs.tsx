// src/components/vendor/AccountTabs.tsx — the tabs across the top of the vendor's Account area:
// Account (wallet), Refer a Friend, Get Verified. Each tab keeps its own URL, so existing email
// links (/vendor/dashboard/referrals, /vendor/dashboard/verification) still land on the right tab.
import Link from "next/link";
import clsx from "clsx";
import { requireVendor } from "@/lib/vendor-session";
import { checklist, type VerificationStatus } from "@/lib/verification";

export type AccountTab = "account" | "referrals" | "verification";

export default async function AccountTabs({ current }: { current: AccountTab }) {
  const { sb } = await requireVendor();
  // Progress on the Get Verified tab; an error (e.g. before the migration) just shows no count.
  const { data } = await sb.rpc("vendor_verification_status");
  const status = ((data ?? []) as VerificationStatus[])[0];
  const c = status ? checklist(status) : null;

  const tabs: { key: AccountTab; href: string; label: string; note?: string }[] = [
    { key: "account", href: "/vendor/dashboard/account", label: "Account" },
    { key: "referrals", href: "/vendor/dashboard/referrals", label: "Refer a Friend" },
    {
      key: "verification",
      href: "/vendor/dashboard/verification",
      label: c?.verified ? "Verified" : "Get Verified",
      note: c ? (c.verified ? "✓" : `${c.done}/3`) : undefined,
    },
  ];

  return (
    <nav aria-label="Account sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-gray-200">
      {tabs.map((t) => {
        const active = t.key === current;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              active ? "border-cyan-600 text-cyan-800" : "border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-900"
            )}
          >
            {t.label}
            {t.note && (
              <span
                className={clsx(
                  "rounded-full px-1.5 py-0.5 text-xs font-semibold",
                  c?.verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                )}
              >
                {t.note}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
