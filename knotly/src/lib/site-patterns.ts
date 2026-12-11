// src/lib/site-patterns.ts — built-in background patterns for wedding website templates.
// Code-owned SVG tiles; only a validated #rrggbb color and a clamped opacity are filled in, so
// nothing from an admin or couple ever becomes SVG markup.
import type { PATTERNS } from "./site-templates";

type PatternKey = (typeof PATTERNS)[number];

/** Each tile is drawn in a single color ("{c}") at full strength; opacity is applied on the <svg>. */
const TILES: Record<PatternKey, { size: number; name: string; svg: string }> = {
  paisley: {
    size: 72,
    name: "Paisley",
    svg: '<path d="M22 50c-9-2-14-11-10-20 4-10 17-13 24-6 6 6 4 15-3 17-5 1-8-3-6-7" fill="none" stroke="{c}" stroke-width="1.6"/><circle cx="25" cy="34" r="2.2" fill="{c}"/><path d="M58 22c-5-1-8-6-6-11 2-5 9-7 13-3 3 3 2 8-2 9" fill="none" stroke="{c}" stroke-width="1.2"/>',
  },
  mandala_dots: {
    size: 48,
    name: "Mandala dots",
    svg: '<circle cx="24" cy="24" r="3" fill="{c}"/><circle cx="24" cy="24" r="9" fill="none" stroke="{c}" stroke-width="1" stroke-dasharray="1.5 3"/><circle cx="0" cy="0" r="2" fill="{c}"/><circle cx="48" cy="0" r="2" fill="{c}"/><circle cx="0" cy="48" r="2" fill="{c}"/><circle cx="48" cy="48" r="2" fill="{c}"/>',
  },
  lattice: {
    size: 56,
    name: "Lattice",
    svg: '<path d="M0 14h14V0M42 0v14h14M0 42h14v14M56 42H42v14M14 14h28v28H14z" fill="none" stroke="{c}" stroke-width="1.6"/><path d="M28 14v8M28 34v8M14 28h8M34 28h8" stroke="{c}" stroke-width="1.6"/>',
  },
  cloud_scroll: {
    size: 64,
    name: "Cloud scroll",
    svg: '<path d="M8 40c0-7 6-12 12-10 2-6 10-8 15-3 5-3 12 0 12 7 5 0 8 4 6 8H8z" fill="none" stroke="{c}" stroke-width="1.4"/><path d="M24 36a3 3 0 1 1 4 3M40 36a3 3 0 1 0-4 3" fill="none" stroke="{c}" stroke-width="1.2"/>',
  },
  fine_grid: {
    size: 24,
    name: "Fine grid",
    svg: '<path d="M24 0H0v24" fill="none" stroke="{c}" stroke-width="0.8"/>',
  },
  botanical_line: {
    size: 80,
    name: "Botanical line",
    svg: '<path d="M10 70C30 55 40 35 70 10" fill="none" stroke="{c}" stroke-width="1.2"/><path d="M28 54c-6-2-9-8-7-13 6 1 9 7 7 13zM42 38c6-1 11 2 12 8-6 1-11-2-12-8zM52 26c-5-3-6-9-3-13 5 3 6 9 3 13z" fill="none" stroke="{c}" stroke-width="1.1"/>',
  },
  knot_line: {
    size: 60,
    name: "Knot line",
    svg: '<path d="M0 30h14c6 0 9-10 16-10s10 20 16 20 6-10 14-10" fill="none" stroke="{c}" stroke-width="1.4"/><path d="M14 30c6 0 9 10 16 10s10-20 16-20 6 10 14 10" fill="none" stroke="{c}" stroke-width="1.4"/>',
  },
};

export const PATTERN_NAMES: Record<PatternKey, string> = Object.fromEntries(
  Object.entries(TILES).map(([k, t]) => [k, t.name]),
) as Record<PatternKey, string>;

const HEX = /^#[0-9a-fA-F]{6}$/;

/** A CSS `background-image` value for a built-in pattern, or null for a bad key or color. */
export function patternImage(key: string, color: string, opacity: number): string | null {
  const tile = TILES[key as PatternKey];
  if (!tile || !HEX.test(color)) return null;
  const o = Math.min(0.15, Math.max(0.03, Number.isFinite(opacity) ? opacity : 0.06));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tile.size}" height="${tile.size}" viewBox="0 0 ${tile.size} ${tile.size}" opacity="${o}">` +
    tile.svg.replaceAll("{c}", color) +
    "</svg>";
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
