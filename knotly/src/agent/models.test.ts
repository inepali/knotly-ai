import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { aiProvider, modelIds } from "./models";

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

describe("aiProvider", () => {
  it("defaults to direct", () => {
    expect(aiProvider(env({}))).toBe("direct");
    expect(aiProvider(env({ AI_PROVIDER: "something-else" }))).toBe("direct");
  });

  it("uses the gateway when asked", () => {
    expect(aiProvider(env({ AI_PROVIDER: "gateway" }))).toBe("gateway");
    expect(aiProvider(env({ AI_PROVIDER: " Gateway " }))).toBe("gateway");
  });
});

describe("modelIds", () => {
  it("keeps today's models when direct", () => {
    expect(modelIds(env({}))).toEqual({
      chat: "claude-sonnet-5",
      help: "claude-haiku-5-5",
      embedding: "text-embedding-3-small",
    });
  });

  it("uses Gateway ids for the same models", () => {
    expect(modelIds(env({ AI_PROVIDER: "gateway" }))).toEqual({
      chat: "anthropic/claude-sonnet-5",
      help: "anthropic/claude-haiku-5.5",
      embedding: "openai/text-embedding-3-small",
    });
  });

  it("lets env override the chat and help models", () => {
    expect(modelIds(env({ HELP_MODEL: "claude-x" })).help).toBe("claude-x");
    const gw = modelIds(env({ AI_PROVIDER: "gateway", AI_CHAT_MODEL: "a/b", AI_HELP_MODEL: "c/d" }));
    expect(gw.chat).toBe("a/b");
    expect(gw.help).toBe("c/d");
  });

  it("never lets env change the embedding model (stored vectors depend on it)", () => {
    expect(modelIds(env({ AI_PROVIDER: "gateway", AI_EMBEDDING_MODEL: "x/y" })).embedding).toBe(
      "openai/text-embedding-3-small"
    );
  });
});

describe("one place for models", () => {
  it("only src/agent/models.ts imports a provider SDK", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx|mts)$/.test(name) && !name.endsWith(".test.ts")) {
          const code = readFileSync(path, "utf8");
          if (/from ["']@ai-sdk\/(openai|anthropic)["']/.test(code)) offenders.push(relative(root, path));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual(["agent/models.ts"]);
  });
});
