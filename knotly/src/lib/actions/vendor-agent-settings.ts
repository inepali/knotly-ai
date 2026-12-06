// src/lib/actions/vendor-agent-settings.ts — the Vendor Agent's rules, autonomy and stats
// (shared by chat tools and forms).
import { autonomyLockReason, draftOnlyNow } from "@/lib/autonomy";
import { z } from "zod";
import { RuleSchema } from "@/agent/vendor/rules";
import { CUSTOM_INSTRUCTIONS_MAX, cleanInstructions } from "@/agent/vendor/instructions";
import { AgentName } from "@/lib/public-chat";
import { fail, ok, parseInput, type Sb } from "./result";

export const SaveRuleInput = z.object({
  rule: RuleSchema,
  sourceText: z.string().describe("The vendor's own words for this rule"),
});
export type SaveRuleInput = z.input<typeof SaveRuleInput>;

export const SetAutonomyInput = z.object({ level: z.number().int().min(0).max(3) });
export type SetAutonomyInput = z.input<typeof SetAutonomyInput>;

export async function saveRule(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveRuleInput, input);
  if (!p.ok) return p;
  const { rule, sourceText } = p.data;

  const { kind, ...params } = rule;
  // One active rule per kind (except blackout / always_review, which can repeat)
  if (!["blackout_weekday", "always_review"].includes(kind)) {
    await sb.from("vendor_agent_rules").update({ active: false }).eq("vendor_id", userId).eq("kind", kind);
  }
  const { data, error } = await sb
    .from("vendor_agent_rules")
    .insert({ vendor_id: userId, kind, params, source_text: sourceText })
    .select("id, kind, params")
    .single();
  if (error?.message.includes("vendor_agent_rules_vendor_id_fkey")) {
    return fail("Save your Business profile first (Business page), then add rules.");
  }
  return error ? fail(error.message) : ok({ saved: data });
}

export async function listRules(sb: Sb, userId: string) {
  const [{ data: rules }, { data: settings }] = await Promise.all([
    sb.from("vendor_agent_rules").select("id, kind, params, source_text").eq("vendor_id", userId).eq("active", true),
    sb.from("vendor_agent_settings").select("*").eq("vendor_id", userId).single(),
  ]);
  return ok({ rules, settings });
}

export async function setAutonomy(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SetAutonomyInput, input);
  if (!p.ok) return p;
  const { level } = p.data;

  // Anything above Shadow (drafts only) waits for the vendor's first 14 days and 10 approved drafts.
  if (level > 0) {
    const [{ data: s }, { data: st }] = await Promise.all([
      sb.from("vendor_agent_stats").select("approved_as_is, changed_by_human").eq("vendor_id", userId).maybeSingle(),
      sb.from("vendor_agent_settings").select("draft_only_until").eq("vendor_id", userId).maybeSingle(),
    ]);
    const why = autonomyLockReason((s?.approved_as_is ?? 0) + (s?.changed_by_human ?? 0), st?.draft_only_until ?? null);
    if (why) return fail(why);
  }
  const { error } = await sb.from("vendor_agent_settings").update({ autonomy_level: level }).eq("vendor_id", userId);
  return error ? fail(error.message) : ok({ level });
}

export const SaveCustomInstructionsInput = z.object({
  text: z
    .string()
    .transform(cleanInstructions)
    .pipe(z.string().max(CUSTOM_INSTRUCTIONS_MAX, `Keep it under ${CUSTOM_INSTRUCTIONS_MAX.toLocaleString("en-US")} characters.`)),
});
export type SaveCustomInstructionsInput = z.input<typeof SaveCustomInstructionsInput>;

/** Plain-English rules the structured rule types don't cover. An empty box clears them. */
export async function saveCustomInstructions(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveCustomInstructionsInput, input);
  if (!p.ok) return p;
  const text = p.data.text || null;
  const updatedAt = new Date().toISOString();

  const { data, error } = await sb
    .from("vendor_agent_settings")
    .update({ agent_custom_instructions: text, agent_custom_instructions_updated_at: updatedAt })
    .eq("vendor_id", userId)
    .select("vendor_id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Save your Business profile first (Business page), then add notes.");
  return ok({ text, updatedAt });
}

export async function getAgentStats(sb: Sb, userId: string) {
  const [{ data: s }, { data: st }] = await Promise.all([
    sb.from("vendor_agent_stats").select("*").eq("vendor_id", userId).maybeSingle(),
    sb.from("vendor_agent_settings").select("autonomy_level, draft_only_until").eq("vendor_id", userId).single(),
  ]);
  const until = (st?.draft_only_until as string | null | undefined) ?? null;
  const approved = s?.approved_as_is ?? 0,
    changed = s?.changed_by_human ?? 0;
  const approvalRate = approved + changed ? approved / (approved + changed) : null;
  return ok({
    ...s,
    level: st?.autonomy_level,
    approvalRate,
    autonomyLock: autonomyLockReason(approved + changed, until),
    draftOnlyNow: draftOnlyNow(until),
    suggestion:
      !draftOnlyNow(until) && approved >= 20 && (approvalRate ?? 0) >= 0.9 && (st?.autonomy_level ?? 0) < 2
        ? "You approved 90%+ of drafts unchanged. Consider Autopilot (level 2)."
        : null,
  });
}

export const RemoveRuleInput = z.object({ id: z.uuid("That rule doesn't exist.") });
export type RemoveRuleInput = z.input<typeof RemoveRuleInput>;

/** Turn a rule off. It's kept (inactive) so the agent's past decisions can still be explained. */
export async function removeRule(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(RemoveRuleInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb
    .from("vendor_agent_rules")
    .update({ active: false })
    .eq("id", p.data.id)
    .eq("vendor_id", userId)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Rule not found.");
  return ok({ removed: p.data.id });
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** One plain-English line for a saved rule (kind + params as stored). */
export function describeRule(kind: string, params: Record<string, unknown>): string {
  const n = (k: string) => Number(params[k]);
  switch (kind) {
    case "price_floor":
      return `Never quote less than $${n("amount").toLocaleString("en-US")}`;
    case "max_discount":
      return `Discount at most ${n("percent")}%`;
    case "capacity_per_day":
      return `Take at most ${n("max")} wedding${n("max") === 1 ? "" : "s"} per day`;
    case "blackout_weekday": {
      const months = Array.isArray(params.months)
        ? (params.months as number[]).map((m) => MONTHS[m - 1]).join(", ")
        : "";
      return `Never available on ${WEEKDAYS[n("weekday")] ?? "?"}s${months ? ` in ${months}` : ""}`;
    }
    case "service_radius":
      return `Only travel within ${n("miles")} miles`;
    case "always_review": {
      const field = {
        guest_count: "guest count",
        days_until_wedding: "days until the wedding",
        budget_for_category: "budget for my category",
      }[String(params.field)];
      return `Ask me first when ${field ?? params.field} is ${params.op === ">" ? "over" : "under"} ${Number(params.value).toLocaleString("en-US")}`;
    }
    default:
      return kind;
  }
}

export const SaveAgentIdentityInput = z.object({
  name: AgentName,
  enabled: z.boolean(),
});
export type SaveAgentIdentityInput = z.input<typeof SaveAgentIdentityInput>;

/** The assistant's name couples see ("Talk to Maya") and whether the chat shows on the public page. */
export async function saveAgentIdentity(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveAgentIdentityInput, input);
  if (!p.ok) return p;
  const name = p.data.name || null;
  const { data, error } = await sb
    .from("vendor_agent_settings")
    .update({ agent_display_name: name, public_chat_enabled: p.data.enabled })
    .eq("vendor_id", userId)
    .select("vendor_id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Save your Business profile first (Business page), then name your assistant.");
  return ok({ name, enabled: p.data.enabled });
}
