// Tasks & Checklist (free, CO-2): starter tasks timed from the wedding date, the couple's own tasks,
// notes, steps, who's doing what, links into Knotly and a weekly reminder email.
import Link from "next/link";
import { requireCouple } from "@/lib/couple-session";
import { loadChecklist } from "@/lib/actions/checklist";
import { panelClasses } from "@/components/ui/fields";
import ChecklistBoard from "@/components/checklist/ChecklistBoard";

export const metadata = { title: "Tasks & Checklist · Knotly" };

export default async function ChecklistPage() {
  const { sb, userId } = await requireCouple();
  const data = await loadChecklist(sb, userId);
  // Today in the couple's region (Carolinas launch); good enough for "overdue".
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Tasks &amp; Checklist</h1>
      <p className="mt-1 text-sm text-gray-600">
        Everything to do before (and after) the big day, timed from your wedding date. Booking a vendor type ticks its
        task for you.
      </p>
      {!data ? (
        <p className={`${panelClasses} mt-6 p-6 text-sm text-gray-600`}>
          Start with <Link href="/client/dashboard/our-wedding" className="text-cyan-700 underline">Our Wedding</Link>, and your
          checklist appears here.
        </p>
      ) : (
        <ChecklistBoard data={data} today={today} />
      )}
    </div>
  );
}
