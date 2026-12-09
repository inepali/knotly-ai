// Admin: vendor pricing (pricing_config). One default row, plus optional per-metro overrides.
// Changes apply to new estimates, texts and reloads; an estimate keeps the fee it was sent with.
import { requireOwner } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadPricing, type PricingRow } from "@/lib/actions/pricing";
import PricingForm from "@/components/admin/PricingForm";
import AiPricingForm from "@/components/admin/AiPricingForm";
import VendorAiOverrideForm from "@/components/admin/VendorAiOverrideForm";
import { loadAiPricing, loadWebsiteAssistantPricing } from "@/lib/actions/ai-pricing";
import WebsiteAssistantPricingForm from "@/components/admin/WebsiteAssistantPricingForm";
import { panelClasses } from "@/components/ui/fields";

export const metadata = { title: "Pricing · Knotly admin" };

export default async function PricingPage(props: PageProps<"/admin/pricing">) {
  await requireOwner(); // settings are owner-only (admin-dashboard-spec.md A10)
  const sp = await props.searchParams;
  const add = typeof sp.add === "string" ? sp.add : "";
  const [{ rows, metros, metrosWithoutOverride }, ai, { data: vendorRows }, website] = await Promise.all([
    loadPricing(supabaseAdmin),
    loadAiPricing(supabaseAdmin),
    supabaseAdmin.from("vendors").select("id, business_name").order("business_name").limit(1000),
    loadWebsiteAssistantPricing(supabaseAdmin),
  ]);
  const vendors = ((vendorRows ?? []) as { id: string; business_name: string | null }[]).map((v) => ({
    id: v.id,
    name: v.business_name || "(no business name)",
  }));
  const dateOnly = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : "");
  const def = rows.find((r) => r.metro_slug === null);
  const overrides = rows.filter((r) => r.metro_slug !== null);
  const metroName = (slug: string) => {
    const m = metros.find((x) => x.slug === slug);
    return m ? `${m.name}, ${m.state}` : slug;
  };
  const adding = def && add && metrosWithoutOverride.some((m) => m.slug === add) ? ({ ...def, metro_slug: add } as PricingRow) : null;
  const updated = (r: PricingRow) => new Date(r.updated_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Vendor pricing</h1>
      <p className="mt-1 text-sm text-gray-600">
        Applies to new estimates, texts and reloads. Estimates already sent keep the fee they were sent with.
      </p>

      {def ? (
        <section className={`${panelClasses} mt-6 p-6`} aria-label="Default prices">
          <h2 className="mb-1 font-semibold">Default (every metro without its own prices)</h2>
          <p className="mb-4 text-xs text-gray-500">Last changed {updated(def)}</p>
          <PricingForm row={def} metroSlug={null} canRemove={false} />
        </section>
      ) : (
        <p className="mt-6 text-sm text-red-700">The default pricing row is missing. Run the wallet migrations.</p>
      )}

      {overrides.map((r) => (
        <section key={r.metro_slug} className={`${panelClasses} mt-6 p-6`} aria-label={`${metroName(r.metro_slug!)} prices`}>
          <h2 className="mb-1 font-semibold">{metroName(r.metro_slug!)}</h2>
          <p className="mb-4 text-xs text-gray-500">Last changed {updated(r)}</p>
          <PricingForm row={r} metroSlug={r.metro_slug} canRemove />
        </section>
      ))}

      {adding && (
        <section className={`${panelClasses} mt-6 p-6`} aria-label="New metro prices">
          <h2 className="mb-1 font-semibold">{metroName(adding.metro_slug!)} (new, starts from the default)</h2>
          <p className="mb-4 text-xs text-gray-500">Not saved yet.</p>
          <PricingForm row={adding} metroSlug={adding.metro_slug} canRemove={false} />
        </section>
      )}

      {metrosWithoutOverride.length > 0 && (
        <form className="mt-6 flex flex-wrap items-center gap-2 text-sm" action="/admin/pricing">
          <label htmlFor="add-metro" className="text-gray-700">
            Set different prices for
          </label>
          <select id="add-metro" name="add" defaultValue={add} className="rounded-lg border border-gray-300 px-2 py-1.5">
            {metrosWithoutOverride.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.name}, {m.state}
              </option>
            ))}
          </select>
          <button type="submit" className="rounded-lg border border-gray-300 px-3 py-1.5 text-gray-700">
            Add
          </button>
        </form>
      )}

      <h2 className="mt-10 text-xl font-semibold tracking-tight">Website Assistant</h2>
      <p className="mt-1 text-sm text-gray-600">The vendor&apos;s assistant on their own website. One setting for all vendors.</p>
      {website && (
        <section className={`${panelClasses} mt-6 p-6`} aria-label="Website Assistant settings">
          <WebsiteAssistantPricingForm row={website} />
        </section>
      )}

      <h2 className="mt-10 text-xl font-semibold tracking-tight">AI assistant allowance</h2>
      <p className="mt-1 text-sm text-gray-600">
        Replies included each month, then charged to the vendor&apos;s balance. Applies to the next AI reply. Charging only
        happens when <code>AI_BILLING_ENABLED=true</code>; otherwise extra replies are counted and shown as free.
      </p>
      {ai.rows.map((r) => (
        <section key={r.metro_slug ?? "default"} className={`${panelClasses} mt-6 p-6`} aria-label={`AI settings ${r.metro_slug ?? "default"}`}>
          <h3 className="mb-4 font-semibold">{r.metro_slug ? metroName(r.metro_slug) : "Default"}</h3>
          <AiPricingForm row={r} metroSlug={r.metro_slug} />
        </section>
      ))}

      <section className={`${panelClasses} mt-6 p-6`} aria-label="AI use this month">
        <h3 className="mb-3 font-semibold">This month&apos;s AI use</h3>
        {ai.usage.length === 0 ? (
          <p className="text-sm text-gray-600">No vendor AI replies yet this month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-gray-500">
                <tr>
                  <th className="py-1 pr-3 font-medium">Vendor</th>
                  <th className="py-1 pr-3 font-medium">Assistant replies</th>
                  <th className="py-1 pr-3 font-medium">Page-chat replies</th>
                  <th className="py-1 pr-3 font-medium">Extra</th>
                  <th className="py-1 pr-3 font-medium">Model cost</th>
                  <th className="py-1 font-medium">Charged</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {ai.usage.map((u) => (
                  <tr key={u.vendor_id}>
                    <td className="py-1.5 pr-3">
                      {u.business_name}
                      {u.has_override && <span className="ml-1 text-xs text-amber-700">(override)</span>}
                    </td>
                    <td className="py-1.5 pr-3">{u.agent_replies}</td>
                    <td className="py-1.5 pr-3">{u.chat_replies}</td>
                    <td className="py-1.5 pr-3">{u.overage_replies}</td>
                    <td className="py-1.5 pr-3">${(u.cost_cents / 100).toFixed(2)}</td>
                    <td className="py-1.5">${(u.charged_cents / 100).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={`${panelClasses} mt-6 space-y-6 p-6`} aria-label="Per-vendor AI allowance">
        <div>
          <h3 className="font-semibold">Per-vendor allowance</h3>
          <p className="mt-1 text-xs text-gray-500">Give one vendor more (or fewer) included replies. Empty = the normal setting.</p>
        </div>
        {ai.overrides.map((o) => (
          <div key={o.vendor_id} className="border-t border-gray-100 pt-4">
            <VendorAiOverrideForm
              vendors={[{ id: o.vendor_id, name: o.vendors?.business_name ?? o.vendor_id }]}
              initial={{
                vendorId: o.vendor_id,
                agent: o.included_agent_replies,
                chat: o.included_chat_replies,
                note: o.note,
                expires: dateOnly(o.expires_at),
              }}
            />
          </div>
        ))}
        <div className="border-t border-gray-100 pt-4">
          <p className="mb-2 text-sm font-medium">Add an override</p>
          <VendorAiOverrideForm vendors={vendors.filter((v) => !ai.overrides.some((o) => o.vendor_id === v.id))} />
        </div>
      </section>

    </div>
  );
}
