import { describe, expect, it } from "vitest";
import { qrMatrix } from "@/lib/flyer/qr";
import { FLYER_DEFAULT_COLOR, FLYER_INK, FLYER_IVORY, FLYER_PRESETS, contrast, flyerPalette, parseHex } from "@/lib/flyer/colors";
import { flyerDisplayUrl, flyerReferredLine, flyerRewardLine, flyerFileName } from "@/lib/flyer/copy";
import { buildFlyerPdf, ellipsize, textWidth, winAnsi, wrapRuns } from "@/lib/flyer/pdf";

// Decoded with OpenCV's QR reader when this was written (and the PDF rendered with pdftoppm and
// decoded on both flyers). Any change to the encoder must still produce exactly this.
const BIGDAY_QR = [
  "11111110100010011111001111111",
  "10000010100010100010101000001",
  "10111010011011100011101011101",
  "10111010101000110100101011101",
  "10111010000011001001001011101",
  "10000010010101000101101000001",
  "11111110101010101010101111111",
  "00000000111010011100000000000",
  "10110111001111001111001001011",
  "01011101101011011111111110001",
  "11001010000011001010101110110",
  "10011100011110001010110110001",
  "00001110111000100101000001100",
  "01000100010110101001001100111",
  "00110111101111001001010110111",
  "11101000110000100001111110010",
  "00000011101000100011110011010",
  "01110101100000100100000101110",
  "10000011010001111100101100100",
  "00100001001011101100111000100",
  "01111111011011110100111111100",
  "00000000100110000101100011111",
  "11111110100010100011101011010",
  "10000010110011110010100011000",
  "10111010010110010100111110100",
  "10111010101000011110110011001",
  "10111010100110000100110100101",
  "10000010001000011010100101010",
  "11111110111110000011100001010",
];

const rows = (m: boolean[][]) => m.map((r) => r.map((v) => (v ? "1" : "0")).join(""));

describe("qrMatrix", () => {
  it("encodes the BIGDAY link exactly as the verified fixture", () => {
    expect(rows(qrMatrix("https://www.knotly.net/join?ref=BIGDAY"))).toEqual(BIGDAY_QR);
  });

  it("picks the smallest version that fits", () => {
    expect(qrMatrix("HI").length).toBe(21); // v1
    expect(qrMatrix("https://www.knotly.net/join?ref=ABCDEFGHJK").length).toBe(29); // v3, the longest production code
    expect(qrMatrix("https://knotly-preview.vercel.app/join?ref=ABCDEFGH").length).toBe(33); // v4, two blocks
    expect(qrMatrix("https://knotly-git-develop-inepali-projects.vercel.app/join?ref=BIGDAY").length).toBe(37); // v5
    expect(qrMatrix("https://knotly-git-feature-referral-flyer-inepali-projects-1234.vercel.app/join?ref=ABCDEFGHJK").length).toBe(41); // v6
  });

  it("draws the three finder patterns", () => {
    const m = rows(qrMatrix("https://www.knotly.net/join?ref=BIGDAY"));
    const n = m.length;
    for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      expect(m[r].slice(c, c + 7)).toBe("1111111");
      expect(m[r + 3].slice(c, c + 7)).toBe("1011101");
    }
  });

  it("refuses text longer than version 6 holds", () => {
    expect(() => qrMatrix("x".repeat(107))).toThrow();
  });
});

describe("flyerPalette", () => {
  const white = parseHex("#FFFFFF")!;
  const ink = parseHex(FLYER_INK)!;
  const ivory = parseHex(FLYER_IVORY)!;

  it("keeps every preset readable", () => {
    for (const p of FLYER_PRESETS) {
      const pal = flyerPalette(p.hex);
      expect(contrast(parseHex(pal.panelText)!, parseHex(pal.panel)!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(parseHex(pal.panelText)!, parseHex(pal.linkBox)!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(parseHex(pal.accent)!, ivory)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses white text on Knotly teal and ink on a pale color", () => {
    expect(flyerPalette(FLYER_DEFAULT_COLOR).panelText).toBe("#FFFFFF");
    expect(flyerPalette("#F5E6A8").panelText).toBe(FLYER_INK);
  });

  it("darkens a pale color for text on the ivory page", () => {
    const pal = flyerPalette("#F5E6A8");
    expect(pal.panel).toBe("#F5E6A8");
    expect(pal.accent).not.toBe("#F5E6A8");
    expect(contrast(parseHex(pal.accent)!, ivory)).toBeGreaterThanOrEqual(4.5);
  });

  it("falls back to Knotly teal for a bad value", () => {
    expect(flyerPalette("red").panel).toBe(FLYER_DEFAULT_COLOR.toUpperCase());
    expect(contrast(white, ink)).toBeGreaterThan(14);
  });
});

describe("flyer copy", () => {
  it("prints the link without https or www", () => {
    expect(flyerDisplayUrl("https://www.knotly.net/join?ref=BIGDAY")).toBe("knotly.net/join?ref=BIGDAY");
    expect(flyerDisplayUrl("http://localhost:3000/join?ref=BIGDAY")).toBe("localhost:3000/join?ref=BIGDAY");
  });
  it("names the vendor by first name and business", () => {
    expect(flyerReferredLine("Sanjay Ghimire", "Big Day Story Photography")).toBe("Referred by Sanjay · Big Day Story Photography");
    expect(flyerReferredLine("  ", "Big Day Story")).toBe("Referred by Big Day Story");
    expect(flyerReferredLine(null, "Big Day Story")).toBe("Referred by Big Day Story");
  });
  it("takes the reward from pricing and never guesses a number", () => {
    expect(flyerRewardLine(2000, "BIGDAY")).toBe("Free to join. Get $20 in credit with code BIGDAY once you're verified.");
    expect(flyerRewardLine(1250, "BIGDAY")).toContain("$12.50");
    expect(flyerRewardLine(null, "BIGDAY")).not.toMatch(/\$\d/);
  });
  it("names the file after the code", () => expect(flyerFileName("BIGDAY")).toBe("knotly-referral-flyer-BIGDAY.pdf"));
});

describe("text helpers", () => {
  it("maps text to WinAnsi, dropping accents only when needed", () => {
    expect(winAnsi("Élan · Café — ok")).not.toContain(0x3f);
    expect(winAnsi("Łódź")).toEqual([0x3f, 0xf3, 0x64, 0x7a]); // Ł has no WinAnsi form; ź loses its accent
    expect(winAnsi("🎉")).toEqual([0x3f]);
  });
  it("wraps and ellipsizes within the width", () => {
    const lines = wrapRuns([{ text: "one two three four five six seven", font: "Helvetica" }], 12, 80);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l.map((r) => r.text).join(""), "Helvetica", 12)).toBeLessThanOrEqual(80);
    const cut = ellipsize("A very long business name that will not fit", "Helvetica", 12, 100);
    expect(cut.endsWith("…")).toBe(true);
    expect(textWidth(cut, "Helvetica", 12)).toBeLessThanOrEqual(100);
  });
});

describe("buildFlyerPdf", () => {
  const input = {
    url: "https://www.knotly.net/join?ref=BIGDAY",
    code: "BIGDAY",
    color: "#007595",
    referredLine: "Referred by Sanjay · Big Day Story Photography",
    rewardLine: flyerRewardLine(2000, "BIGDAY"),
    launchLine: "Now launching in Charlotte & the Carolinas",
  };
  const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join("");

  it("is one landscape Letter page with two flyers and two links", () => {
    const pdf = text(buildFlyerPdf(input));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdf).toContain("/MediaBox [0 0 792 612]");
    expect(pdf.match(/\/Type \/Page /g)).toHaveLength(1);
    expect(pdf.match(/\/URI \(https:\/\/www\.knotly\.net\/join\?ref=BIGDAY\)/g)).toHaveLength(2);
    expect(pdf.match(/\(CODE BIGDAY\) Tj/g)).toHaveLength(2);
    expect(pdf).toContain("(knotly.net/join?ref=BIGDAY) Tj");
    expect(pdf).toContain("[3 3] 0 d"); // the cut line
  });

  it("has a valid cross-reference table", () => {
    const pdf = text(buildFlyerPdf(input));
    const xref = Number(pdf.match(/startxref\n(\d+)/)![1]);
    expect(pdf.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(pdf.slice(o).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
  });

  it("copes with long names, odd characters and a long preview URL", () => {
    const pdf = text(
      buildFlyerPdf({
        ...input,
        url: "https://knotly-git-develop-inepali-projects.vercel.app/join?ref=ABCDEFGHJK",
        code: "ABCDEFGHJK",
        color: "#F5E6A8",
        referredLine: "Referred by Zoë · Élan Événements & Florals (de Luxe) — Charlotte Wedding Studio 🎉",
      })
    );
    expect(pdf).toContain("(CODE ABCDEFGHJK) Tj");
    expect(pdf).toContain("\\(de"); // parentheses escaped
  });
});
