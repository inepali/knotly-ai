// Admin home: the admin tools, one card each. Add new tools here and in AdminShell's links.
import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { panelClasses } from "@/components/ui/fields";

export const metadata = { title: "Knotly admin" };

const TOOLS = [
  { href: "/admin/verifications", title: "Vendor verification", blurb: "Owner calls, business checks, Verified badges, booking link." },
  { href: "/admin/spam-reports", title: "Spam reports", blurb: "Leads vendors reported. Return the $1 or ban spam couples." },
  { href: "/admin/pricing", title: "Vendor pricing", blurb: "Lead fee, signup credit, reloads and texts, per city." },
];

export default async function AdminHome() {
  await requireAdmin();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Knotly admin</h1>
      <p className="mt-1 text-sm text-gray-600">Tools for the Knotly team. Counts in the sidebar show what&apos;s waiting.</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {TOOLS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className={clsx(panelClasses, "block h-full p-5 hover:ring-cyan-300")}>
              <p className="font-semibold text-gray-900">{t.title}</p>
              <p className="mt-1 text-sm text-gray-600">{t.blurb}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
