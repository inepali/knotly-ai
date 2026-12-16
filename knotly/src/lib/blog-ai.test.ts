import { describe, expect, it } from "vitest";
import { BLOG_AI_SYSTEM, BlogAiInput, EDIT_MARK, POST_MARKER, blogAiBudgetMicros, blogAiPrompt, cleanDraft, cutAtWord, microsToUsd, parseWriterOutput, usagePeriod } from "./blog-ai";
import { seoChecks } from "./blog";

const body = (extra = "") =>
  `${extra}How to get wedding clients starts with being easy to find.\n\n## How to get wedding clients from Google\n\nText with a [link](/for-vendors).\n\n## The bottom line\n\nJoin [Knotly](/for-vendors).`;

describe("prompt", () => {
  it("names the title, keyword, audience and only the allowed links", () => {
    const p = blogAiPrompt({ title: "How to Get Wedding Clients", keyword: "how to get wedding clients", audience: "vendor", notes: "" });
    expect(p).toContain("Main keyword: how to get wedding clients");
    expect(p).toContain("/for-vendors");
    expect(p).not.toContain("/for-couples");
    expect(p).not.toContain("<admin_notes>");
  });

  it("puts admin notes in their own tag", () => {
    expect(blogAiPrompt({ title: "T title", keyword: "kw kw", audience: "couple", notes: "Mention Lake Norman" })).toContain("<admin_notes>\nMention Lake Norman\n</admin_notes>");
  });

  it("uses the first keyword as main and lists the rest as supporting", () => {
    const p = blogAiPrompt({ title: "Knot vs WeddingWire", keyword: "the knot alternative for vendors, weddingwire alternative", audience: "vendor", notes: "" });
    expect(p).toContain("Main keyword: the knot alternative for vendors\n");
    expect(p).toContain("Supporting keywords (use each once or twice where natural): weddingwire alternative");
    expect(p).toContain('exact main keyword "the knot alternative for vendors"');
  });

  it("never gives the model a Knotly price", () => {
    expect(BLOG_AI_SYSTEM).not.toMatch(/\$\d/);
  });

  it("needs a title and keyword", () => {
    const base = { postId: "123e4567-e89b-42d3-a456-426614174000", title: "A real title", keyword: "a keyword", audience: "vendor" };
    expect(BlogAiInput.safeParse(base).success).toBe(true);
    expect(BlogAiInput.safeParse({ ...base, keyword: "" }).success).toBe(false);
    expect(BlogAiInput.safeParse({ ...base, title: "Hi" }).success).toBe(false);
  });
});

describe("parseWriterOutput", () => {
  it("reads the header lines and the post after the marker", () => {
    const d = parseWriterOutput(`SEO title: How to Get Wedding Clients\nDescription: A short description.\n${POST_MARKER}\n\nFirst paragraph.\n\n## Section\n\nDescription: not a header here.`)!;
    expect(d.seoTitle).toBe("How to Get Wedding Clients");
    expect(d.description).toBe("A short description.");
    expect(d.body.startsWith("First paragraph.")).toBe(true);
    expect(d.body).toContain("Description: not a header here.");
  });

  it("copes with bold labels and a missing marker", () => {
    const d = parseWriterOutput(`**SEO title:** "Quoted Title"\n**Description:** Desc.\n\nBody text.\n\n## Part`)!;
    expect(d.seoTitle).toBe("Quoted Title");
    expect(d.body.startsWith("Body text.")).toBe(true);
  });

  it("returns null for an empty answer", () => {
    expect(parseWriterOutput("")).toBeNull();
    expect(parseWriterOutput(`SEO title: x\nDescription: y\n${POST_MARKER}\n   `)).toBeNull();
  });
});

describe("cleanDraft", () => {
  const i = { title: "How to Get Wedding Clients", audience: "vendor" as const };

  it("drops a repeated title and turns # into ##", () => {
    const d = cleanDraft({ seoTitle: "S", description: "D", body: `# How to Get Wedding Clients\n\n${body()}\n\n# Another section\n\nMore.` }, i)!;
    expect(d.body.startsWith("How to get wedding clients")).toBe(true);
    expect(d.body).toContain("## Another section");
    expect(d.body).not.toMatch(/^# /m);
  });

  it("unwraps a fenced answer and removes images", () => {
    const d = cleanDraft({ seoTitle: "S", description: "D", body: "```markdown\n" + body("![x](https://img.example/a.png)\n\n") + "\n```" }, i)!;
    expect(d.body).not.toContain("```");
    expect(d.body).not.toContain("![");
  });

  it("keeps allowed Knotly links and outside sources, drops invented Knotly pages", () => {
    const d = cleanDraft({ seoTitle: "S", description: "D", body: body("See [pricing](/pricing), [faq](/faq), [Google](https://support.google.com/business) and [couples](/for-couples).\n\n") }, i)!;
    expect(d.body).toContain("See pricing, [faq](/faq), [Google](https://support.google.com/business) and couples.");
  });

  it("fits the SEO fields and strips a '| Knotly' suffix", () => {
    const d = cleanDraft({ seoTitle: "How to Get Wedding Clients in Charlotte Without Spending on Ads | Knotly", description: "word ".repeat(60), body: body() }, i)!;
    expect(d.seoTitle.length).toBeLessThanOrEqual(60);
    expect(d.seoTitle).not.toContain("Knotly");
    expect(d.description.length).toBeLessThanOrEqual(155);
  });

  it("returns null when there is no real body", () => {
    expect(cleanDraft({ seoTitle: "S", description: "D", body: "Sorry, I can't help." }, i)).toBeNull();
  });
});

describe("helpers", () => {
  it("cuts at a word", () => {
    expect(cutAtWord("one two three four", 9)).toBe("one two");
    expect(cutAtWord("short", 50)).toBe("short");
  });

  it("reads the monthly budget (default $2, 0 switches it off)", () => {
    expect(blogAiBudgetMicros({})).toBe(2_000_000);
    expect(blogAiBudgetMicros({ BLOG_AI_MONTHLY_BUDGET_USD: "5" })).toBe(5_000_000);
    expect(blogAiBudgetMicros({ BLOG_AI_MONTHLY_BUDGET_USD: "0" })).toBe(0);
    expect(blogAiBudgetMicros({ BLOG_AI_MONTHLY_BUDGET_USD: "abc" })).toBe(2_000_000);
  });

  it("uses New York's month, like ai_usage.period", () => {
    expect(usagePeriod(new Date("2027-01-01T03:00:00Z"))).toBe("2026-12-01"); // still Dec 31 in New York
    expect(usagePeriod(new Date("2027-01-15T12:00:00Z"))).toBe("2027-01-01");
  });

  it("shows small costs with three decimals", () => {
    expect(microsToUsd(1500)).toBe("$0.002");
    expect(microsToUsd(2_000_000)).toBe("$2.00");
  });

  it("the SEO tab flags edit notes left in the post", () => {
    const failing = seoChecks({ title: "T", description: "", primary_keyword: "", slug: "t", body_md: `Text\n\n${EDIT_MARK} Add your own example: a venue story.` })
      .filter((c) => !c.ok)
      .map((c) => c.id);
    expect(failing).toContain("edit_notes");
  });
});
