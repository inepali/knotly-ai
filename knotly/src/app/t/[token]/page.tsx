// /t/[token] — the couple's read-only wedding-day timeline, for anyone they send the link to
// (venue, officiant, wedding party). No couple-only items, no private notes. Not indexed.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import TimelineSheet from "@/components/timeline/TimelineSheet";
import PrintButton from "@/components/invitations/PrintButton";
import type { SharedTimeline } from "@/lib/timeline";

export const metadata: Metadata = { title: "Wedding-day timeline", robots: { index: false, follow: false } };

export default async function SharedTimelinePage(props: PageProps<"/t/[token]">) {
  const { token } = await props.params;
  if (!z.uuid().safeParse(token).success) notFound();
  const { data, error } = await supabaseAdmin.rpc("shared_timeline", { p_token: token });
  if (error) throw new Error(error.message);
  if (!data) {
    return (
      <main className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-xl font-semibold">This timeline isn&apos;t shared</h1>
        <p className="mt-2 text-sm text-gray-600">The link may have been reset. Ask the couple for a new one.</p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-3xl p-6 sm:p-8">
      <style>{`@page { margin: 0.5in }`}</style>
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <TimelineSheet t={data as SharedTimeline} print />
      <p className="mt-10 text-center text-xs text-gray-500 print:hidden">Made with Knotly</p>
    </main>
  );
}
