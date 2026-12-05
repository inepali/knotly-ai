// src/agent/models.ts — the ONLY file that names AI models or imports a provider SDK.
// Everything else imports chatModel / helpModel / embeddingModel from here.
//
// AI_PROVIDER picks the route:
//   "direct"  (default) — Anthropic and OpenAI called with their own keys, as before.
//   "gateway"           — every call goes through Vercel AI Gateway (one balance, budgets,
//                         cost per call). On Vercel it authenticates with OIDC; locally use
//                         `vercel env pull` or AI_GATEWAY_API_KEY.
// Switching is an env change only. Model ids can be overridden per route without a deploy.
import { createAnthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import { gateway } from "ai";

export type AiProvider = "direct" | "gateway";

export function aiProvider(env: NodeJS.ProcessEnv = process.env): AiProvider {
  return env.AI_PROVIDER?.trim().toLowerCase() === "gateway" ? "gateway" : "direct";
}

/** Model ids per route. Gateway ids are "creator/model"; direct ids are the provider's own. */
export function modelIds(env: NodeJS.ProcessEnv = process.env) {
  if (aiProvider(env) === "gateway") {
    return {
      chat: env.AI_CHAT_MODEL ?? "anthropic/claude-sonnet-5",
      help: env.AI_HELP_MODEL ?? "anthropic/claude-haiku-5.5",
      embedding: "openai/text-embedding-3-small", // existing vectors use it; changing it means re-embedding
    };
  }
  return {
    chat: env.AI_CHAT_MODEL_DIRECT ?? "claude-sonnet-5",
    help: env.HELP_MODEL ?? "claude-haiku-5-5",
    embedding: "text-embedding-3-small",
  };
}

const provider = aiProvider();
const ids = modelIds();

function directAnthropic() {
  // Keys not scoped to a workspace must name one on every request.
  const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID;
  if (!workspaceId) {
    console.warn(
      "[models] ANTHROPIC_WORKSPACE_ID is not set; requests fail unless ANTHROPIC_API_KEY is workspace-scoped."
    );
  }
  return createAnthropic({
    headers: workspaceId ? { "anthropic-workspace-id": workspaceId } : undefined,
  });
}

const anthropic = provider === "direct" ? directAnthropic() : null;

/** Vendor Agent and PDF reading. */
export const chatModel = anthropic ? anthropic(ids.chat) : gateway(ids.chat);

/** Help chat and public vendor-page chat: the small, cheap model. */
export const helpModel = anthropic ? anthropic(ids.help) : gateway(ids.help);

/**
 * Gateway only: models to try, in order, if the help model fails (outage, rate limit).
 * Ignored on direct calls. Pass as `providerOptions` to streamText in the help and public chats.
 */
export const helpProviderOptions: Record<string, { models: string[] }> =
  provider === "gateway" ? { gateway: { models: [process.env.AI_HELP_FALLBACK_MODEL ?? "openai/gpt-6-luna"] } } : {};

/** Gateway only: fallback for the Vendor Agent model (same price tier). Ignored on direct calls. */
export const chatProviderOptions: Record<string, { models: string[] }> =
  provider === "gateway" ? { gateway: { models: [process.env.AI_CHAT_FALLBACK_MODEL ?? "anthropic/claude-sonnet-5.5"] } } : {};

/** Knowledge base and vendor-profile embeddings (1536 numbers). */
export const embeddingModel =
  provider === "direct" ? openai.embeddingModel(ids.embedding) : gateway.embeddingModel(ids.embedding);
