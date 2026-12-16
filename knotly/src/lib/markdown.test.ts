import { describe, expect, it } from "vitest";
import { droppedImages, headings, images, inlineText, links, parseInline, parseMarkdown, plainText, readingMinutes, safeHref } from "./markdown";

const IMG = "/media/sites/blog/123e4567-e89b-42d3-a456-426614174000/123e4567-e89b-42d3-a456-426614174000.webp";

describe("parseMarkdown: allow-list", () => {
  it("keeps raw HTML, scripts and iframes as plain text", () => {
    const b = parseMarkdown('<script>alert(1)</script>\n\n<iframe src="x"></iframe>\n\n<b onclick="x">hi</b>');
    expect(b.every((x) => x.type === "paragraph")).toBe(true);
    expect(plainText(b)).toContain("<script>alert(1)</script>");
  });

  it("demotes a # heading to ## (the title is the only H1) and caps at ####", () => {
    const b = parseMarkdown("# Big\n\n###### Small");
    expect(headings(b).map((h) => h.level)).toEqual([2, 4]);
  });

  it("gives headings unique anchor ids", () => {
    expect(headings(parseMarkdown("## How it works\n\n## How it works")).map((h) => h.id)).toEqual(["how-it-works", "how-it-works-2"]);
  });

  it("keeps only blog uploads as images", () => {
    const md = `![Alt](${IMG})\n\n![x](https://evil.example/x.png)\n\n![y](/media/portfolio/abc/x.webp)`;
    const b = parseMarkdown(md);
    expect(images(b)).toEqual([{ type: "image", src: IMG, alt: "Alt" }]);
    expect(droppedImages(md)).toEqual(["https://evil.example/x.png", "/media/portfolio/abc/x.webp"]);
  });

  it("parses lists, quotes, rules and tables", () => {
    const b = parseMarkdown("- a\n- b\n\n3. c\n4. d\n\n> q\n\n---\n\n| A | B |\n|---|--:|\n| 1 | 2 |");
    expect(b.map((x) => x.type)).toEqual(["list", "list", "quote", "hr", "table"]);
    expect(b[1]).toMatchObject({ ordered: true, start: 3 });
    expect(b[4]).toMatchObject({ align: [null, "right"] });
  });
});

describe("parseInline", () => {
  it("reads bold, italic, code and links; snake_case stays text", () => {
    const n = parseInline("**b** *i* _e_ `c` snake_case_word [t](/faq)");
    expect(n.map((x) => x.type)).toEqual(["strong", "text", "em", "text", "em", "text", "code", "text", "link"]);
    expect(inlineText(n)).toBe("b i e c snake_case_word t");
  });

  it("drops unsafe links but keeps their text", () => {
    const n = parseInline("[x](javascript:alert(1)) [y](//evil.com) [z](data:text/html,hi)");
    expect(n.some((x) => x.type === "link")).toBe(false);
    expect(inlineText(n)).toBe("x y z");
  });

  it("marks outside links external and knotly.net internal", () => {
    expect(links(parseMarkdown("[a](https://example.com) [b](https://www.knotly.net/faq) [c](/blog) [d](mailto:hi@knotly.net)"))).toEqual([
      { href: "https://example.com", external: true },
      { href: "https://www.knotly.net/faq", external: false },
      { href: "/blog", external: false },
      { href: "mailto:hi@knotly.net", external: true },
    ]);
  });

  it("turns two trailing spaces or a trailing backslash into a line break", () => {
    const [p] = parseMarkdown("one  \ntwo\\\nthree\nfour");
    expect(p.type === "paragraph" && p.children.map((x) => x.type)).toEqual(["text", "br", "text", "br", "text"]);
    expect(plainText([p])).toBe("one two three four");
  });

  it("escapes with backslash", () => {
    expect(inlineText(parseInline("\\*not italic\\*"))).toBe("*not italic*");
  });
});

describe("helpers", () => {
  it("safeHref", () => {
    expect(safeHref("/for-vendors")).toEqual({ href: "/for-vendors", external: false });
    expect(safeHref("#section-1")).toEqual({ href: "#section-1", external: false });
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("/\\evil.com")).toBeNull();
    expect(safeHref("https://a.com/x y")).toBeNull();
  });

  it("reading time is at least a minute, about 225 words a minute", () => {
    expect(readingMinutes(parseMarkdown("hi"))).toBe(1);
    expect(readingMinutes(parseMarkdown(Array(900).fill("word").join(" ")))).toBe(4);
  });
});
