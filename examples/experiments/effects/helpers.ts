// The pure math the effects demonstrations share.
//
// Everything here is framework-free and side-effect-free so the gallery's mount test and a
// unit test can both reach it: the cascade menu's safe-zone test, the drag ripple's
// distance decay, and the media effects' sampling all reduce to these functions.

/**
 * The cascade menu's safe zone: is the point inside the triangle that runs from the
 * parent row's right edge to the submenu's left edge? While the pointer stays inside it
 * the submenu must not close — that is what lets a diagonal travel reach the panel
 * without the row-to-panel gap ever counting as "left".
 *
 * The triangle is (ax,ay) on the parent edge, (bx,by) the submenu's near top corner and
 * (cx,cy) its near bottom corner — or the reverse winding; the sign test does not care.
 */
export function pointInTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * How far a bystander row travels for a drag `index` steps away: A * 0.7^n, so the
 * ripple dies geometrically — the row next door moves most, the far end barely stirs.
 */
export function rippleOffset(index: number, amplitude: number): number {
  return amplitude * Math.pow(0.7, Math.max(0, index));
}

/** The stagger between neighbours: 24ms per step, so the wave reads as travelling. */
export function rippleDelay(index: number): number {
  return 24 * Math.max(0, index);
}

/** The 4x4 Bayer matrix the ordered-dither mode thresholds against. */
export const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

/** The ASCII ramp, dark to light; index = floor(luminance * (len - 1)). */
export const ASCII_RAMP = " .·:;=+*x#%@";

/** Rec.601 luma of one 0-255 RGB triple, normalized to 0..1. */
export function luminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * The liquid-glass ink decision: average the luminance of a `cols` x `rows` sample
 * grid, dropping the `drop` darkest and `drop` brightest samples so a single spec of
 * glare or shadow cannot flip the panel. Returns true when the backdrop reads light
 * (dark ink), false when it reads dark (light ink).
 */
export function glassInkIsDark(samples: readonly number[], _cols: number, _rows: number, drop = 2): boolean {
  const sorted = [...samples].sort((a, b) => a - b);
  const kept = sorted.slice(drop, sorted.length - drop);
  const avg = kept.reduce((sum, v) => sum + v, 0) / Math.max(1, kept.length);
  return avg > 0.5;
}
