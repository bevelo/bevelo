// DOM facts for the rating primitive. The core owns the value policy; this
// binding owns the only two questions that require a live event target: which
// star the input came from, and where across that star a press landed.
//
// @stable — follows semver.

interface ClosestCapable {
  closest?: (selector: string) => Element | null;
}

function targetOf(input: unknown): ClosestCapable | null {
  const target = (input as { target?: unknown } | null)?.target as ClosestCapable | null | undefined;
  return target !== null && target !== undefined && typeof target.closest === "function"
    ? target
    : null;
}

function starOfInput(input: unknown): Element | null {
  const target = targetOf(input);
  if (target === null) {
    return null;
  }
  try {
    return target.closest?.("[data-index]") ?? null;
  } catch {
    return null;
  }
}

function indexOfStar(star: Element | null): number | undefined {
  const index = Number(star?.getAttribute("data-index"));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

/** The star index an opaque input happened on, or undefined when it did not. */
export function ratingStarIndexForInput(input: unknown): number | undefined {
  return indexOfStar(starOfInput(input));
}

/**
 * Horizontal press position inside a star, as a 0..1 fraction.
 *
 * Undefined means there is no trustworthy measurement (no star, no layout, or
 * a different star than the part asked about), so core uses its whole-star
 * fallback instead of inventing a half.
 */
export function ratingStarFractionForPress(input: unknown, index: number): number | undefined {
  const star = starOfInput(input);
  if (star === null || indexOfStar(star) !== index) {
    return undefined;
  }
  const rect = star.getBoundingClientRect();
  if (rect.width <= 0) {
    return undefined;
  }
  const clientX = (input as { clientX?: unknown } | null)?.clientX;
  const x = typeof clientX === "number" ? clientX : rect.left;
  return Math.min(1, Math.max(0, (x - rect.left) / rect.width));
}
