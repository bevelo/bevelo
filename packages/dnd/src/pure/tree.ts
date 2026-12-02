// Where a dragged block lands in an outline: the gap from the pointer, the depth from
// horizontal travel (or keyboard indent steps), clamped by the rows around the gap, the
// depth limit, the carried subtree's height and the host's nesting rule.
//
// @experimental — may change in any minor release.

import type { ItemTrack } from "@bevelo/runtime/geometry";
import { rowsOf } from "./rows";
import type { Outline, Placement, TreeRules, TreeZone } from "./state";

/** A projected drop: the parent and next sibling by key, the depth, and the gap index. */
export interface TreeProjection {
  readonly parentId: string | null;
  readonly before: string | null;
  readonly depth: number;
  readonly index: number;
}

/** What projection needs from the drag: the result ids, every carried key, and the subtree height. */
export interface TreeProjectionSource {
  readonly ids: readonly string[];
  readonly carried: ReadonlySet<string>;
  readonly height: number;
}

/**
 * The drop for a gap over the visible rows minus the carried keys. The depth is `want`
 * clamped between the row below (it must stay a child of something above) and one deeper
 * than the row above, capped by `maxDepth` minus the carried subtree's height. From there the
 * depth walks down until `canNest` accepts the parent. Null when no depth is allowed.
 */
export function projectTree(input: {
  readonly track: ItemTrack;
  readonly rules: TreeRules;
  readonly gap: number;
  readonly want: number;
  readonly source: TreeProjectionSource;
}): TreeProjection | null {
  const { track, rules, source } = input;
  const rows = rowsOf(track, source.carried);
  const gap = Math.min(Math.max(0, input.gap), rows.count);
  const depthAt = (row: number): number => rules.depthOf(rows.key(row));
  const above = gap > 0 ? depthAt(gap - 1) : -1;
  const below = gap < rows.count ? depthAt(gap) : 0;
  const limit = (rules.maxDepth ?? Number.POSITIVE_INFINITY) - source.height;
  const max = Math.min(above + 1, limit);
  const min = below;
  if (max < min) return null;
  const want = Number.isFinite(input.want) ? Math.round(input.want) : min;
  for (let depth = Math.min(Math.max(want, min), max); depth >= min; depth -= 1) {
    const parentId = parentAt(rows, depthAt, gap, depth);
    if (rules.canNest !== undefined && !rules.canNest(parentId, source.ids)) continue;
    const before = gap < rows.count && below === depth ? rows.key(gap) : null;
    return { parentId, before, depth, index: gap };
  }
  return null;
}

/** The nearest row above `gap` one level shallower than `depth`; null at depth 0. */
function parentAt(
  rows: ReturnType<typeof rowsOf>,
  depthAt: (row: number) => number,
  gap: number,
  depth: number,
): string | null {
  if (depth === 0) return null;
  for (let row = gap - 1; row >= 0; row -= 1) {
    if (depthAt(row) === depth - 1) return rows.key(row);
  }
  return null;
}

/** One past the last visible descendant of the row at `index`. */
export function subtreeEnd(track: ItemTrack, depthOf: (key: string) => number, index: number): number {
  if (index < 0 || index >= track.count) return index;
  const depth = depthOf(track.keyAt(index));
  let end = index + 1;
  while (end < track.count && depthOf(track.keyAt(end)) > depth) end += 1;
  return end;
}

/** Where the row at `index` sits by key: its parent and its next sibling that is not carried. */
function treePlacement(zone: TreeZone, index: number, carried: ReadonlySet<string>): Placement {
  const { track, depthOf } = zone;
  const depth = depthOf(track.keyAt(index));
  let parentId: string | null = null;
  for (let row = index - 1; row >= 0 && depth > 0; row -= 1) {
    const key = track.keyAt(row);
    if (depthOf(key) === depth - 1) {
      parentId = key;
      break;
    }
  }
  let next = subtreeEnd(track, depthOf, index);
  while (next < track.count) {
    const key = track.keyAt(next);
    const nextDepth = depthOf(key);
    if (nextDepth < depth) break;
    if (nextDepth === depth && !carried.has(key)) return { parentId, before: key };
    next = subtreeEnd(track, depthOf, next);
  }
  return { parentId, before: null };
}

function treeSiblings(
  zone: TreeZone,
  at: number,
  depth: number,
  carried: ReadonlySet<string>,
): { position: number; total: number } {
  const { track, depthOf } = zone;
  let before = 0;
  for (let row = at - 1; row >= 0; row -= 1) {
    const key = track.keyAt(row);
    if (carried.has(key)) continue;
    const d = depthOf(key);
    if (d < depth) break;
    if (d === depth) before += 1;
  }
  let after = 0;
  for (let row = at; row < track.count; row += 1) {
    const key = track.keyAt(row);
    if (carried.has(key)) continue;
    const d = depthOf(key);
    if (d < depth) break;
    if (d === depth) after += 1;
  }
  return { position: before + 1, total: before + after };
}

/**
 * The tree maths a tree zone carries. A zone spec or a `TreeZone` names it, so the drag
 * reducer reaches tree projection only through a zone that is a tree.
 */
export const outline: Outline = { end: subtreeEnd, placement: treePlacement, siblings: treeSiblings, project: projectTree };
