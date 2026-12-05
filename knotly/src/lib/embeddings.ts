// src/lib/embeddings.ts
import { embed } from "ai";
import { embeddingModel } from "@/agent/models";
import { recordAiUsage, type AiUsageContext } from "./ai-usage";
import { supabaseAdmin } from "./supabase/admin";

/** Embeds one text. Pass a usage context to log tokens; failures are logged and rethrown. */
export async function embedText(value: string, log?: AiUsageContext) {
  try {
    const { embedding, usage, providerMetadata } = await embed({ model: embeddingModel, value });
    if (log) await recordAiUsage(log, { model: embeddingModel, usage, providerMetadata });
    return embedding;
  } catch (e) {
    if (log) await recordAiUsage(log, { model: embeddingModel, error: e });
    throw e;
  }
}

// Build one "profile document" per vendor and store its embedding
export async function refreshVendorEmbedding(vendorId: string) {
  const { data: v } = await supabaseAdmin
    .from("vendors")
    .select(
      "business_name, category, bio, metro_slug, price_min, vendor_packages(name, price, inclusions), vendor_addons(name, price), testimonials(body)"
    )
    .eq("id", vendorId)
    .single();
  if (!v) return;

  const doc = [
    `${v.business_name}: ${v.category} in ${v.metro_slug}, from $${v.price_min}`,
    v.bio,
    ...v.vendor_packages.map(
      (p) => `Package ${p.name} $${p.price}: ${p.inclusions.join(", ")}`
    ),
    ...v.vendor_addons.map((a) => `Add-on ${a.name} +$${a.price}`),
    ...v.testimonials.slice(0, 5).map((t) => `Review: ${t.body}`),
  ]
    .filter(Boolean)
    .join("\n");

  await supabaseAdmin
    .from("vendors")
    .update({ embedding: await embedText(doc, { feature: "vendor_profile", vendorId }) })
    .eq("id", vendorId);
}
