// src/lib/markdown.ts — the blog's Markdown, parsed into a small tree that React renders
// (components/blog/Markdown.tsx). Safe by construction: there is no HTML string anywhere, so raw
// HTML, scripts and iframes in a post are just text. Only an allow-list of syntax becomes markup
// (admin-blog-spec.md §3):
//   ## / ### / #### headings (a # H1 becomes an H2: the post title is the page's only H1)
//   paragraphs, **bold**, *italic* / _italic_, `code`, [links](url), line breaks (two spaces or \)
//   - / * / 1. lists (one level), > quotes, --- rules, | tables |, ![alt](image) on its own line
// Links: Knotly paths (/...), #anchors, https://, http:// and mailto: only. Images: only blog
// uploads (/media/sites/blog/...). Anything else is dropped (links keep their text).
// Safe to import in the browser (the editor preview and SEO checks use it).

export type Inline =
  | { type: "text"; value: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; external: boolean; children: Inline[] }
  | { type: "br" };

export type Block =
  | { type: "heading"; level: 2 | 3 | 4; id: string; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; start: number; items: Inline[][] }
  | { type: "quote"; children: Block[] }
  | { type: "hr" }
  | { type: "image"; src: string; alt: string }
  | { type: "table"; head: Inline[][]; align: ("left" | "center" | "right" | null)[]; rows: Inline[][][] };

/** Where a blog image must live: an upload in the sites area under blog/{post id}/. */
export const BLOG_IMAGE_SRC = /^\/media\/sites\/blog\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9-]{1,100}\.(webp|jpg)$/;

/** Hosts that count as Knotly (internal links, no new tab). */
const OWN_HOST = /^(www\.)?knotly\.net$/i;

/** A link we'll render, or null (then only its text shows). */
export function safeHref(raw: string): { href: string; external: boolean } | null {
  const href = raw.trim();
  if (!href || /[\s<>"]/.test(href)) return null;
  if (href.startsWith("#")) return /^#[A-Za-z0-9-]{1,80}$/.test(href) ? { href, external: false } : null;
  if (href.startsWith("/")) return href.startsWith("//") || href.startsWith("/\\") ? null : { href, external: false };
  if (/^mailto:[^@\s]+@[^@\s]+$/i.test(href)) return { href, external: true };
  const m = /^https?:\/\/([^/?#:]+)(:\d+)?([/?#].*)?$/i.exec(href);
  if (!m) return null;
  return { href, external: !OWN_HOST.test(m[1]) };
}

/** "How much? (2027)" → "how-much-2027": heading anchors. */
export function anchorId(text: string) {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "section"
  );
}

// ---- inline ------------------------------------------------------------------------------------

const ESCAPABLE = "\\`*_{}[]()#+-.!|>~";

function pushText(out: Inline[], value: string) {
  if (!value) return;
  const last = out[out.length - 1];
  if (last?.type === "text") last.value += value;
  else out.push({ type: "text", value });
}

/** Index of the closing delimiter, skipping backslash escapes and code spans. -1 if none. */
function findClose(s: string, from: number, delim: string) {
  for (let i = from; i < s.length; i++) {
    if (s[i] === "\\") {
      i++;
      continue;
    }
    if (s[i] === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > 0) i = end;
      continue;
    }
    if (s.startsWith(delim, i)) {
      // ** must not be read as a closing * for italic.
      if (delim === "*" && s[i + 1] === "*") {
        i++;
        continue;
      }
      return i;
    }
  }
  return -1;
}

/** "[text](url)" starting at i: [end index, text, url] or null. Brackets may nest one level. */
function readLink(s: string, i: number): [number, string, string] | null {
  let depth = 0;
  let j = i;
  for (; j < s.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "[") depth++;
    else if (s[j] === "]" && --depth === 0) break;
  }
  if (j >= s.length || s[j + 1] !== "(") return null;
  // The closing ")" (parentheses inside the URL may nest).
  let close = -1;
  for (let k = j + 2, open = 1; k < s.length; k++) {
    if (s[k] === "(") open++;
    else if (s[k] === ")" && --open === 0) {
      close = k;
      break;
    }
  }
  if (close < 0) return null;
  const url = s.slice(j + 2, close).trim().split(/\s+/)[0] ?? "";
  return [close + 1, s.slice(i + 1, j), url];
}

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  if (depth > 6) {
    pushText(out, s);
    return out;
  }
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "\\") {
      const n = s[i + 1];
      if (n === undefined || n === "\n") {
        out.push({ type: "br" }); // backslash at the end of a line = line break
        i += n === undefined ? 1 : 2;
      } else if (ESCAPABLE.includes(n)) {
        pushText(out, n);
        i += 2;
      } else {
        pushText(out, c);
        i++;
      }
      continue;
    }
    if (c === "\n") {
      // Two trailing spaces (already trimmed into "  \n") or a plain newline inside a paragraph.
      if (s.slice(Math.max(0, i - 2), i) === "  ") {
        const last = out[out.length - 1];
        if (last?.type === "text") last.value = last.value.replace(/ +$/, "");
        out.push({ type: "br" });
      } else pushText(out, " ");
      i++;
      continue;
    }
    if (c === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i + 1) {
        out.push({ type: "code", value: s.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (s.startsWith("**", i) || s.startsWith("__", i)) {
      const d = s.slice(i, i + 2);
      const end = findClose(s, i + 2, d);
      if (end > i + 2 && s[i + 2] !== " ") {
        out.push({ type: "strong", children: parseInline(s.slice(i + 2, end), depth + 1) });
        i = end + 2;
        continue;
      }
    }
    if ((c === "*" || c === "_") && s[i + 1] !== c && s[i + 1] !== " " && s[i + 1] !== undefined) {
      // _ only opens at a word start, so snake_case stays text.
      if (c === "*" || i === 0 || !/[A-Za-z0-9]/.test(s[i - 1])) {
        const end = findClose(s, i + 1, c);
        if (end > i + 1 && s[end - 1] !== " " && (c === "*" || !/[A-Za-z0-9]/.test(s[end + 1] ?? ""))) {
          out.push({ type: "em", children: parseInline(s.slice(i + 1, end), depth + 1) });
          i = end + 1;
          continue;
        }
      }
    }
    if (c === "[") {
      const link = readLink(s, i);
      if (link) {
        const [end, text, url] = link;
        const safe = safeHref(url);
        const children = parseInline(text, depth + 1);
        if (safe) out.push({ type: "link", href: safe.href, external: safe.external, children });
        else for (const ch of children) ch.type === "text" ? pushText(out, ch.value) : out.push(ch);
        i = end;
        continue;
      }
    }
    if (c === "!" && s[i + 1] === "[") {
      // Inline images aren't allowed (only on their own line): keep the alt text.
      const link = readLink(s, i + 1);
      if (link) {
        pushText(out, link[1]);
        i = link[0];
        continue;
      }
    }
    pushText(out, c);
    i++;
  }
  return out;
}

/** Plain text of inline nodes (for anchors, word counts and checks). */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => (n.type === "text" || n.type === "code" ? n.value : n.type === "br" ? " " : "children" in n ? inlineText(n.children) : ""))
    .join("");
}

// ---- blocks ------------------------------------------------------------------------------------

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$/;
const UL = /^[-*+]\s+(.*)$/;
const OL = /^(\d{1,9})[.)]\s+(.*)$/;
const IMAGE = /^!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+"[^"]*")?\s*\)$/;
const TABLE_SEP = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/;

function splitRow(line: string) {
  let t = line.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "\\" && t[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (t[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

function startsBlock(line: string) {
  const t = line.trim();
  return HEADING.test(t) || HR.test(t) || UL.test(t) || OL.test(t) || t.startsWith(">") || IMAGE.test(t);
}

/** Parse a post body. Heading ids are made unique within the post. */
export function parseMarkdown(src: string, depth = 0): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n");
  const blocks: Block[] = [];
  const used = new Map<string, number>();
  const uniqueId = (text: string) => {
    const base = anchorId(text);
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return n ? `${base}-${n + 1}` : base;
  };

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) {
      i++;
      continue;
    }

    const h = HEADING.exec(line);
    if (h) {
      const level = Math.min(4, Math.max(2, h[1].length)) as 2 | 3 | 4;
      const children = parseInline(h[2]);
      blocks.push({ type: "heading", level, id: uniqueId(inlineText(children)), children });
      i++;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    const img = IMAGE.exec(line);
    if (img) {
      const src = img[2];
      if (BLOG_IMAGE_SRC.test(src)) blocks.push({ type: "image", src, alt: img[1].trim() });
      i++;
      continue;
    }

    if (line.startsWith(">")) {
      const inner: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        inner.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      // One level deep: a quote inside a quote is plain text.
      blocks.push({ type: "quote", children: depth ? [{ type: "paragraph", children: parseInline(inner.join("\n")) }] : parseMarkdown(inner.join("\n"), depth + 1) });
      continue;
    }

    const ul = UL.exec(line);
    const ol = OL.exec(line);
    if (ul || ol) {
      const ordered = !ul;
      const items: string[] = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        const m = ordered ? OL.exec(t) : UL.exec(t);
        if (m) {
          items.push(ordered ? m[2] : m[1]);
          i++;
        } else if (t && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1] += `\n${t}`; // indented continuation (a nested list reads as text)
          i++;
        } else break;
      }
      blocks.push({ type: "list", ordered, start: ordered ? Number(ol![1]) : 1, items: items.map((x) => parseInline(x)) });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1].trim())) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        const cells = splitRow(lines[i]);
        rows.push(head.map((_, n) => parseInline(cells[n] ?? "")));
        i++;
      }
      blocks.push({ type: "table", head: head.map((c) => parseInline(c)), align: head.map((_, n) => align[n] ?? null), rows });
      continue;
    }

    // Paragraph: until a blank line or the start of another block.
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && (!para.length || !startsBlock(lines[i]))) {
      // Keep two trailing spaces (a hard break); drop other edge whitespace.
      const t = lines[i].replace(/^\s+/, "");
      para.push(/\S {2,}$/.test(t) ? `${t.trimEnd()}  ` : t.trimEnd());
      i++;
    }
    blocks.push({ type: "paragraph", children: parseInline(para.join("\n")) });
  }
  return blocks;
}

// ---- reading the tree --------------------------------------------------------------------------

function* walkInline(nodes: Inline[]): Generator<Inline> {
  for (const n of nodes) {
    yield n;
    if ("children" in n) yield* walkInline(n.children);
  }
}

function* inlinesOf(blocks: Block[]): Generator<Inline[]> {
  for (const b of blocks) {
    if (b.type === "heading" || b.type === "paragraph") yield b.children;
    else if (b.type === "list") yield* b.items;
    else if (b.type === "quote") yield* inlinesOf(b.children);
    else if (b.type === "table") {
      yield* b.head;
      for (const r of b.rows) yield* r;
    }
  }
}

/** All the readable text, in order (headings included). */
export function plainText(blocks: Block[]): string {
  return [...inlinesOf(blocks)].map(inlineText).join("\n");
}

export const wordCount = (text: string) => (text.match(/[A-Za-z0-9À-ɏ']+/g) ?? []).length;

/** About 225 words a minute, at least 1. */
export const readingMinutes = (blocks: Block[]) => Math.max(1, Math.round(wordCount(plainText(blocks)) / 225));

export function links(blocks: Block[]): { href: string; external: boolean }[] {
  const out: { href: string; external: boolean }[] = [];
  for (const nodes of inlinesOf(blocks)) for (const n of walkInline(nodes)) if (n.type === "link") out.push({ href: n.href, external: n.external });
  return out;
}

export function images(blocks: Block[]): { src: string; alt: string }[] {
  return blocks.flatMap((b) => (b.type === "image" ? [b] : b.type === "quote" ? images(b.children) : []));
}

export function headings(blocks: Block[], level?: 2 | 3 | 4) {
  return blocks.flatMap((b) => (b.type === "heading" && (!level || b.level === level) ? [{ id: b.id, level: b.level, text: inlineText(b.children) }] : []));
}

/** Image lines in the source that point somewhere other than a blog upload (they won't show). */
export function droppedImages(src: string): string[] {
  return src
    .split("\n")
    .map((l) => IMAGE.exec(l.trim()))
    .flatMap((m) => (m && !BLOG_IMAGE_SRC.test(m[2]) ? [m[2]] : []));
}
