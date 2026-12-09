// Admin: onboarding nudge templates (admin-dashboard-spec.md §5a, A8). Owners edit the text; links
// always go to the page that fixes the step. Nudges are sent from Knotly, never from a person.
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { panelClasses } from "@/components/ui/fields";
import { loadSettingsByPrefix } from "@/lib/admin/data";
import { DEFAULT_TEMPLATES, NUDGE_FROM, NUDGE_SIGNATURE, NUDGE_STEPS, templateFor } from "@/lib/admin/nudges";
import { STEPS } from "@/lib/admin/onboarding";
import { NudgeTemplateForm } from "@/components/admin/dashboard/OwnerControls";

export const metadata = { title: "Nudge emails · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function NudgesPage() {
  const me = await requireAdmin();
  const stored = await loadSettingsByPrefix("nudge_template:");
  const linkReady = !!process.env.EMAIL_LINK_SECRET;
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Nudge emails</h1>
      <p className="mt-1 text-sm text-gray-600">
        From {NUDGE_FROM}, signed &quot;{NUDGE_SIGNATURE}&quot;. Replies go to the support inbox. At most one every 5 days and 4 before a vendor is Activated;
        test vendors are never nudged on production. Placeholders: {"{first_name}"}, {"{business}"}, {"{next_step}"}, {"{readiness}"}.
      </p>
      {!linkReady && (
        <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Nudges are off until <code>EMAIL_LINK_SECRET</code> is set in Vercel (it signs the unsubscribe link).
        </p>
      )}
      {!me.isOwner && <p className="mt-4 text-sm text-gray-500">Only owners can edit these.</p>}
      <ul className="mt-6 space-y-4">
        {NUDGE_STEPS.map((step) => {
          const t = templateFor(step, stored.get(step))!;
          const label = STEPS.find((s) => s.key === step)?.label ?? step;
          return (
            <li key={step} className={clsx(panelClasses, "p-5")}>
              <h2 className="font-semibold">
                Stuck at: {label} {stored.has(step) && <span className="text-xs font-normal text-violet-700">(edited)</span>}
              </h2>
              <p className="mb-3 text-xs text-gray-500">Button goes to {DEFAULT_TEMPLATES[step]!.path}</p>
              {me.isOwner ? (
                <NudgeTemplateForm step={step} subject={t.subject} body={t.body} cta={t.cta} edited={stored.has(step)} />
              ) : (
                <div className="space-y-1 text-sm">
                  <p className="font-medium">{t.subject}</p>
                  <p className="whitespace-pre-wrap text-gray-600">{t.body}</p>
                  <p className="text-gray-500">[{t.cta}]</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
