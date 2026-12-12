// /client/dashboard/request/[vendorId] — ask one vendor to work with you (client-direct-request-spec.md §1).
// With terms (package, hours or an offer) it's a direct request; without them the couple is sent to
// the estimate path on Our Wedding. Prices and fees come from the database, never from this file.
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireCouple } from "@/lib/couple-session";
import { getProject } from "@/lib/actions/wedding";
import { categoryLabel, HOURLY_CATEGORIES } from "@/lib/categories";
import { loadMetros, metroLabel } from "@/lib/metros";
import RequestForm from "@/components/requests/RequestForm";

export const metadata = { title: "Request a vendor · Knotly" };

type Pkg = { id: string; name: string; price: number; hours: number | string | null; active: boolean | null };

export default async function RequestVendorPage({ params, searchParams }: PageProps<"/client/dashboard/request/[vendorId]">) {
  const { vendorId } = await params;
  if (!z.uuid().safeParse(vendorId).success) notFound();
  const sp = await searchParams;
  const preselect = typeof sp.package === "string" && z.uuid().safeParse(sp.package).success ? sp.package : null;

  const { sb, userId } = await requireCouple();
  const [{ data: vendor }, project, metros, { data: open }] = await Promise.all([
    sb
      .from("vendors")
      .select("id, business_name, category, metro_slug, published, launch_area_ok, vendor_packages(id, name, price, hours, active)")
      .eq("id", vendorId)
      .maybeSingle(),
    getProject(sb, userId),
    loadMetros(sb),
    sb.from("direct_requests").select("id").eq("vendor_id", vendorId).in("status", ["sent", "clarifying", "proposed"]).limit(1),
  ]);
  if (!vendor || !vendor.published) notFound();

  const packages = ((vendor.vendor_packages ?? []) as Pkg[])
    .filter((p) => p.active !== false && p.price > 0)
    .sort((a, b) => a.price - b.price)
    .map((p) => ({ id: p.id, name: p.name, price: p.price, hours: p.hours == null ? null : Number(p.hours) }));
  const metro = metros.find((m) => m.slug === project?.metro_slug);
  const back = (
    <Link href="/client/dashboard/our-wedding" className="text-sm text-cyan-700 underline">
      ← Back to Our Wedding
    </Link>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {back}
      <header>
        <p className="text-xs font-semibold tracking-wide text-cyan-700 uppercase">{categoryLabel(vendor.category)}</p>
        <h1 className="font-display mt-1 text-2xl font-semibold tracking-tight">Request {vendor.business_name}</h1>
        <p className="mt-2 text-sm text-gray-600">
          Add your terms and {vendor.business_name} can accept right away, ask a question, or send you a custom package. Leave the
          terms empty to ask for an estimate instead.
        </p>
      </header>

      {!project ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Set up your wedding first. <Link href="/client/dashboard/our-wedding" className="underline">Go to Our Wedding</Link>
        </p>
      ) : vendor.launch_area_ok === false ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{vendor.business_name} can&apos;t take requests yet.</p>
      ) : (open ?? []).length > 0 ? (
        <p className="rounded-xl bg-cyan-50 p-4 text-sm text-cyan-900">
          You already have an open request with {vendor.business_name}.{" "}
          <Link href="/client/dashboard/our-wedding#requests" className="underline">See it on Our Wedding</Link>
        </p>
      ) : (
        <RequestForm
          vendor={{ id: vendor.id, name: vendor.business_name, category: vendor.category }}
          hourly={HOURLY_CATEGORIES.has(vendor.category)}
          packages={packages}
          preselectPackage={preselect}
          wedding={{
            date: project.wedding_date ?? "",
            venue: project.venue ?? "",
            venuePlaceId: project.venue_place_id ?? null,
            guestCount: project.guest_count ?? null,
            metro: project.metro_slug ?? null,
            metroLabel: metro ? metroLabel(metro) : null,
          }}
        />
      )}
    </div>
  );
}
