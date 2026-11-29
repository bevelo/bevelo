// Choosing which file to load for a responsive image: given the widths a host
// produced and the box the image occupies, pick one.
//
// The browser's own rule is the spec's, and it is the rule here: the resource
// must supply at least the device pixels the box will occupy, so the target is
// `displayWidth * dpr`, the choice is the smallest candidate that meets it, and
// when nothing is large enough the largest candidate wins because an upscaled
// image is better than none. A "1x/2x" descriptor asks the browser to make this
// choice itself; this module answers the width question a host that builds its
// own URLs has to answer.
//
// A candidate below the target is not a failure, it is a 2x screen asking for a
// 1x file. Choosing it would make the picture soft, so the rule never does, and
// that is the one thing a hand-written `widths[widths.length - 1]` gets wrong.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** The widths a host can produce, and the box it will draw them in. */
export interface SrcsetWidthsInput {
  /** The candidate widths, in device pixels. Order does not matter; duplicates
   * are counted once. */
  readonly widths: readonly number[];
  /** The CSS pixels the image occupies. */
  readonly displayWidth: number;
  /** The device pixel ratio to satisfy; an unusable one is 1. */
  readonly dpr: number;
  /**
   * The largest width worth asking for. A 3x screen in a 40-pixel avatar does
   * not need a 4K file, and a host that knows its ceiling can say so here.
   */
  readonly maxWidth?: number;
}

function usableWidth(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * The width to load, or undefined when there is nothing to choose from.
 *
 * A display width of 0 — an image in a collapsed panel, or one measured before
 * layout — has no answer rather than the smallest file: loading anything would
 * be a guess about a box that does not exist yet, and the host binds again when
 * it does.
 */
export function selectSrcsetWidth(input: SrcsetWidthsInput): number | undefined {
  const displayWidth = usableWidth(input.displayWidth) ? input.displayWidth : 0;
  if (displayWidth === 0) {
    return undefined;
  }
  const seen = new Set<number>();
  const candidates: number[] = [];
  for (const width of input.widths) {
    if (!usableWidth(width) || seen.has(width)) {
      continue;
    }
    seen.add(width);
    candidates.push(width);
  }
  if (candidates.length === 0) {
    return undefined;
  }
  const dpr = usableWidth(input.dpr) ? input.dpr : 1;
  let target = displayWidth * dpr;
  if (input.maxWidth !== undefined && usableWidth(input.maxWidth)) {
    target = Math.min(target, input.maxWidth);
  }
  let best: number | undefined;
  // Every candidate is positive, so 0 is below all of them.
  let largest = 0;
  for (const width of candidates) {
    if (width > largest) {
      largest = width;
    }
    if (width >= target && (best === undefined || width < best)) {
      best = width;
    }
  }
  return best ?? largest;
}
