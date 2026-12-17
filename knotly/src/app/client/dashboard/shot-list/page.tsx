// Photo Shot List (add-on): the moments and people to capture, shared with photo/video vendors.
// Spec: photo-shot-list-spec.md.
import { requireAddon } from "@/lib/addon-access";
import { loadShotList } from "@/lib/actions/shot-list";
import { requestSiteUrl } from "@/lib/site";
import ShotListEditor from "@/components/shot-list/ShotListEditor";

export const metadata = { title: "Photo shot list · Knotly" };

export default async function ShotListPage() {
  const { sb, userId } = await requireAddon("shot_list");
  const r = await loadShotList(sb, userId);
  if (!r.ok) return <p className="text-sm text-red-600">{r.error}</p>;
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Photo shot list</h1>
      <p className="mt-1 text-sm text-gray-600">
        Make sure every important moment is captured. Share it with your Knotly photographer and videographer, or send the
        link or PDF to anyone else.
      </p>
      <ShotListEditor data={r.data} baseUrl={await requestSiteUrl()} />
    </div>
  );
}
