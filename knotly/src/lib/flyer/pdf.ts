// src/lib/flyer/pdf.ts — builds the referral flyer PDF (vendor-referral-flyer-spec.md §2, §4): one
// US Letter sheet, landscape, with two identical half-letter flyers (5.5 × 8.5 in) and a dashed
// cut line between them. A tiny PDF writer with the standard fonts (Times, Helvetica), vector QR
// and a clickable link — no dependencies, no font files.
import { FONT_WIDTHS, type FontName } from "./fonts";
import { qrMatrix } from "./qr";
import { flyerPalette, parseHex, FLYER_INK, FLYER_INK_MUTED, FLYER_IVORY, FLYER_QR_DARK } from "./colors";
import { FLYER_BENEFITS, FLYER_CTA, FLYER_EYEBROW, FLYER_HEADLINE, FLYER_ICONS, FLYER_SUBHEAD, flyerDisplayUrl } from "./copy";

export type FlyerInput = {
  /** The full referral link the QR code opens, e.g. https://www.knotly.net/join?ref=BIGDAY */
  url: string;
  code: string;
  /** The vendor's color, #RRGGBB. */
  color: string;
  referredLine: string;
  rewardLine: string;
  launchLine: string;
};

const SHEET_W = 792;
const SHEET_H = 612;
const W = 396; // one flyer: 5.5 in
const H = 612; // 8.5 in

// ---------------------------------------------------------------- text

const WIN_ANSI_EXTRA: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89,
  "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95,
  "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

/** Text as WinAnsi codes (what the standard fonts can print). Accents a font lacks are dropped, the rest becomes "?". */
export function winAnsi(text: string): number[] {
  const out: number[] = [];
  for (const ch of text.normalize("NFC")) {
    const cp = ch.codePointAt(0)!;
    if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff)) out.push(cp);
    else if (WIN_ANSI_EXTRA[ch] !== undefined) out.push(WIN_ANSI_EXTRA[ch]);
    else if (cp === 0x09 || cp === 0x0a) out.push(0x20);
    else {
      const base = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      const b = base.codePointAt(0) ?? 0;
      out.push(base.length === 1 && b >= 0x20 && b <= 0x7e ? b : 0x3f);
    }
  }
  return out;
}

export function textWidth(text: string, font: FontName, size: number, charSpacing = 0) {
  const codes = winAnsi(text);
  return codes.reduce((w, c) => w + (FONT_WIDTHS[font][c] * size) / 1000, 0) + charSpacing * codes.length;
}

type Run = { text: string; font: FontName };

/** Greedy word wrap of styled runs into lines no wider than maxWidth. */
export function wrapRuns(runs: Run[], size: number, maxWidth: number): Run[][] {
  const words: Run[] = [];
  for (const r of runs) for (const w of r.text.split(/\s+/).filter(Boolean)) words.push({ text: w, font: r.font });
  const lines: Run[][] = [];
  let line: Run[] = [];
  let width = 0;
  for (const w of words) {
    const space = line.length ? textWidth(" ", line[line.length - 1].font, size) : 0;
    const ww = textWidth(w.text, w.font, size);
    if (line.length && width + space + ww > maxWidth) {
      lines.push(line);
      line = [];
      width = 0;
    }
    if (line.length) {
      const last = line[line.length - 1];
      if (last.font === w.font) last.text += " " + w.text;
      else line.push({ text: " " + w.text, font: w.font });
      width += space + ww;
    } else {
      line.push({ ...w });
      width = ww;
    }
  }
  if (line.length) lines.push(line);
  return lines;
}

/** Like wrapRuns, but as narrow as the same number of lines allows, so lines come out even (no lone last word). */
export function balanced(runs: Run[], size: number, maxWidth: number): Run[][] {
  const lines = wrapRuns(runs, size, maxWidth);
  if (lines.length < 2) return lines;
  let lo = maxWidth / 2;
  let hi = maxWidth;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (wrapRuns(runs, size, mid).length > lines.length) lo = mid;
    else hi = mid;
  }
  return wrapRuns(runs, size, hi);
}

/** Cut text to fit maxWidth, ending with an ellipsis. */
export function ellipsize(text: string, font: FontName, size: number, maxWidth: number) {
  if (textWidth(text, font, size) <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && textWidth(t.trimEnd() + "…", font, size) > maxWidth) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/** At most `max` lines; the last one cut with an ellipsis if more text didn't fit. */
function clampLines(lines: Run[][], max: number, size: number, maxWidth: number): Run[][] {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  const last = kept[max - 1];
  const font = last[last.length - 1].font;
  const rest = lines.slice(max - 1).flat().map((r) => r.text).join(" ");
  kept[max - 1] = [{ text: ellipsize(rest + " …", font, size, maxWidth), font }];
  return kept;
}

// ---------------------------------------------------------------- drawing

const FONT_KEYS: Record<FontName, string> = { "Times-Roman": "F1", "Times-Bold": "F2", Helvetica: "F3", "Helvetica-Bold": "F4" };

const n = (v: number) => (Math.round(v * 100) / 100).toString();

function rgb(hex: string) {
  const c = parseHex(hex) ?? [0, 0, 0];
  return c.map((v) => n(v / 255)).join(" ");
}

function pdfString(text: string) {
  return (
    "(" +
    winAnsi(text)
      .map((c) => {
        if (c === 0x28 || c === 0x29 || c === 0x5c) return "\\" + String.fromCharCode(c);
        if (c < 0x20 || c > 0x7e) return "\\" + c.toString(8).padStart(3, "0");
        return String.fromCharCode(c);
      })
      .join("") +
    ")"
  );
}

/** Draws in top-left coordinates on the sheet; converts to PDF's bottom-left. */
class Canvas {
  ops: string[] = [];
  private ox: number;
  constructor(ox = 0) {
    this.ox = ox;
  }
  private X = (x: number) => n(this.ox + x);
  private Y = (y: number) => n(SHEET_H - y);

  fill(hex: string) {
    this.ops.push(`${rgb(hex)} rg`);
    return this;
  }
  stroke(hex: string, width: number) {
    this.ops.push(`${rgb(hex)} RG ${n(width)} w`);
    return this;
  }
  rect(x: number, y: number, w: number, h: number) {
    this.ops.push(`${this.X(x)} ${this.Y(y + h)} ${n(w)} ${n(h)} re f`);
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    const k = 0.5523 * r;
    const [X, Y] = [this.X, this.Y];
    this.ops.push(
      [
        `${X(x + r)} ${Y(y)} m`,
        `${X(x + w - r)} ${Y(y)} l`,
        `${X(x + w - r + k)} ${Y(y)} ${X(x + w)} ${Y(y + r - k)} ${X(x + w)} ${Y(y + r)} c`,
        `${X(x + w)} ${Y(y + h - r)} l`,
        `${X(x + w)} ${Y(y + h - r + k)} ${X(x + w - r + k)} ${Y(y + h)} ${X(x + w - r)} ${Y(y + h)} c`,
        `${X(x + r)} ${Y(y + h)} l`,
        `${X(x + r - k)} ${Y(y + h)} ${X(x)} ${Y(y + h - r + k)} ${X(x)} ${Y(y + h - r)} c`,
        `${X(x)} ${Y(y + r)} l`,
        `${X(x)} ${Y(y + r - k)} ${X(x + r - k)} ${Y(y)} ${X(x + r)} ${Y(y)} c`,
        "f",
      ].join("\n")
    );
  }
  text(x: number, baseline: number, runs: Run[], size: number, charSpacing = 0) {
    let cx = x;
    for (const r of runs) {
      this.ops.push(`BT /${FONT_KEYS[r.font]} ${n(size)} Tf ${n(charSpacing)} Tc ${this.X(cx)} ${this.Y(baseline)} Td ${pdfString(r.text)} Tj ET`);
      cx += textWidth(r.text, r.font, size, charSpacing);
    }
  }
  /** A stroked icon drawn from 24×24 path commands (M, L, C, Z, absolute), at (x, y) and `size` wide. */
  icon(x: number, y: number, size: number, paths: string[]) {
    const s = size / 24;
    this.ops.push(`q 1 J 1 j`);
    for (const p of paths) {
      const parts = p.trim().split(/\s+/);
      const out: string[] = [];
      for (let i = 0; i < parts.length; ) {
        const op = parts[i++];
        const take = (k: number) => {
          const pts: string[] = [];
          for (let j = 0; j < k; j++) {
            const px = Number(parts[i++]);
            const py = Number(parts[i++]);
            pts.push(`${this.X(x + px * s)} ${this.Y(y + py * s)}`);
          }
          return pts.join(" ");
        };
        if (op === "M") out.push(`${take(1)} m`);
        else if (op === "L") out.push(`${take(1)} l`);
        else if (op === "C") out.push(`${take(3)} c`);
        else if (op === "Z") out.push("h");
      }
      this.ops.push(out.join(" ") + " S");
    }
    this.ops.push("Q");
  }
  dashedLine(x1: number, y1: number, x2: number, y2: number) {
    this.ops.push(`q [3 3] 0 d ${this.X(x1)} ${this.Y(y1)} m ${this.X(x2)} ${this.Y(y2)} l S Q`);
  }
}

/** Draws one flyer; returns the link box's rectangle (top-left coordinates, within the flyer). */
function drawFlyer(c: Canvas, f: FlyerInput) {
  const pal = flyerPalette(f.color);
  const P = 24;
  const inner = W - 2 * P;

  c.fill(FLYER_IVORY).rect(0, 0, W, H);

  // Top bar: wordmark + launch pill.
  c.fill(pal.accent).text(P, 40, [{ text: "knotly", font: "Times-Bold" }], 20);
  let pillSize = 9;
  const pillMax = inner - 70;
  while (pillSize > 7 && textWidth(f.launchLine, "Helvetica-Bold", pillSize) + 18 > pillMax) pillSize -= 0.5;
  const pillText = ellipsize(f.launchLine, "Helvetica-Bold", pillSize, pillMax - 18);
  const pillW = textWidth(pillText, "Helvetica-Bold", pillSize) + 18;
  c.fill("#F5ECDD").roundRect(P + inner - pillW, 25.5, pillW, 19, 9.5);
  c.fill("#7A5A22").text(P + inner - pillW + 9, 25.5 + 9.5 + pillSize * 0.35, [{ text: pillText, font: "Helvetica-Bold" }], pillSize);

  // Eyebrow, headline, subhead.
  let y = 59.5;
  c.fill(pal.accent).text(P, y + 9, [{ text: FLYER_EYEBROW.toUpperCase(), font: "Helvetica-Bold" }], 9, 1.08);
  y += 21;
  const h1 = balanced([{ text: FLYER_HEADLINE, font: "Times-Roman" }], 33, inner);
  c.fill(FLYER_INK);
  h1.forEach((line, i) => c.text(P, y + 27 + i * 36, line, 33));
  y += h1.length * 36 + 7.5;
  const sub = wrapRuns([{ text: FLYER_SUBHEAD, font: "Helvetica" }], 10.5, inner);
  c.fill(FLYER_INK_MUTED);
  sub.forEach((line, i) => c.text(P, y + 11 + i * 15, line, 10.5));
  y += sub.length * 15 + 13.5;

  // Benefits.
  for (const b of FLYER_BENEFITS) {
    c.stroke(pal.accent, 1.75 * (16.5 / 24)).icon(P, y, 16.5, FLYER_ICONS[b.icon]);
    const lines = wrapRuns([{ text: b.title, font: "Helvetica-Bold" }, { text: b.text, font: "Helvetica" }], 9.75, inner - 25.5);
    lines.forEach((line, i) =>
      line.forEach((run, j) => {
        const x = P + 25.5 + line.slice(0, j).reduce((s, r) => s + textWidth(r.text, r.font, 9.75), 0);
        c.fill(run.font === "Helvetica-Bold" ? FLYER_INK : FLYER_INK_MUTED).text(x, y + 10.5 + i * 13.5, [run], 9.75);
      })
    );
    y += Math.max(16.5, lines.length * 13.5) + 9;
  }

  // Bottom panel: CTA, reward, link, referred-by; QR card on the right.
  const px = 18;
  const pw = W - 36;
  const pad = 16.5;
  const cardW = 124.5;
  const qr = 112.5;
  const cardH = 6 + qr + 3 + 11 + 5;
  const lw = pw - 2 * pad - cardW - 13.5;

  const cta = clampLines(wrapRuns([{ text: FLYER_CTA, font: "Times-Roman" }], 18, lw), 2, 18, lw);
  const reward = clampLines(wrapRuns([{ text: f.rewardLine, font: "Helvetica" }], 9.75, lw), 4, 9.75, lw);
  const shown = flyerDisplayUrl(f.url);
  let linkSize = 10.5;
  while (linkSize > 7 && textWidth(shown, "Helvetica-Bold", linkSize) > lw - 15) linkSize -= 0.25;
  const linkText = ellipsize(shown, "Helvetica-Bold", linkSize, lw - 15);
  const boxH = linkSize * 1.2 + 12;
  const referred = clampLines(wrapRuns([{ text: f.referredLine, font: "Helvetica" }], 9, lw), 2, 9, lw);
  const leftH = cta.length * 21 + 6 + reward.length * 13.5 + 6 + boxH + 6 + referred.length * 12;
  const innerH = Math.max(leftH, cardH);
  const panelH = innerH + 2 * pad;
  const panelTop = H - 18 - panelH;

  c.fill(pal.panel).roundRect(px, panelTop, pw, panelH, 16.5);
  let ly = panelTop + pad + (innerH - leftH) / 2;
  const lx = px + pad;
  c.fill(pal.panelText);
  cta.forEach((line, i) => c.text(lx, ly + 15 + i * 21, line, 18));
  ly += cta.length * 21 + 6;
  reward.forEach((line, i) => c.text(lx, ly + 10 + i * 13.5, line, 9.75));
  ly += reward.length * 13.5 + 6;
  const linkRect = { x: lx, y: ly, w: lw, h: boxH };
  c.fill(pal.linkBox).roundRect(lx, ly, lw, boxH, 7.5);
  c.fill(pal.panelText).text(lx + 7.5, ly + 6 + linkSize * 0.95, [{ text: linkText, font: "Helvetica-Bold" }], linkSize);
  ly += boxH + 6;
  referred.forEach((line, i) => c.text(lx, ly + 9 + i * 12, line, 9));

  // QR card: always dark on white, whatever the vendor's color, so it scans.
  const cx = px + pw - pad - cardW;
  const cy = panelTop + pad + (innerH - cardH) / 2;
  c.fill("#FFFFFF").roundRect(cx, cy, cardW, cardH, 12);
  const m = qrMatrix(f.url);
  const mod = qr / (m.length + 8);
  const qx = cx + 6 + 4 * mod;
  const qy = cy + 6 + 4 * mod;
  c.fill(FLYER_QR_DARK);
  m.forEach((row, r) => {
    for (let col = 0; col < row.length; ) {
      if (!row[col]) {
        col++;
        continue;
      }
      let end = col;
      while (end < row.length && row[end]) end++;
      // A hair of overlap so no white seams show between modules.
      c.rect(qx + col * mod, qy + r * mod, (end - col) * mod + 0.05, mod + 0.05);
      col = end;
    }
  });
  const label = `CODE ${f.code}`;
  c.fill(FLYER_INK).text(cx + (cardW - textWidth(label, "Helvetica-Bold", 9, 0.54)) / 2, cy + 6 + qr + 3 + 8.5, [{ text: label, font: "Helvetica-Bold" }], 9, 0.54);

  return linkRect;
}

// ---------------------------------------------------------------- file

/** The whole PDF: Letter landscape, two flyers, a dashed cut line, the link boxes clickable. */
export function buildFlyerPdf(f: FlyerInput): Uint8Array {
  const ops: string[] = [];
  const links: { x: number; y: number; w: number; h: number }[] = [];
  for (const ox of [0, W]) {
    const c = new Canvas(ox);
    const r = drawFlyer(c, f);
    ops.push(...c.ops);
    links.push({ ...r, x: r.x + ox });
  }
  const cut = new Canvas(0);
  cut.stroke("#9C8E93", 0.75).dashedLine(W, 0, W, SHEET_H);
  ops.push(...cut.ops);

  const content = ops.join("\n");
  const uri = pdfString(f.url);
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${SHEET_W} ${SHEET_H}] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 8 0 R >> >> /Contents 4 0 R /Annots [9 0 R 10 0 R] >>`,
    `<< /Length ${winAnsi(content).length} >>\nstream\n${content}\nendstream`,
    ...(["Times-Roman", "Times-Bold", "Helvetica", "Helvetica-Bold"] as const).map(
      (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`
    ),
    ...links.map(
      (l) =>
        `<< /Type /Annot /Subtype /Link /Rect [${n(l.x)} ${n(SHEET_H - l.y - l.h)} ${n(l.x + l.w)} ${n(SHEET_H - l.y)}] /Border [0 0 0] /A << /S /URI /URI ${uri} >> >>`
    ),
    `<< /Title ${pdfString("Knotly referral flyer")} /Producer (Knotly) >>`,
  ];

  // The content is ASCII (pdfString escapes everything else), so string length = byte length.
  let out = "%PDF-1.4\n%âãÏÓ\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${o.toString().padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Latin-1 bytes (the header comment's 4 high bytes mark the file as binary).
  return Uint8Array.from(out, (ch) => ch.charCodeAt(0) & 0xff);
}
