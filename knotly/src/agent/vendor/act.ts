// src/agent/vendor/act.ts
import "server-only";
import { coupleEmails } from "@/lib/couple-members";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { notify } from "@/lib/email";
import { sendWalletAlert } from "@/lib/wallet-alerts";
import { REASONS } from "./gate";
import type { Decision } from "./decide";
import type { VendorCtx } from "./context";
import type { Priced } from "./pricing";
import { siteUrl } from "@/lib/site";

const APP = siteUrl();
const emailOf = async (id: string) =>
  (await db.from("profiles").select("email").eq("id", id).single()).data
    ?.email ?? "";
const projectOf = async (threadId: string) =>
  ((await db.from("threads").select("project_id").eq("id", threadId).single()).data?.project_id as string | undefined) ?? null;

/** Postgres error code when the vendor's wallet can't hold the $1 lead fee (quotes trigger). */
export const INSUFFICIENT_BALANCE = "KN402";

export type ActOutcome = "sent" | "insufficient_balance";

// Send the decision for real. An estimate the wallet can't cover isn't sent at all
// (no estimate, no message): the caller escalates or tells the vendor to reload.
export async function act(
  d: Decision,
  ctx: VendorCtx,
  priced: Priced | null,
  message = d.message
): Promise<ActOutcome> {
  let body = message;
  const payload: Record<string, unknown> = { responseType: d.responseType };

  if (d.responseType === "quote" && priced) {
    const validUntil = new Date(
      Date.now() + ctx.settings.quote_valid_days * 86_400_000
    )
      .toISOString()
      .slice(0, 10);
    const { data: q, error } = await db
      .from("quotes")
      .insert({
        thread_id: ctx.threadId,
        package_id: priced.packageId,
        line_items: priced.lines,
        total: priced.total,
        valid_until: validUntil,
      })
      .select("id")
      .single();
    if (error?.code === INSUFFICIENT_BALANCE) return "insufficient_balance";
    if (error || !q) throw new Error(`estimate not saved: ${error?.message ?? "no row"}`);
    payload.quoteId = q.id;
    // The $1 hold lowered the available balance: maybe time for a low-balance email.
    await sendWalletAlert(db, ctx.vendor.id, notify);
    // The couple sees the price when they open the estimate (that's when credits are charged, Lesson 17)
    body +=
      `\n\nI've prepared an estimate for you, valid until ${validUntil}. Tap "Review estimate" to see it. ` +
      `Estimates are confirmed in your contract.`;
    await db
      .from("threads")
      .update({ status: "quoted" })
      .eq("id", ctx.threadId);
    // Vendor always gets a copy of estimates their agent sends
    await notify(
      await emailOf(ctx.vendor.id),
      `Your agent sent an estimate: $${priced.total}`,
      body,
      `${APP}/inbox/${ctx.threadId}`
    );
  }
  if (d.responseType === "hold" && ctx.wedding.wedding_date) {
    await db.from("vendor_availability").insert({
      vendor_id: ctx.vendor.id,
      date: ctx.wedding.wedding_date,
      status: "held",
      thread_id: ctx.threadId,
      hold_expires_at: new Date(
        Date.now() + ctx.settings.hold_days * 86_400_000
      ).toISOString(),
    });
    await db.from("threads").update({ status: "held" }).eq("id", ctx.threadId);
  }
  if (d.responseType === "decline") {
    await db
      .from("threads")
      .update({ status: "declined" })
      .eq("id", ctx.threadId);
    // Declining a posted project is silent: the couple never hears from vendors who passed.
    const { data: t } = await db
      .from("threads")
      .select("origin")
      .eq("id", ctx.threadId)
      .single();
    if (t?.origin === "post") return "sent";
  }

  await db
    .from("messages")
    .insert({
      thread_id: ctx.threadId,
      sender: "vendor_agent",
      status: "sent",
      body,
      payload,
    });
  // Both partners hear about it.
  const projectId = await projectOf(ctx.threadId);
  for (const to of projectId ? await coupleEmails(projectId) : [])
    await notify(to, `New reply from ${ctx.vendor.business_name}`, `${ctx.vendor.business_name} replied to your inquiry.`, `${APP}/client/dashboard/our-wedding?step=4`);
  return "sent";
}

// Hand it to the human vendor
export async function escalate(
  d: Decision,
  ctx: VendorCtx,
  priced: Priced | null,
  violations: string[],
  opts: { managedByWorkflow?: boolean } = {}
): Promise<string | null> {
  const reason = violations.map((x) => REASONS[x] ?? x).join("; ");
  const { data: row, error } = await db
    .from("escalations")
    .insert({
      thread_id: ctx.threadId,
      vendor_id: ctx.vendor.id,
      violations,
      reason,
      decision: d,
      total: priced?.total ?? null,
      due_at: new Date(Date.now() + 2 * 3_600_000).toISOString(), // remind after 2h (Lesson 16)
      managed_by_workflow: opts.managedByWorkflow ?? false,
    })
    .select("id")
    .single();
  if (error) throw new Error(`escalation insert: ${error.message}`);
  const because = d.citedInstruction ? ` Because of your note: "${d.citedInstruction}".` : "";
  await notify(
    await emailOf(ctx.vendor.id),
    "Your Knotly agent needs you",
    `Reason: ${reason}.${because} It drafted a reply for you to approve, edit, or reject.`,
    `${APP}/vendor/dashboard/leads`
  );
  return (row?.id as string | undefined) ?? null;
}
