// A waterfall (masonry) grid: items drop into whichever column is currently
// shortest, so a column of tall cards does not leave a hole under a short one.
//
// The placement maths is a pure function, `layoutWaterfall`, and the component is
// a rendering of its result. That split is what makes the interesting cases —
// ties, more columns than items, zero-height items, gaps — testable with plain
// numbers, and it is also why nothing here measures: an item's height is a prop,
// not something read from the DOM.
//
// Decisions:
//
// 1. Columns are equal shares of the container width, expressed as percentages,
//    so the layout follows a resize without measurement. `gap` is therefore the
//    *vertical* gap between stacked items; the horizontal gutter belongs to the
//    item slot's own padding, which is a stylesheet decision and cannot be
//    subtracted from a percentage without knowing the container's pixel width.
// 2. Items are absolutely positioned and a spacer under them carries the
//    content height. The root can then be a scroll container without a layout
//    pass, and a host can give it any height it likes.
// 3. `onVisibleChange` is driven by scroll, coalesced through an injected
//    scheduler, and only fired when the visible set actually changed. Reporting
//    on every frame of a scroll would turn a cheap callback into a render storm.
//    The root only scrolls when the host gives it a `height`; with the default
//    0 it grows to its content, which is the right default for a page section
//    and the wrong one for a panel that is meant to scroll itself.
// 4. Rows are listitems and they are the list's own children. The spacer that
//    carries the content height comes after them and is aria-hidden: a spacer
//    between the list and its items hides the items from the accessibility
//    tree. Positions are percentages/absolute, so every row carries
//    aria-setsize and a 1-based aria-posinset (it has no stable DOM sibling
//    order to infer the set from).
//
// Virtualisation is deliberately absent: every item renders, so the layout is
// inspectable and the visible-set callback has something real to report.
// Composing it with @bevelo/virtual means replacing the item list
// with the window's slice and keeping `layoutWaterfall` as the position source;
// the two do not conflict, because both express position as absolute top/height.
//
// Internal module: not a public subpath.

import { formatNumber, roundNumber } from "../foundation/number";
import { waterfallPercentAt, waterfallTickTimes } from "./waterfall-chart-logic";

/** One item's identity and measured height, in pixels. */
export interface WaterfallItem {
  readonly id: string;
  readonly height: number;
}

/** Where {@link layoutWaterfall} put an item. */
export interface WaterfallPlacement {
  readonly id: string;
  /** Zero-based column index, left to right. */
  readonly column: number;
  /** Distance from the container's top, in pixels. */
  readonly top: number;
  /** The item's height after normalisation, in pixels. */
  readonly height: number;
}

/** A finite item height, or 0 for anything a layout cannot use. */
function usableHeight(height: number): number {
  return Number.isFinite(height) && height > 0 ? height : 0;
}

/** A finite positive gap, or 0. */
function usableGap(gap: number): number {
  return Number.isFinite(gap) && gap > 0 ? gap : 0;
}

/** The column count a layout actually uses: at least one, and a whole number. */
export function waterfallColumns(columns: number): number {
  return Number.isFinite(columns) ? Math.max(1, Math.floor(columns)) : 1;
}

/**
 * Places items into the shortest column, breaking ties to the leftmost.
 *
 * Ties go left because "shortest" is otherwise ambiguous and an arbitrary
 * tiebreak would make the same input render differently between runs. Items
 * keep their input order in the returned array, so a caller can zip host
 * children into placements without re-sorting.
 */
export function layoutWaterfall(
  items: readonly WaterfallItem[],
  columns: number,
  gap: number,
): WaterfallPlacement[] {
  const count = waterfallColumns(columns);
  const spacing = usableGap(gap);
  const bottoms: number[] = [];
  for (let index = 0; index < count; index += 1) {
    bottoms.push(0);
  }
  const placements: WaterfallPlacement[] = [];
  for (const item of items) {
    let shortest = 0;
    for (let column = 1; column < count; column += 1) {
      const bottom = bottoms[column] ?? 0;
      if (bottom < (bottoms[shortest] ?? 0)) {
        shortest = column;
      }
    }
    const top = bottoms[shortest] ?? 0;
    const height = usableHeight(item.height);
    bottoms[shortest] = top + height + spacing;
    placements.push({ id: item.id, column: shortest, top, height });
  }
  return placements;
}

/** The height a container needs to show every placement, in pixels. */
export function waterfallContentHeight(placements: readonly WaterfallPlacement[]): number {
  let total = 0;
  for (const placement of placements) {
    total = Math.max(total, placement.top + placement.height);
  }
  return total;
}

/**
 * The ids whose boxes intersect the viewport window [scrollTop, +viewportHeight).
 *
 * An empty or negative viewport sees nothing; a null-height item at the window's
 * top edge still counts as visible because its box starts inside the window.
 */
export function visibleWaterfallItems(
  placements: readonly WaterfallPlacement[],
  scrollTop: number,
  viewportHeight: number,
): string[] {
  const top = Number.isFinite(scrollTop) ? scrollTop : 0;
  const height = Number.isFinite(viewportHeight) ? viewportHeight : 0;
  if (height <= 0) {
    return [];
  }
  const bottom = top + height;
  const visible: string[] = [];
  for (const placement of placements) {
    if (placement.top + placement.height > top && placement.top < bottom) {
      visible.push(placement.id);
    }
  }
  return visible;
}


// The trace mode of a waterfall: spans with a start and a duration, laid on a
// time axis as rows the host renders itself. The adapters keep the expansion
// and selection state; these helpers are the arithmetic they share. Offsets are
// clamped to the range, so a zoomed axis shows the part of a bar that falls
// inside it and nothing outside; the tick arithmetic is the chart's own.

/** One span of a trace: its value, a label, where it starts, how long it runs, and its child spans. */
export interface WaterfallDataItem {
  readonly value: string;
  readonly id?: string | undefined;
  readonly label?: string | undefined;
  readonly start?: number | undefined;
  readonly duration?: number | undefined;
  readonly height?: number | undefined;
  readonly children?: readonly WaterfallDataItem[] | undefined;
  readonly [key: string]: unknown;
}

/** A trace: the top-level spans, each carrying its children. */
export type WaterfallData = readonly WaterfallDataItem[];

/** One axis tick: a time, its label, and where it sits on the axis from 0 to 100. */
export interface WaterfallTickData {
  readonly time: number;
  readonly label: string;
  /** Also written as `--waterfall-tick`. */
  readonly position: number;
}

/** One row {@link waterfallTraceRows} shows: the span, its nesting depth and its position among the shown rows. */
export interface WaterfallTraceRow {
  readonly item: WaterfallDataItem;
  readonly depth: number;
  readonly index: number;
}

/** A span's key: its value, else its id, else the empty string. */
export function waterfallTraceKey(item: WaterfallDataItem): string {
  return item.value ?? item.id ?? "";
}

/**
 * Whether a waterfall renders a trace rather than a masonry grid: span data
 * (items with a start, a duration or a value) is a trace, and so is host
 * content with no items to place.
 */
export function isWaterfallTrace(items: readonly object[] | undefined, hasContent: boolean): boolean {
  if (Array.isArray(items) && items.some((item) => "start" in item || "duration" in item || "value" in item)) {
    return true;
  }
  const hasItems = Array.isArray(items) && items.length > 0;
  return !hasItems && hasContent;
}

/** Every span of a trace by key, nested spans included. */
export function waterfallTraceIndex(items: WaterfallData): Map<string, WaterfallDataItem> {
  const index = new Map<string, WaterfallDataItem>();
  const walk = (list: WaterfallData): void => {
    for (const item of list) {
      const key = waterfallTraceKey(item);
      if (key) index.set(key, item);
      if (item.children) walk(item.children);
    }
  };
  walk(items);
  return index;
}

/** The visible time window: the host's range, else `[0, latest end]` with an end of at least 100. */
export function waterfallTraceRange(
  spans: Iterable<WaterfallDataItem>,
  range?: readonly [number, number],
): readonly [number, number] {
  if (range) return range;
  let end = 100;
  for (const span of spans) {
    end = Math.max(end, (span.start ?? 0) + (span.duration ?? 0));
  }
  return [0, end];
}

/** Where a time sits on the range, as a percentage of its width, clamped to its ends. */
export function waterfallTraceOffset(time: number, range: readonly [number, number]): number {
  return waterfallPercentAt(time, [range[0], range[1]]);
}

/**
 * The custom properties a span's bar carries: its start and its size, as
 * percentages of the range. A span that falls outside the range covers none of
 * it, so a zoomed axis draws nothing for it.
 */
export function waterfallTraceBarStyle(
  item: WaterfallDataItem | undefined,
  range: readonly [number, number],
): { readonly "--waterfall-start": string; readonly "--waterfall-size": string } {
  const start = waterfallTraceOffset(item?.start ?? 0, range);
  const end = waterfallTraceOffset((item?.start ?? 0) + Math.max(0, item?.duration ?? 0), range);
  return { "--waterfall-start": `${start}%`, "--waterfall-size": `${roundNumber(end - start, 4)}%` };
}

// The decimals a step needs, like 2 for 0.05, so two ticks a step apart read
// differently.
function stepDigits(step: number): number {
  return Math.min(6, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
}

/**
 * A time in milliseconds, seconds or minutes, whichever `scale` reads best in,
 * so every tick of one axis carries the same unit.
 *
 * `scale` is the number that picks the unit — a tick's axis, or the time itself
 * for a label that stands alone — and `step` the distance between two ticks,
 * which decides how many decimals they need.
 */
export function waterfallTraceTimeLabel(time: number, scale = time, step?: number): string {
  const size = Math.abs(scale);
  const unit =
    size < 1000
      ? { unit: "millisecond", ms: 1, digits: Math.abs(time) < 10 ? 1 : 0 }
      : size < 60_000
        ? { unit: "second", ms: 1000, digits: 2 }
        : { unit: "minute", ms: 60_000, digits: 1 };
  return formatNumber(time / unit.ms, {
    style: "unit",
    unit: unit.unit,
    unitDisplay: "short",
    maximumFractionDigits: Math.max(
      unit.digits,
      step !== undefined && step > 0 ? stepDigits(step / unit.ms) : 0,
    ),
  });
}

/** What a span's bar tells a screen reader: when it starts and how long it lasts. */
export function waterfallTraceBarLabel(item: WaterfallDataItem | undefined): string {
  const start = waterfallTraceTimeLabel(item?.start ?? 0);
  const duration = waterfallTraceTimeLabel(Math.max(0, item?.duration ?? 0));
  return `Starts at ${start}, lasts ${duration}`;
}

/** Evenly spaced ticks across the range: `maxTicks` of them, five when left out or below two. */
export function waterfallTraceTicks(
  range: readonly [number, number],
  maxTicks?: number,
): WaterfallTickData[] {
  const [start, end] = range;
  const span = Math.max(1, end - start);
  const count = Math.max(1, maxTicks && maxTicks > 1 ? maxTicks - 1 : 4);
  return Array.from({ length: count + 1 }, (_, index) => {
    const time = Math.round(start + (span * index) / count);
    return { time, label: `${time} ms`, position: waterfallTraceOffset(time, range) };
  });
}

/**
 * The ticks of a time axis: round times inside the range, at most `maxTicks` of
 * them, six when left out, each labelled in the one unit the whole axis reads in.
 *
 * A label sits after its tick, in the step before the next one, so the last
 * tick keeps a step of room before the end of the axis. {@link
 * waterfallTraceTicks} divides the range evenly instead, which gives a tick on
 * each end and times that are not round.
 */
export function waterfallTraceAxisTicks(
  range: readonly [number, number],
  maxTicks?: number,
): WaterfallTickData[] {
  const bounds: readonly [number, number] = [range[0], range[1]];
  const times = waterfallTickTimes(bounds, maxTicks === undefined || maxTicks < 1 ? 6 : maxTicks);
  const step = times.length > 1 ? (times[1] as number) - (times[0] as number) : bounds[1] - bounds[0];
  const scale = Math.max(Math.abs(bounds[0]), Math.abs(bounds[1]));
  return times.map((time) => ({
    time,
    label: waterfallTraceTimeLabel(time, scale, step),
    position: waterfallTraceOffset(time, bounds),
  }));
}

/** The keys of every span that has children, parents before their descendants. */
export function waterfallTraceBranches(items: WaterfallData): string[] {
  const out: string[] = [];
  const walk = (list: WaterfallData): void => {
    for (const item of list) {
      if (item.children && item.children.length > 0) {
        out.push(waterfallTraceKey(item));
        walk(item.children);
      }
    }
  };
  walk(items);
  return out.filter(Boolean);
}

/** The expanded keys after toggling one: removed when present, appended when not. */
export function toggleWaterfallTraceExpanded(expanded: readonly string[], value: string): string[] {
  return expanded.includes(value) ? expanded.filter((key) => key !== value) : [...expanded, value];
}

/**
 * The rows an expansion shows, in order: every top-level span, and the
 * children of each expanded one. Given a start and a count instead of an
 * expansion, it is the slice of a flat row list a scroll window shows.
 */
export function waterfallTraceRows(
  items: WaterfallData,
  expanded: readonly string[] | ReadonlySet<string>,
): WaterfallTraceRow[];
export function waterfallTraceRows<T>(rows: readonly T[], start?: number, count?: number): T[];
export function waterfallTraceRows<T>(
  rows: readonly T[] | WaterfallData,
  startOrExpanded: number | readonly string[] | ReadonlySet<string> = 0,
  count?: number,
): T[] | WaterfallTraceRow[] {
  if (typeof startOrExpanded === "number") {
    const start = Math.max(0, startOrExpanded);
    return (rows as readonly T[]).slice(start, start + Math.max(0, count ?? rows.length));
  }
  const open = startOrExpanded instanceof Set ? startOrExpanded : new Set(startOrExpanded as readonly string[]);
  const out: WaterfallTraceRow[] = [];
  const walk = (list: WaterfallData, depth: number): void => {
    for (const item of list) {
      out.push({ item, depth, index: out.length });
      if (item.children && item.children.length > 0 && open.has(waterfallTraceKey(item))) {
        walk(item.children, depth + 1);
      }
    }
  };
  walk(rows as WaterfallData, 0);
  return out;
}
