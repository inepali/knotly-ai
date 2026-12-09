// Admin: "What you do" change requests (vendor-category-lock-spec.md §4). Oldest first.
// Release unlocks the vendor's category so they choose again; Decline keeps it (with a note).
import Link from "next/link";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadCategoryRequests } from "@/lib/actions/category-lock";
import { loadTeam } from "@/lib/admin/data";
import { ageLabel, etDateTime } from "@/lib/admin/time";
import { categoryLabel } from "@/lib/categories";
import { vendorPath } from "@/lib/vendor-seo";
import { Badge, money } from "@/components/admin/dashboard/Bits";
import Assignee from "@/components/admin/dashboard/Assignee";
import CategoryRequestActions from "@/components/admin/CategoryRequestActions";
import { panelClasses } from "@/components/ui/fields";

export const metadata = { title: "Category requests · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function CategoryRequestsPage(props: PageProps<"/admin/category-requests">) {
  const me = await requireAdmin();
  const sp = await props.searchParams;
  const view = sp.view === "decided" ? "decided" : "pending";
  const [rows, team] = await Promise.all([
    loadCategoryRequests(supabaseAdmin, me.userId, view === "pending" ? "pending" : null),
    loadTeam(me.userId),
  ]);
  const list = view === "pending" ? rows : rows.filter((r) => r.status !== "pending").slice(0, 100);
  const options = team.map((t) => ({ id: t.id, name: t.full_name || t.email || "Admin", owner: t.admin_level === "owner" }));
  const now = new Date();

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Category requests</h1>
      <p className="mt-1 text-sm text-gray-600">
        Vendors asking to change &ldquo;What you do&rdquo;. Release unlocks it so they choose again; lead fees are never refunded.
      </p>
      <nav className="mt-4 flex gap-4 text-sm">
        <Link href="/admin/category-requests" className={view === "pending" ? "font-semibold text-gray-900" : "text-cyan-700 hover:underline"}>
          Waiting
        </Link>
        <Link href="/admin/category-requests?view=decided" className={view === "decided" ? "font-semibold text-gray-900" : "text-cyan-700 hover:underline"}>
          Decided
        </Link>
      </nav>

      {list.length === 0 ? (
        <p className="mt-8 text-sm text-gray-500">{view === "pending" ? "Nothing waiting." : "No decided requests yet."}</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {list.map((r) => {
            const path = vendorPath({ slug: r.slug, metro_slug: r.metro_slug, category: r.current_category });
            return (
              <li key={r.id} className={`${panelClasses} grid gap-4 p-5 md:grid-cols-[1fr_18rem]`}>
                <div className="space-y-2 text-sm">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <Link href={`/admin/vendors/${r.vendor_id}`} className="font-semibold text-gray-900 hover:underline">
                      {r.business_name || r.vendor_email}
                    </Link>
                    {r.is_test && <Badge>Test vendor</Badge>}
                    <time className="text-xs text-gray-500" dateTime={r.created_at} title={etDateTime(r.created_at)}>
                      asked {ageLabel(r.created_at, now)} ago
                    </time>
                  </div>
                  <p className="text-gray-800">
                    {categoryLabel(r.from_category)} → <span className="font-semibold">{categoryLabel(r.to_category)}</span>
                    {r.current_category !== r.from_category && (
                      <span className="text-gray-500"> (now {categoryLabel(r.current_category)})</span>
                    )}
                  </p>
                  {r.vendor_note && <p className="rounded-lg bg-gray-50 p-2 text-gray-700">&ldquo;{r.vendor_note}&rdquo;</p>}
                  <p className="text-xs text-gray-600">
                    {r.open_leads} open lead{r.open_leads === 1 ? "" : "s"} in the current category · {r.estimates} estimate
                    {r.estimates === 1 ? "" : "s"} sent · {money(Number(r.lead_fee_cents))} lead fees charged · {r.packages} package
                    {r.packages === 1 ? "" : "s"}
                  </p>
                  <p className="flex flex-wrap gap-3 text-xs">
                    {r.signed_up_at && <span className="text-gray-500">Signed up {ageLabel(r.signed_up_at, now)} ago</span>}
                    {path && (
                      <a href={path} target="_blank" rel="noreferrer" className="text-cyan-700 hover:underline">
                        Public page ↗
                      </a>
                    )}
                    {r.website && (
                      <a href={r.website} target="_blank" rel="noreferrer" className="text-cyan-700 hover:underline">
                        Website ↗
                      </a>
                    )}
                    <Link href={`/admin/vendors/${r.vendor_id}?tab=activity`} className="text-cyan-700 hover:underline">
                      Activity
                    </Link>
                  </p>
                </div>
                <div className="space-y-3">
                  {r.status === "pending" ? (
                    <>
                      <Assignee type="category_request" id={r.id} assigneeId={r.assignee_id} team={options} meId={me.userId} />
                      <CategoryRequestActions requestId={r.id} business={r.business_name || "this vendor"} />
                    </>
                  ) : (
                    <p className="text-sm text-gray-700">
                      <Badge tone={r.status === "released" ? "green" : undefined}>{r.status}</Badge>
                      {r.decided_by_name && <span className="ml-2">by {r.decided_by_name}</span>}
                      {r.decided_at && <span className="ml-2 text-xs text-gray-500">{etDateTime(r.decided_at)}</span>}
                      {r.admin_note && <span className="mt-1 block text-gray-600">{r.admin_note}</span>}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
