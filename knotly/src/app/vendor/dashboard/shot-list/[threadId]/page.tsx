// A photographer's or videographer's copy of a couple's Photo Shot List (from their conversation).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireVendor } from "@/lib/vendor-session";
import { requestSiteUrl } from "@/lib/site";
import { supabaseAdmin } from "@/lib/supabase/admin";
import VendorShotListView from "@/components/shot-list/VendorShotListView";
import type { SharedShotList } from "@/lib/shot-list";

export const metadata: Metadata = { title: "Photo shot list · Knotly", robots: { index: false } };

export default async function VendorShotListPage(props: PageProps<"/vendor/dashboard/shot-list/[threadId]">) {
  const { threadId } = await props.params;
  if (!z.uuid().safeParse(threadId).success) notFound();
  const { sb } = await requireVendor();
  const { data } = await sb.rpc("vendor_shot_list", { p_thread: threadId });
  if (!data) notFound();
  // The couple's share link, so the vendor can email it to a second shooter. vendor_shot_list above
  // already proved this vendor was shared with on this wedding.
  const { data: t } = await supabaseAdmin.from("threads").select("project_id").eq("id", threadId).maybeSingle();
  const { data: s } = t
    ? await supabaseAdmin.from("shot_list_settings").select("share_token").eq("project_id", t.project_id).maybeSingle()
    : { data: null };
  const shareUrl = s?.share_token ? `${(await requestSiteUrl()).replace(/\/$/, "")}/s/${s.share_token}` : null;
  return <VendorShotListView list={data as SharedShotList} shareUrl={shareUrl} />;
}
