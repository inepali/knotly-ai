// /template-preview — the Admin → Templates live preview, shown in an iframe so phone and desktop
// widths behave like the real site. Admins only; it renders whatever design the designer sends it
// (same origin only) on top of sample content or a real site's content.
import { requireAdmin } from "@/lib/admin-session";
import { siteFontVariables } from "@/lib/site-fonts";
import PreviewFrame from "@/components/admin/templates/PreviewFrame";

export const metadata = { title: "Template preview", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TemplatePreviewPage() {
  await requireAdmin();
  return (
    <div className={`contents ${siteFontVariables}`}>
      <PreviewFrame />
    </div>
  );
}
