// src/app/embed/[key]/page.tsx — the Website Assistant chat inside the iframe that widget.js puts
// on the vendor's site. src/proxy.ts limits who may frame it (frame-ancestors = vendor's domains).
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { WidgetChat } from "@/components/vendor/TalkToAgent";
import { loadWidget } from "@/lib/widget-access";
import { loadChatVendor } from "@/lib/public-chat-vendor";
import { categoryLabel } from "@/lib/categories";
import { normalizeDomain } from "@/lib/widget";

export const metadata: Metadata = { title: "Chat", robots: { index: false, follow: false } };

export default async function EmbedPage({ params, searchParams }: PageProps<"/embed/[key]">) {
  const { key } = await params;
  const { host } = await searchParams;
  const widget = await loadWidget(key);
  if (!widget) notFound();
  const vendor = await loadChatVendor(widget.vendorId, { widget: true });
  if (!vendor) notFound();
  const pageHost = typeof host === "string" ? normalizeDomain(host) : null;

  return (
    <WidgetChat
      vendorId={vendor.id}
      businessName={vendor.businessName}
      agentName={vendor.agentName}
      categoryPlural={`${categoryLabel(vendor.category).toLowerCase()}s`}
      returnPath="/"
      estimateHref="/"
      widget={{ key, host: pageHost }}
      color={widget.color}
      greetingText={widget.greeting}
    />
  );
}
