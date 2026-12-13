// src/lib/flyer/qr.ts — a small QR code encoder for the referral flyer (vendor-referral-flyer-spec.md).
// Byte mode, error correction level M, versions 1–6 (up to 106 bytes: any Knotly join link, preview
// URLs included). No dependencies, so it runs the same on the server (PDF) and in the browser (preview).

/** Per version (index 0 = version 1): EC codewords per block, number of blocks, data codewords per block. Level M. */
const BLOCKS: readonly [ec: number, blocks: number, data: number][] = [
  [10, 1, 16],
  [16, 1, 28],
  [26, 1, 44],
  [18, 2, 32],
  [24, 2, 43],
  [16, 4, 27],
];

// GF(256) with the QR polynomial 0x11D.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const gmul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function rsGenerator(n: number) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(g.length + 1).fill(0);
    g.forEach((c, j) => {
      next[j] ^= c;
      next[j + 1] ^= gmul(c, EXP[i]);
    });
    g = next;
  }
  return g;
}

function rsRemainder(data: number[], n: number) {
  const g = rsGenerator(n);
  const res = [...data, ...new Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const c = res[i];
    if (c) for (let j = 0; j < g.length; j++) res[i + j] ^= gmul(g[j], c);
  }
  return res.slice(data.length);
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** The 15 format bits for level M (00) and a mask, BCH-coded and XOR-masked. */
function formatBits(mask: number) {
  const d = mask; // level M = 00 in the top two bits
  let v = d << 10;
  for (let i = 14; i >= 10; i--) if (v & (1 << i)) v ^= 0b10100110111 << (i - 10);
  return ((d << 10) | v) ^ 0b101010000010010;
}

/**
 * Encode text as a QR code. Returns a square grid, true = dark module, without the quiet zone
 * (leave 4 modules of white around it when drawing). Throws when the text is too long for version 6.
 */
export function qrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = BLOCKS.findIndex(([, blocks, data]) => blocks * data * 8 >= 4 + 8 + bytes.length * 8) + 1;
  if (version === 0) throw new Error("Text is too long for this QR encoder (106 bytes max).");
  const [ecLen, blockCount, dataLen] = BLOCKS[version - 1];
  const size = version * 4 + 17;

  // Data bits: mode 0100, 8-bit length, bytes, terminator, byte padding, pad codewords.
  const cap = blockCount * dataLen * 8;
  let bits = "0100" + bytes.length.toString(2).padStart(8, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("");
  bits += "0".repeat(Math.min(4, cap - bits.length));
  bits += "0".repeat((8 - (bits.length % 8)) % 8);
  for (let i = 0; bits.length < cap; i++) bits += i % 2 === 0 ? "11101100" : "00010001";
  const data: number[] = [];
  for (let i = 0; i < cap; i += 8) data.push(parseInt(bits.slice(i, i + 8), 2));

  // Split into blocks, add error correction, interleave.
  const blocks = Array.from({ length: blockCount }, (_, b) => data.slice(b * dataLen, (b + 1) * dataLen));
  const ecBlocks = blocks.map((b) => rsRemainder(b, ecLen));
  const codewords: number[] = [];
  for (let i = 0; i < dataLen; i++) for (const b of blocks) codewords.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const b of ecBlocks) codewords.push(b[i]);
  const stream = codewords.map((c) => c.toString(2).padStart(8, "0")).join("") + (version > 1 ? "0000000" : "");

  // Function patterns.
  const grid: (0 | 1 | null)[][] = Array.from({ length: size }, () => new Array<0 | 1 | null>(size).fill(null));
  const finder = (r: number, c: number) => {
    for (let dr = -1; dr <= 7; dr++)
      for (let dc = -1; dc <= 7; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const ring = (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) || (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6));
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        grid[rr][cc] = ring || core ? 1 : 0;
      }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0 ? 1 : 0;
  if (version > 1) {
    const a = size - 7;
    for (let dr = -2; dr <= 2; dr++)
      for (let dc = -2; dc <= 2; dc++) grid[a + dr][a + dc] = Math.max(Math.abs(dr), Math.abs(dc)) !== 1 ? 1 : 0;
  }
  grid[size - 8][8] = 1; // dark module

  const reserved = grid.map((row) => row.map((v) => v !== null));
  const formatA: [number, number][] = [
    ...Array.from({ length: 6 }, (_, i) => [i, 8] as [number, number]),
    [7, 8],
    [8, 8],
    [8, 7],
    ...Array.from({ length: 6 }, (_, k) => [8, 5 - k] as [number, number]),
  ];
  const formatB: [number, number][] = [
    ...Array.from({ length: 8 }, (_, i) => [8, size - 1 - i] as [number, number]),
    ...Array.from({ length: 7 }, (_, k) => [size - 7 + k, 8] as [number, number]),
  ];
  for (const [r, c] of [...formatA, ...formatB]) reserved[r][c] = true;

  // Data, in two-column zigzags from the bottom right.
  let idx = 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let k = 0; k < size; k++) {
      const r = up ? size - 1 - k : k;
      for (const c of [col, col - 1]) {
        if (reserved[r][c]) continue;
        grid[r][c] = idx < stream.length && stream[idx] === "1" ? 1 : 0;
        idx++;
      }
    }
    up = !up;
  }

  const build = (mask: number) => {
    const g = grid.map((row, r) => row.map((v, c) => ((v ?? 0) ^ (!reserved[r][c] && MASKS[mask](r, c) ? 1 : 0)) as 0 | 1));
    const f = formatBits(mask);
    for (let i = 0; i < 15; i++) {
      const bit = ((f >> i) & 1) as 0 | 1;
      g[formatA[i][0]][formatA[i][1]] = bit;
      g[formatB[i][0]][formatB[i][1]] = bit;
    }
    g[size - 8][8] = 1;
    return g;
  };

  let best = build(0);
  let bestScore = penalty(best);
  for (let m = 1; m < 8; m++) {
    const g = build(m);
    const s = penalty(g);
    if (s < bestScore) {
      best = g;
      bestScore = s;
    }
  }
  return best.map((row) => row.map((v) => v === 1));
}

function penalty(g: (0 | 1)[][]) {
  const n = g.length;
  let p = 0;
  const lines = [g, g[0].map((_, c) => g.map((row) => row[c]))];
  for (const set of lines)
    for (const row of set) {
      let run = 1;
      for (let i = 1; i <= n; i++) {
        if (i < n && row[i] === row[i - 1]) run++;
        else {
          if (run >= 5) p += run - 2;
          run = 1;
        }
      }
      const s = row.join("");
      for (const pat of ["10111010000", "00001011101"]) {
        let at = s.indexOf(pat);
        while (at !== -1) {
          p += 40;
          at = s.indexOf(pat, at + 1);
        }
      }
    }
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n - 1; c++) if (g[r][c] === g[r + 1][c] && g[r][c] === g[r][c + 1] && g[r][c] === g[r + 1][c + 1]) p += 3;
  const dark = g.reduce((s, row) => s + row.reduce<number>((a, v) => a + v, 0), 0);
  p += Math.floor(Math.abs(Math.floor((dark * 100) / (n * n)) - 50) / 5) * 10;
  return p;
}
