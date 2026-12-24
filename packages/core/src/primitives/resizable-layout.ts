// The pure layout maths of a resizable panel group: what a panel allows, where
// a layout starts, and how it moves when a handle does.
//
// Sizes are percentages of the pixels the panels share and always sum to 100.
// A size written with a unit (`"240px"`, `"16rem"`) needs that measurement to
// become a percentage, so every function here takes the resolved bounds rather
// than the host's props.
//
// Internal module: not a public subpath.

import { clampNumber } from "../foundation/number";
import type { ResizablePanel, ResizableSize } from "./resizable-logic";

/** What one panel allows, in percent of the space the panels share. */
export interface ResizableBounds {
  /** Smallest size while open. */
  readonly min: number;
  /** Largest size. */
  readonly max: number;
  /** Whether it may shrink below `min`, down to `collapsed`. */
  readonly collapsible: boolean;
  /** The size it collapses to, never above `min`. */
  readonly collapsed: number;
  /** Where it starts, when the host said. */
  readonly initial: number | undefined;
}

/**
 * Sizes nearer than this are the same size. A drag divides pixels by the
 * group's length, so a layout rarely lands on an exact percentage.
 */
const EPSILON = 1e-6;

/** The rem size a layout assumes when the document cannot be measured. */
const DEFAULT_REM = 16;

/** Whether two sizes are the same size. */
export function sameSize(a: number, b: number): boolean {
  return Math.abs(a - b) < EPSILON;
}

/** Whether two layouts are the same layout. */
export function sameLayout(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((size, index) => sameSize(size, b[index] ?? Number.NaN));
}

function total(sizes: readonly number[]): number {
  return sizes.reduce((sum, size) => sum + size, 0);
}

/** Whether a size needs the group's pixels to resolve. A bare number is a percentage. */
export function isAbsoluteSize(size: ResizableSize | undefined): boolean {
  return typeof size === "string" && /(?:px|rem)\s*$/u.test(size);
}

/**
 * A size as a percentage of `space`, the pixels the panels share. A size with
 * a unit has no percentage until the group is measured, so it is undefined
 * then.
 */
export function sizeToPercent(
  size: ResizableSize | undefined,
  space: number,
  rem: number = DEFAULT_REM,
): number | undefined {
  if (size === undefined) return undefined;
  const value = typeof size === "number" ? size : Number.parseFloat(size);
  if (!Number.isFinite(value)) return undefined;
  if (!isAbsoluteSize(size)) return value;
  if (space <= 0) return undefined;
  const pixels = String(size).trim().endsWith("rem") ? value * rem : value;
  return (pixels / space) * 100;
}

/** What a panel allows, with its sizes resolved against the measured space. */
export function boundsOf(panel: ResizablePanel, space: number, rem?: number): ResizableBounds {
  const min = clampNumber(sizeToPercent(panel.min, space, rem) ?? 0, 0, 100);
  const max = clampNumber(sizeToPercent(panel.max, space, rem) ?? 100, min, 100);
  const initial = sizeToPercent(panel.defaultSize, space, rem);
  return {
    min,
    max,
    collapsible: panel.collapsible === true,
    collapsed: clampNumber(sizeToPercent(panel.collapsedSize, space, rem) ?? 0, 0, min),
    initial: initial === undefined ? undefined : clampNumber(initial, 0, 100),
  };
}

/** The smallest a panel gets: collapsed when it can, else its minimum. */
export function smallestSize(bounds: ResizableBounds): number {
  return bounds.collapsible ? bounds.collapsed : bounds.min;
}

/** Whether a panel is down at its collapsed size, below its minimum. */
export function isSizeCollapsed(bounds: ResizableBounds, size: number): boolean {
  return bounds.collapsible && size <= bounds.collapsed + EPSILON && bounds.collapsed < bounds.min;
}

/** Whether a panel may be this size: within its bounds, or collapsed. */
export function allowsSize(bounds: ResizableBounds, size: number): boolean {
  if (size >= bounds.min - EPSILON && size <= bounds.max + EPSILON) return true;
  return bounds.collapsible && sameSize(size, bounds.collapsed);
}

/**
 * The size a panel takes when asked for `target` while it is at `current`.
 * Between collapsed and the minimum there is no size it allows, so it snaps to
 * one end: an open panel collapses once the target falls below `threshold` of
 * that span, and a collapsed one opens once the target passes the same share
 * from the other end. A pointer uses half the span; a key uses all of it, so
 * one step past the minimum collapses and one step out of collapsed opens.
 */
export function settleSize(
  bounds: ResizableBounds,
  target: number,
  current: number,
  threshold = 0.5,
): number {
  if (target >= bounds.min - EPSILON) return clampNumber(target, bounds.min, bounds.max);
  if (!bounds.collapsible) return bounds.min;
  const span = bounds.min - bounds.collapsed;
  if (current <= bounds.collapsed + EPSILON) {
    return target > bounds.collapsed + span * (1 - threshold) + EPSILON ? bounds.min : bounds.collapsed;
  }
  return target < bounds.collapsed + span * threshold - EPSILON ? bounds.collapsed : bounds.min;
}

/**
 * The panels a move shrinks, from the handle outward: the one beside it, then
 * each one past it up to the first handle `locked` marks. Handle `handle` sits
 * between panels `handle` and `handle + 1`.
 */
function shrinkOrder(
  count: number,
  handle: number,
  forward: boolean,
  locked: readonly boolean[],
): number[] {
  const order: number[] = [];
  if (forward) {
    for (
      let index = handle + 1;
      index < count && (index === handle + 1 || locked[index - 1] !== true);
      index += 1
    ) {
      order.push(index);
    }
    return order;
  }
  for (let index = handle; index >= 0 && (index === handle || locked[index] !== true); index -= 1) {
    order.push(index);
  }
  return order;
}

/**
 * The layout after handle `handle` moves by `delta` percent, positive toward
 * the end of the group. The panel on the side the handle moves away from
 * grows; the other side shrinks from the handle outward, so a panel at its
 * minimum passes the rest on to the next one, up to a locked handle, which
 * keeps the panels past it as they are. The same layout comes back when
 * nothing can move.
 */
export function resizeLayoutAt(
  layout: readonly number[],
  bounds: readonly ResizableBounds[],
  handle: number,
  delta: number,
  threshold = 0.5,
  locked: readonly boolean[] = [],
): readonly number[] {
  if (Math.abs(delta) < EPSILON || handle < 0 || handle >= layout.length - 1) return layout;
  const pivot = delta > 0 ? handle : handle + 1;
  const growing = bounds[pivot];
  const start = layout[pivot];
  if (growing === undefined || start === undefined) return layout;
  const shrinking = shrinkOrder(layout.length, handle, delta > 0, locked);
  const room = growing.max - start;
  const capacity = shrinking.reduce((sum, index) => {
    const panel = bounds[index];
    return panel === undefined ? sum : sum + Math.max(0, (layout[index] ?? 0) - smallestSize(panel));
  }, 0);
  const asked = Math.min(Math.abs(delta), room, capacity);
  const wanted = settleSize(growing, start + asked, start, threshold) - start;
  if (wanted <= EPSILON) return layout;

  const next = [...layout];
  let given = 0;
  for (const index of shrinking) {
    const remaining = wanted - given;
    if (remaining <= EPSILON) break;
    const size = layout[index];
    const panel = bounds[index];
    if (size === undefined || panel === undefined) continue;
    let settled = Math.min(size, settleSize(panel, size - remaining, size, threshold));
    // A collapse frees more than the growing panel can take; it stops at the
    // minimum instead, so the group never ends up over 100.
    if (given + size - settled > room + EPSILON) {
      settled = Math.min(size, Math.max(panel.min, size - remaining));
    }
    next[index] = settled;
    given += size - settled;
  }
  // Too little freed to open a collapsed panel, or to reach a size it allows.
  if (given <= EPSILON || !allowsSize(growing, start + given)) return layout;
  next[pivot] = start + given;
  return next;
}

/** How far a handle moves for Home: its panel down to its smallest. */
export function homeMove(
  layout: readonly number[],
  bounds: readonly ResizableBounds[],
  handle: number,
): number {
  const panel = bounds[handle];
  return panel === undefined ? 0 : smallestSize(panel) - (layout[handle] ?? 0);
}

/** How far a handle moves for End: its panel up to its largest. */
export function endMove(
  layout: readonly number[],
  bounds: readonly ResizableBounds[],
  handle: number,
): number {
  const panel = bounds[handle];
  return panel === undefined ? 0 : panel.max - (layout[handle] ?? 0);
}

/** The range a handle's panel can reach from here, for `aria-valuemin` and `aria-valuemax`. */
export function handleRange(
  layout: readonly number[],
  bounds: readonly ResizableBounds[],
  handle: number,
  locked: readonly boolean[] = [],
): { readonly now: number; readonly min: number; readonly max: number } {
  const now = layout[handle] ?? 0;
  const low = resizeLayoutAt(layout, bounds, handle, homeMove(layout, bounds, handle), 1, locked);
  const high = resizeLayoutAt(layout, bounds, handle, endMove(layout, bounds, handle), 1, locked);
  return { now, min: low[handle] ?? now, max: high[handle] ?? now };
}

/** A panel with no bounds of its own, for a layout longer than its panel list. */
const FREE: ResizableBounds = {
  min: 0,
  max: 100,
  collapsible: false,
  collapsed: 0,
  initial: undefined,
};

/**
 * A layout every panel allows that adds up to 100: scaled to 100 when it does
 * not, each size settled into its panel's bounds, and whatever that leaves
 * over or short shared out in order. A collapsed panel stays collapsed, and one
 * that `open` marks stops at its minimum instead of collapsing.
 */
export function fitLayout(
  layout: readonly number[],
  bounds: readonly ResizableBounds[],
  open: readonly boolean[] = [],
): readonly number[] {
  const sum = total(layout);
  const scale = sum > EPSILON && !sameSize(sum, 100) ? 100 / sum : 1;
  const next = layout.map((size, index) => {
    const panel = bounds[index];
    if (panel === undefined) return size * scale;
    if (open[index] === true) return clampNumber(size * scale, panel.min, panel.max);
    return settleSize(panel, size * scale, size * scale);
  });
  let left = 100 - total(next);
  for (let index = 0; index < next.length && Math.abs(left) > EPSILON; index += 1) {
    const panel = bounds[index];
    const size = next[index] ?? 0;
    if (panel === undefined || isSizeCollapsed(panel, size)) continue;
    const change = left > 0 ? Math.min(left, panel.max - size) : Math.max(left, panel.min - size);
    next[index] = size + change;
    left -= change;
  }
  // What is still left goes to the last panel that allows it, which can open a
  // collapsed one. When no panel allows it, the last open panel takes it, so
  // the collapsed ones stay collapsed.
  if (Math.abs(left) > EPSILON && next.length > 0) {
    let target = next.length - 1;
    while (target >= 0 && !allowsSize(bounds[target] ?? FREE, (next[target] ?? 0) + left)) {
      target -= 1;
    }
    if (target < 0) {
      target = next.length - 1;
      while (target >= 0 && isSizeCollapsed(bounds[target] ?? FREE, next[target] ?? 0)) {
        target -= 1;
      }
    }
    const index = target >= 0 ? target : next.length - 1;
    next[index] = (next[index] ?? 0) + left;
  }
  return next;
}

/**
 * Which panels are open, so bounds that move past an open panel's size, as they
 * do when a window shrinks, hold it at its minimum rather than collapse it.
 */
export function openPanels(
  layout: readonly number[],
  bounds: readonly ResizableBounds[],
): readonly boolean[] {
  return layout.map((size, index) => size > (bounds[index]?.collapsed ?? 0) + EPSILON);
}

/** Where panels start: their own size, and what is left shared by the rest. */
export function startingLayout(bounds: readonly ResizableBounds[]): readonly number[] {
  const given = bounds.filter((panel) => panel.initial !== undefined);
  const left = Math.max(0, 100 - total(given.map((panel) => panel.initial ?? 0)));
  const share = bounds.length > given.length ? left / (bounds.length - given.length) : 0;
  return fitLayout(
    bounds.map((panel) => panel.initial ?? share),
    bounds,
  );
}

/**
 * The layout after panels came or went: the panels that stay keep their sizes
 * relative to each other, a new panel starts at its own size or an even share,
 * and the result fits.
 */
export function carriedLayout(
  previous: {
    readonly ids: readonly string[];
    readonly layout: readonly number[];
    readonly bounds: readonly ResizableBounds[];
  },
  ids: readonly string[],
  bounds: readonly ResizableBounds[],
): readonly number[] {
  const kept = new Map(previous.ids.map((id, index) => [id, previous.layout[index] ?? 0] as const));
  if (!ids.some((id) => kept.has(id))) return startingLayout(bounds);
  const fresh = ids.map((id, index) =>
    kept.has(id) ? undefined : (bounds[index]?.initial ?? 100 / ids.length),
  );
  const keptTotal = total(ids.map((id) => kept.get(id) ?? 0));
  const room = Math.max(0, 100 - total(fresh.map((size) => size ?? 0)));
  const wasOpen = openPanels(previous.layout, previous.bounds);
  return fitLayout(
    ids.map((id, index) => fresh[index] ?? ((kept.get(id) ?? 0) / (keptTotal || 1)) * room),
    bounds,
    ids.map((id) => wasOpen[previous.ids.indexOf(id)] === true),
  );
}

/**
 * The layout with one panel at `target`, through the handle after it, or the
 * one before it when that gets closer, as it does for the last panel.
 */
export function resizeLayoutPanel(
  layout: readonly number[],
  bounds: readonly ResizableBounds[],
  index: number,
  target: number,
  threshold = 0.5,
  locked: readonly boolean[] = [],
): readonly number[] {
  const size = layout[index];
  if (size === undefined) return layout;
  const delta = target - size;
  const candidates: (readonly number[])[] = [];
  if (index < layout.length - 1 && locked[index] !== true) {
    candidates.push(resizeLayoutAt(layout, bounds, index, delta, threshold, locked));
  }
  if (index > 0 && locked[index - 1] !== true) {
    candidates.push(resizeLayoutAt(layout, bounds, index - 1, -delta, threshold, locked));
  }
  let best = layout;
  for (const candidate of candidates) {
    const reach = Math.abs((candidate[index] ?? 0) - target);
    if (reach < Math.abs((best[index] ?? 0) - target) - EPSILON) best = candidate;
  }
  return best;
}

/**
 * Which panel Enter and a double-click on a handle collapse: the one before
 * it, as the window splitter pattern's primary pane, or the one after when
 * only that one can collapse.
 */
export function collapsibleAt(
  bounds: readonly ResizableBounds[],
  handle: number,
): number | undefined {
  if (bounds[handle]?.collapsible === true) return handle;
  if (bounds[handle + 1]?.collapsible === true) return handle + 1;
  return undefined;
}

/**
 * How far an arrow key moves a handle, in percent: one step, or the large step
 * with Shift, along the group's axis. The start of a horizontal group is on the
 * right when the text runs that way, so its arrows swap.
 */
export function keyMove(
  key: string,
  options: {
    readonly vertical: boolean;
    readonly rtl: boolean;
    readonly step: number;
    readonly largeStep: number;
    readonly shift: boolean;
  },
): number | undefined {
  const size = options.shift ? options.largeStep : options.step;
  const [back, forward] = options.vertical
    ? ["ArrowUp", "ArrowDown"]
    : options.rtl
      ? ["ArrowRight", "ArrowLeft"]
      : ["ArrowLeft", "ArrowRight"];
  if (key === forward) return size;
  if (key === back) return -size;
  return undefined;
}
