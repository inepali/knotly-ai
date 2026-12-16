// src/agent/blog-writer.ts — Admin → Blog "Write with AI": a first draft of a post from its title and
// main keyword (prompt and clean-up in src/lib/blog-ai.ts). Uses the small model (Haiku 5.5 by
// default, with the help route's fallback), like the Help chat. Admin-only and capped by a monthly
// budget in the server action; logging is the caller's job (onCall), like the Vendor Agent.
// maxOutputTokens is above the chat default (500) because a post is ~1,200 words.
import { generateObject } from "ai";
import { helpModel, helpProviderOptions } from "./models";
import type { ModelCall } from "./vendor/decide";
import { BLOG_AI_MAX_OUTPUT_TOKENS, BLOG_AI_SYSTEM, BlogDraftSchema, blogAiPrompt, type BlogAiInput, type BlogDraft } from "@/lib/blog-ai";

export async function writeBlogDraft(
  i: Pick<BlogAiInput, "title" | "keyword" | "audience" | "notes">,
  opts: { onCall?: (call: ModelCall) => Promise<void> } = {}
): Promise<BlogDraft> {
  const result = await generateObject({
    model: helpModel,
    providerOptions: helpProviderOptions,
    schema: BlogDraftSchema,
    maxOutputTokens: BLOG_AI_MAX_OUTPUT_TOKENS,
    system: BLOG_AI_SYSTEM,
    prompt: blogAiPrompt(i),
  }).catch(async (e: unknown) => {
    await opts.onCall?.({ model: helpModel, error: e });
    throw e;
  });
  await opts.onCall?.({ model: helpModel, usage: result.usage, providerMetadata: result.providerMetadata, response: result.response });
  return result.object;
}
