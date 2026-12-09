// Packages: what couples can book, and what they can add on top.
import { requireVendor } from "@/lib/vendor-session";
import OfferEditor from "@/components/dashboard/OfferEditor";

export default async function PackagesPage() {
  const { sb, userId } = await requireVendor();
  const { data: vendor } = await sb
    .from("vendors")
    .select(
      "id, vendor_packages(id, name, description, price, inclusions, avatar_path, avatar_updated_at), vendor_addons(id, name, description, price)"
    )
    .eq("id", userId)
    .maybeSingle();
  // Portfolio thumbnails, offered as package images.
  const { data: photos } = await sb
    .from("vendor_portfolio_images")
    .select("id, thumb_path, caption")
    .eq("vendor_id", userId)
    .order("is_cover", { ascending: false })
    .order("sort_order");

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Packages</h1>
      <p className="mt-1 text-sm text-gray-600">
        Your agent prices estimates from these, so keep them current. Prices are whole US dollars.
      </p>
      {!vendor ? (
        <p className="mt-6 rounded-2xl bg-white p-6 text-sm text-gray-600 ring-1 ring-gray-900/5">
          Create your business profile on the Business page first.
        </p>
      ) : (
        <div className="mt-6 space-y-10">
          <OfferEditor kind="package" items={vendor.vendor_packages} photos={photos ?? []} />
          <OfferEditor kind="addon" items={vendor.vendor_addons} />
        </div>
      )}
    </div>
  );
}
