// The pure logic of the `waterfall-chart` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { formatNumber, roundNumber } from "../foundation/number";
import type { Child, Description } from "../description";

// A waterfall chart: the spans of one distributed trace, each on a shared time
// axis, indented by depth and openable like a tree.
//
// Four decisions shape the file.
//
// 1. The geometry is a pure function of the data. `waterfallRange`,
//    `waterfallPlacement` and `waterfallTicks` take spans and return percentages
//    and labels, so the scale, its rounding and the tick algorithm are testable
//    with plain numbers and no DOM — and the view cannot drift from the tests.
// 2. The range covers every span, collapsed ones included. Collapsing a branch
//    must not rescale the bars that stay on screen, so the axis is a property of
//    the data, not of what is currently open.
// 3. A collapsed descendant is absent from the DOM, not `hidden`. The reference
//    keeps the rows so a virtualised list can measure them; this component
//    renders the visible rows only, so keeping the rest would leave dead rows in
//    the accessibility tree. The toggle stays on the parent row, which is what
//    "collapse keeps the toggle" means in practice.
// 4. Rows are a list, not a grid. The reference models a trace as a treegrid, but
//    the columns here are a label, the bar and one number; `role="list"` with a
//    listitem per span is what a screen reader can navigate, and every row's
//    accessible name spells out the numbers the bar draws — which is why the bar
//    and the axis are `aria-hidden`. One roving tab stop across the rows comes
//    from `createRovingFocus`; the engine owns Up/Down/Home/End and the tabindex,
//    this component owns Left/Right (collapse/expand) and Enter (select).
//
// @stable — follows semver.


/** What a span's bar says about the span that its position cannot: a completed
 * step (`ok`), a slow one, or a failed one. It reaches the stylesheet as
 * `data-status` and the screen reader as a word in the row's accessible name. */
export type WaterfallSpanStatus = "ok" | "warning" | "error";

/**
 * One span of a trace: a request, a database call or any step with a start and a
 * duration, plus the spans it started.
 *
 * The rows render in the order the array gives them, not in time order: a trace
 * is a tree, and a pre-order list is the tree. `depth` is the host's indentation
 * and `children` is what collapsing hides, so a flat list can describe the shape
 * without nesting the objects.
 */
export interface WaterfallSpan {
  /** Identifies the span. Unique in the chart. */
  readonly id: string;
  /** What its row shows. */
  readonly label: string;
  /** When it starts, in milliseconds, on the same clock as every other span. */
  readonly startMs: number;
  /** How long it lasts, in milliseconds. A negative duration counts as zero. */
  readonly durationMs: number;
  /** Its nesting level, 1 at the top. Values below 1 are read as 1. */
  readonly depth: number;
  /** How the span went, when the host knows. */
  readonly status?: WaterfallSpanStatus;
  /** The ids of the spans it started. They hide when this span is collapsed. */
  readonly children?: readonly string[];
}

/** The stretch of time the axis shows, as `[start, end]` in milliseconds. */
export type WaterfallRange = readonly [number, number];

/** One tick of the axis: its time, the text it shows, and where it sits on the
 * axis from 0 to 100. */
export interface WaterfallTick {
  /** The moment it marks, in milliseconds. */
  readonly time: number;
  /** The time as the chart's `format` reads it. */
  readonly label: string;
  /** Where it sits between the range's ends, from 0 to 100. Also `--waterfall-tick`. */
  readonly position: number;
}

/** One rendered row: a span, and what the view needs to know about its place in
 * the open tree. */
export interface WaterfallRow {
  /** The span the row shows, the same object the host passed in. */
  readonly span: WaterfallSpan;
  /** Its depth, 1 at the top, already clamped to at least 1. */
  readonly level: number;
  /** Whether it has at least one child that exists in the data. */
  readonly branch: boolean;
  /** Whether it is a branch whose children show. */
  readonly expanded: boolean;
}

const EMPTY_RANGE: WaterfallRange = [0, 0];

/** A value that is not a number reads as zero: a broken span must not turn the
 * whole axis into NaN, which would make every bar zero wide and every tick read
 * "NaN". */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function levelOf(span: WaterfallSpan): number {
  const depth = Math.trunc(finite(span.depth));
  return depth >= 1 ? depth : 1;
}

function endOf(span: WaterfallSpan): number {
  return finite(span.startMs) + Math.max(0, finite(span.durationMs));
}

/**
 * The earliest start and the latest end of every span, or `[0, 0]` for none.
 *
 * It reads every span, not only the visible ones, so collapsing a branch leaves
 * the axis where it was; a chart whose scale moved when you opened a row would
 * be unreadable.
 */
export function waterfallRange(spans: readonly WaterfallSpan[]): WaterfallRange {
  let start = Infinity;
  let end = -Infinity;
  for (const span of spans) {
    const spanStart = finite(span.startMs);
    start = Math.min(start, spanStart);
    end = Math.max(end, endOf(span));
  }
  return Number.isFinite(start) && Number.isFinite(end) ? [start, end] : EMPTY_RANGE;
}

/**
 * Where a moment sits between the range's ends, from 0 to 100, clamped and
 * rounded to four decimals so it can be written into a custom property and
 * compared in a test without floating-point noise.
 *
 * An empty range (one instant, or no spans) answers 0: there is no share of no
 * width to report.
 */
export function waterfallPercentAt(time: number, range: WaterfallRange): number {
  const [start, end] = range;
  const width = end - start;
  if (!(width > 0) || !Number.isFinite(width)) {
    return 0;
  }
  const clamped = Math.min(end, Math.max(start, finite(time)));
  return roundNumber(((clamped - start) / width) * 100, 4);
}

/** The part of the axis a span covers, both from 0 to 100. A zero-length span
 * covers nothing; the stylesheet draws the 2px minimum that keeps it visible. */
export function waterfallPlacement(
  span: WaterfallSpan,
  range: WaterfallRange,
): { readonly start: number; readonly size: number } {
  const start = waterfallPercentAt(span.startMs, range);
  const end = waterfallPercentAt(endOf(span), range);
  return { start, size: roundNumber(end - start, 4) };
}

// The smallest step of 1, 2 or 5 times a power of ten that fits `maxTicks`
// ticks, each with a step of room after it.
function tickStep(width: number, maxTicks: number): number {
  const rough = width / (maxTicks + 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  for (const factor of [1, 2, 5, 10] as const) {
    if (factor * power >= rough) {
      return factor * power;
    }
  }
  return 10 * power;
}

/**
 * The times of the ticks: round steps inside the range, at most `maxTicks` of
 * them.
 *
 * A tick's label sits after it, in the step before the next tick, so the last
 * tick needs a step of room before the end — otherwise the final label runs out
 * of the axis. A range that is one instant, or a `maxTicks` below 1, still
 * answers the start: an axis with no tick at all looks like a broken chart.
 */
export function waterfallTickTimes(range: WaterfallRange, maxTicks: number): readonly number[] {
  const [start, end] = range;
  const max = Math.floor(maxTicks);
  const width = end - start;
  if (!(width > 0) || !Number.isFinite(width) || !(max >= 1)) {
    return [start];
  }
  const step = tickStep(width, max);
  if (!(step > 0) || !Number.isFinite(step)) {
    return [start];
  }
  // Steps like 0.1 add up float error, so every tick is rounded to the step's
  // own precision: two ticks a step apart have to read differently.
  const decimals = Math.min(20, Math.max(0, -Math.floor(Math.log10(step))));
  let time = Math.ceil(start / step) * step;
  if (!(time <= end)) {
    return [];
  }
  const times: number[] = [];
  while (time <= end - step + step * 1e-9 && times.length < max) {
    times.push(roundNumber(time, decimals));
    time += step;
  }
  return times.length === 0 ? [roundNumber(Math.ceil(start / step) * step, decimals)] : times;
}

/**
 * Milliseconds, seconds or minutes, whichever reads best, with the two decimals
 * a sub-millisecond step needs.
 *
 * It is the default for the chart's `format`, exported so a host can compose it:
 * `format={(ms) => ms < 10 ? waterfallFormat(ms) : ...}`.
 */
export function waterfallFormat(milliseconds: number): string {
  const size = Math.abs(milliseconds);
  const unit = size < 1000 ? "millisecond" : size < 60_000 ? "second" : "minute";
  const per = unit === "millisecond" ? 1 : unit === "second" ? 1000 : 60_000;
  return formatNumber(milliseconds / per, {
    style: "unit",
    unit,
    unitDisplay: "short",
    maximumFractionDigits: 2,
  });
}

/** The ticks of the axis: their times, their labels and their positions. */
export function waterfallTicks(
  range: WaterfallRange,
  maxTicks: number,
  format: (milliseconds: number) => string = waterfallFormat,
): readonly WaterfallTick[] {
  return waterfallTickTimes(range, maxTicks).map((time) => ({
    time,
    label: format(time),
    position: waterfallPercentAt(time, range),
  }));
}

// The children a span claims that exist in the data, once each. A child id the
// data does not contain is a broken link: it cannot be hidden, and a span whose
// links all broke has no toggle, because opening it would show nothing.
function knownChildren(
  span: WaterfallSpan,
  byId: ReadonlyMap<string, WaterfallSpan>,
): readonly string[] {
  const children: string[] = [];
  for (const childId of span.children ?? []) {
    if (childId !== span.id && byId.has(childId) && !children.includes(childId)) {
      children.push(childId);
    }
  }
  return children;
}

/**
 * The rows to render: every span except those under a branch that is not
 * expanded, in the data's order.
 *
 * The walk is one pass in the data's order, and each collapsed branch hides the
 * known descendants that come after it. `children` is the authority on ancestry;
 * `depth` only indents, so a list whose depths are wrong still hides with the
 * branch that names it. A cycle in the children (a malformed trace) is visited
 * once rather than forever.
 */
export function visibleWaterfallRows(
  spans: readonly WaterfallSpan[],
  expanded: readonly string[],
): readonly WaterfallRow[] {
  const byId = new Map<string, WaterfallSpan>();
  for (const span of spans) {
    byId.set(span.id, span);
  }
  const children = new Map<string, readonly string[]>();
  for (const span of spans) {
    children.set(span.id, knownChildren(span, byId));
  }
  const open = new Set(expanded);
  const hidden = new Set<string>();
  // A row is decided when the walk reaches it, and a decided row is never hidden
  // afterwards: that is what keeps a malformed trace — where two spans name each
  // other — from hiding both of them.
  const decided = new Set<string>();
  const hide = (id: string): void => {
    if (decided.has(id) || hidden.has(id)) {
      return;
    }
    hidden.add(id);
    for (const childId of children.get(id) ?? []) {
      hide(childId);
    }
  };
  const rows: WaterfallRow[] = [];
  for (const span of spans) {
    if (hidden.has(span.id)) {
      continue;
    }
    decided.add(span.id);
    const list = children.get(span.id) ?? [];
    const branch = list.length > 0;
    const expanded = branch && open.has(span.id);
    rows.push({ span, level: levelOf(span), branch, expanded });
    if (branch && !expanded) {
      for (const childId of list) {
        hide(childId);
      }
    }
  }
  return rows;
}

/** The arrow that collapses and expands a branch: right when closed, turned a
 * quarter by the stylesheet's `[data-expanded]` rule when open. */
function chevron(): Description {
  return {
    tag: "svg",
    attrs: {
      viewBox: "0 0 16 16",
      width: "16",
      height: "16",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      focusable: "false",
    },
    children: [{ tag: "path", attrs: { d: "M6.5 3.5 11 8l-4.5 4.5" } }],
  };
}

/** Shorthand for a boolean attribute: present when true, absent when false. */
function flag(on: boolean): "" | undefined {
  return on ? "" : undefined;
}

