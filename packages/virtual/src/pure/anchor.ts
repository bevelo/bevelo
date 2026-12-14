// Key anchors, alignment and the track view of a size index. Every function here
// works on the entries of a SizeIndexReader: one entry per item in a plain list, one per
// row when items share rows, so the caller maps its keys to entries.
//
// Stability: each declaration states its own tag.

import type { ItemTrack } from "@bevelo/runtime/geometry";
import type { SizeIndexReader } from "./measure";

/**
 * Where an item lands in the view when a scroll brings it in. `auto` scrolls only when the
 * item is not fully visible, by the smallest distance.
 * @stable — follows semver.
 */
export type VirtualizerAlign = "start" | "center" | "end" | "auto";

/**
 * @experimental — may change in any minor release.
 * The entry under the view's start edge, by key, and how far into it the edge sits. A key
 * survives a prepend that shifts every index.
 */
export interface Anchor {
  readonly key: string;
  readonly within: number;
}

/**
 * @experimental — may change in any minor release.
 * The visible extent along the list's axis: `start` is the scroll offset minus the scroll
 * margin, `size` the viewport extent.
 */
export interface View {
  readonly start: number;
  readonly size: number;
}

/**
 * @experimental — may change in any minor release.
 * The anchor for `view`: the entry at its start edge. Null when the index is empty.
 */
export function captureAnchor(index: SizeIndexReader, keyAt: (i: number) => string, view: View): Anchor | null {
  const at = index.indexAt(Math.max(0, view.start));
  if (at < 0) return null;
  return { key: keyAt(at), within: view.start - index.offsetOf(at) };
}

/**
 * @experimental — may change in any minor release.
 * New scroll start that puts anchor.key back where it was; null when the key is gone.
 */
export function restoreAnchor(anchor: Anchor, index: SizeIndexReader, indexOf: (key: string) => number): number | null {
  const at = indexOf(anchor.key);
  if (at < 0 || at >= index.count) return null;
  return index.offsetOf(at) + anchor.within;
}

/** The largest start that still fills the view. */
function maxStart(index: SizeIndexReader, view: View): number {
  return Math.max(0, index.total() - view.size);
}

function clampStart(start: number, index: SizeIndexReader, view: View): number {
  return Math.min(Math.max(0, start), maxStart(index, view));
}

/**
 * @experimental — may change in any minor release.
 * Follow the new end when the view was at the end before the change, else restore the anchor.
 * `mode: "start"` never follows. A missing anchor or key keeps `view.start`. The answer is
 * clamped to the scrollable range.
 */
export function anchoredStart(input: {
  mode: "start" | "end";
  wasAtEnd: boolean;
  anchor: Anchor | null;
  index: SizeIndexReader;
  view: View;
  indexOf: (key: string) => number;
}): number {
  const { index, view } = input;
  if (input.mode === "end" && input.wasAtEnd) return maxStart(index, view);
  const restored = input.anchor === null ? null : restoreAnchor(input.anchor, index, input.indexOf);
  return clampStart(restored ?? view.start, index, view);
}

/**
 * @experimental — may change in any minor release.
 * The view start that shows entry `i` with `align`. `padding` is the part of the view that
 * sticky chrome covers at each edge, so alignment keeps the entry clear of it. An entry larger
 * than the uncovered view aligns to its start under `auto`. Clamped to the scrollable range.
 */
export function alignedOffset(
  index: SizeIndexReader,
  i: number,
  align: VirtualizerAlign,
  view: View,
  padding: { start: number; end: number },
): number {
  if (index.count === 0) return 0;
  const start = index.offsetOf(i);
  const size = index.sizeOf(i);
  const room = Math.max(0, view.size - padding.start - padding.end);
  const toStart = start - padding.start;
  const toEnd = start + size - (view.size - padding.end);
  const viewStart = view.start + padding.start;
  const viewEnd = view.start + view.size - padding.end;
  let target: number;
  if (align === "start") target = toStart;
  else if (align === "end") target = toEnd;
  else if (align === "center") target = start + size / 2 - padding.start - room / 2;
  else if (start >= viewStart && start + size <= viewEnd) target = view.start;
  else target = start < viewStart || size > room ? toStart : toEnd;
  return clampStart(target, index, view);
}

/**
 * @experimental — may change in any minor release.
 * A SizeIndexReader plus keys seen as an ItemTrack. The index holds one entry per row of `lanes`
 * slots; `keyAt` and `indexOf` answer per slot. `count` defaults to every row full, and
 * `sizeOf` to the row's size, for a caller that keeps per-slot sizes elsewhere.
 */
export function trackOf(
  index: SizeIndexReader,
  keyAt: (i: number) => string,
  indexOf: (key: string) => number,
  lanes: number,
  version: number,
  count: number = index.count * lanes,
  sizeOf: (i: number) => number = (i) => index.sizeOf(Math.floor(i / lanes)),
): ItemTrack {
  return {
    count,
    lanes,
    total: index.total(),
    version,
    keyAt(i) {
      if (!Number.isInteger(i) || i < 0 || i >= count) {
        throw new RangeError("track slot " + i + " is outside [0, " + count + ")");
      }
      return keyAt(i);
    },
    indexOf,
    startOf: (i) => index.offsetOf(Math.floor(i / lanes)),
    sizeOf,
    indexAt: (offset) => (count === 0 ? -1 : Math.min(count - 1, index.indexAt(offset) * lanes)),
  };
}
