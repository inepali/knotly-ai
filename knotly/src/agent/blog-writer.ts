// src/agent/blog-writer.ts — Admin → Blog "Write with AI": a first draft of a post from its title and
// keywords (prompt, answer format and clean-up in src/lib/blog-ai.ts). Uses the small model (Haiku 5.5
// by default, with the help route's fallback), like the Help chat. Admin-only and capped by a monthly
// budget in the server action; logging is the caller's job (onCall), like the Vendor Agent.
// Plain text, not generateObject: a whole post inside a JSON string came back empty too often.
// maxOutputTokens is above the chat default (500) because a post is ~1,200 words.
import { generateText } from "ai";
import { helpModel, helpProviderOptions } from "./models";
import type { ModelCall } from "./vendor/decide";
import { BLOG_AI_MAX_OUTPUT_TOKENS, BLOG_AI_SYSTEM, blogAiPrompt, parseWriterOutput, type BlogAiInput, type BlogDraft } from "@/lib/blog-ai";

export class BlogWriterEmpty extends Error {
  constructor(public finishReason: string | undefined) {
    super(`The model returned no post (finish reason: ${finishReason ?? "unknown"}).`);
  }
}

export async function writeBlogDraft(
  i: Pick<BlogAiInput, "title" | "keyword" | "audience" | "notes">,
  opts: { onCall?: (call: ModelCall) => Promise<void> } = {}
): Promise<BlogDraft> {
  const result = await generateText({
    model: helpModel,
    providerOptions: helpProviderOptions,
    maxOutputTokens: BLOG_AI_MAX_OUTPUT_TOKENS,
    system: BLOG_AI_SYSTEM,
    prompt: blogAiPrompt(i),
  }).catch(async (e: unknown) => {
    await opts.onCall?.({ model: helpModel, error: e });
    throw e;
  });
  await opts.onCall?.({ model: helpModel, usage: result.usage, providerMetadata: result.providerMetadata, response: result.response });
  const draft = parseWriterOutput(result.text ?? "");
  if (!draft) throw new BlogWriterEmpty(result.finishReason);
  return draft;
}
