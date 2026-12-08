// src/components/dashboard/DashboardShell.tsx — sidebar + page, shared by the couple, vendor and admin dashboards.
import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import HelpWidget from "@/components/help/HelpWidget";
import { DashboardNav, type NavLink } from "./DashboardNav";

export function DashboardShell({
  links,
  help,
  footer,
  header,
  children,
}: {
  links: NavLink[];
  help?: "couple" | "vendor"; // the Help assistant; admins have none
  footer?: React.ReactNode; // pinned to the bottom of the sidebar
  header?: React.ReactNode; // sticky bar across the top of the main column
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14rem_1fr]">
      <aside className="flex flex-col print:hidden border-b border-gray-200 bg-white px-4 py-4 lg:sticky lg:top-0 lg:h-dvh lg:self-start lg:overflow-y-auto lg:border-r lg:border-b-0 lg:py-6">
        <Link href="/" aria-label="Knotly home" className="mb-4 block lg:mb-8">
          <Logo />
        </Link>
        <DashboardNav links={links} />
        {footer && <div className="mt-4 lg:mt-auto">{footer}</div>}
      </aside>
      {/* Left-aligned, 20px from the sidebar. With a header, it sticks above the scrolling page. */}
      {header ? (
        <div className="flex min-w-0 flex-col">
          {header}
          <main className="w-full max-w-4xl py-8 pr-4 pl-5 sm:pr-6 print:p-0">{children}</main>
        </div>
      ) : (
        <main className="w-full max-w-4xl py-8 pr-4 pl-5 sm:pr-6 print:p-0">{children}</main>
      )}
      {help && <HelpWidget role={help} />}
    </div>
  );
}
