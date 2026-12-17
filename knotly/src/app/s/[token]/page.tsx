// /s/[token] — the couple's read-only Photo Shot List, for anyone they send the link to (an outside
// photographer, a second shooter, the coordinator). Hidden shots stay out. Not indexed.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import ShotListSheet from "@/components/shot-list/ShotListSheet";
import PrintButton from "@/components/invitations/PrintButton";
import type { SharedShotList } from "@/lib/shot-list";

export const metadata: Metadata = { title: "Photo shot list", robots: { index: false, follow: false } };

export default async function SharedShotListPage(props: PageProps<"/s/[token]">) {
  const { token } = await props.params;
  if (!z.uuid().safeParse(token).success) notFound();
  const { data, error } = await supabaseAdmin.rpc("shared_shot_list", { p_token: token });
  if (error) throw new Error(error.message);
  if (!data) {
    return (
      <main className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-xl font-semibold">This shot list is no longer shared</h1>
        <p className="mt-2 text-sm text-gray-600">The link may have been reset. Ask the couple for a new one.</p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-3xl p-6 sm:p-8">
      <style>{`@page { size: letter; margin: 0.5in }`}</style>
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <ShotListSheet list={data as SharedShotList} print />
      <p className="mt-10 text-center text-xs text-gray-500 print:hidden">Made with Knotly</p>
    </main>
  );
}
