/**
 * Which indices a window renders.
 *
 * The range maths answers "what is on screen". That is almost always the whole answer, and
 * when it is not, the difference is a *small set of indices outside the window*: a pinned
 * header row, a focused row that must stay mounted, the first item of each group. The
 * reference calls this `rangeExtractor`; the shape is the same so a host can port one, but
 * the default here is not a callback at all — it is the window itself, which costs nothing
 * and cannot be misconfigured.
 *
 * Kept out of `range.ts` because it is a different question. A window is geometry, and its
 * answer must satisfy the conformance suite; an extractor is a policy over the window, and
 * its answer is whatever the host needs mounted. Mixing them would have put `start`/`end`
 * geometry at the mercy of a host callback.
 *
 * @stable — follows semver.
 */
import type { Range } from "./range";

/**
 * What an extractor is told about the frame.
 *
 * `count` is passed as well as the range because the interesting extras are usually at the
 * edges — index 0, the last index — and an extractor that only saw the range would have to
 * be closed over the data instead, which is the stale-count bug this avoids.
 */
export interface ExtractContext {
  readonly range: Range;
  readonly count: number;
}

/**
 * A policy over the window: the indices to render, in any order.
 *
 * Duplicates are removed and the result is sorted before use, so an extractor may union its
 * extras with the window's indices without de-duplicating by hand — which is exactly what
 * {@link withStickyIndices} does.
 */
export type RangeExtractor = (context: ExtractContext) => readonly number[];

/** The window's own indices: `start` to `end - 1`. */
export function defaultRangeExtractor({ range }: ExtractContext): readonly number[] {
  const out: number[] = [];
  for (let index = range.start; index < range.end; index += 1) out.push(index);
  return out;
}

/**
 * An extractor that renders the window plus a fixed set of indices, wherever they are.
 *
 * This is the sticky-header case: row 0 scrolls out of the window but must stay mounted to
 * be pinned, and every other renderer of the window would have dropped it. The sticky
 * indices are not repositioned — a pinned row is positioned by its host, and pre-clamping
 * them into the window would fight the pin.
 *
 * Out-of-range and non-integer sticky indices are dropped rather than rendering a row for
 * an item that does not exist; a negative or NaN index arrives from a config that went
 * stale between renders, not from a host that meant it. Answers are normalised, so a pinned
 * row the window has already reached appears once.
 */
export function withStickyIndices(sticky: readonly number[]): RangeExtractor {
  const pinned = sticky.filter((index) => Number.isInteger(index) && index >= 0);
  return (context) => {
    const count = Math.max(0, Math.floor(context.count));
    const out: number[] = [];
    for (const index of pinned) {
      if (index < count) out.push(index);
    }
    for (let index = context.range.start; index < context.range.end; index += 1) out.push(index);
    return normalizeIndices(out, count);
  };
}

/**
 * An extractor that always includes the given indices when they exist, and otherwise
 * behaves as the default. Same as {@link withStickyIndices} with a shorter name for the
 * common "keep these mounted" use: a focused row, a row holding an open editor.
 */
export const keepMounted = withStickyIndices;

/**
 * Normalises an extractor's answer: in-range integers, ascending, de-duplicated.
 *
 * A host's extractor is arbitrary code over arbitrary data, so the renderer cannot assume
 * anything about its answer. The alternative — trusting it — turns one bad index into a
 * row for an item that does not exist, and that shows up as a crash inside a component
 * rather than as a wrong window here.
 */
export function normalizeIndices(indices: readonly number[], count: number): readonly number[] {
  const limit = Math.max(0, Math.floor(count));
  const seen = new Set<number>();
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= limit) continue;
    seen.add(index);
  }
  if (seen.size === 0) return [];
  return [...seen].sort((left, right) => left - right);
}
