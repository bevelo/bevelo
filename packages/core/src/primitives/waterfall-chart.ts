// A waterfall chart on the headless kernel: the spans of one distributed trace,
// each on a shared time axis, indented by depth and openable like a tree.
//
// The geometry is a pure function of the data — `waterfallRange`,
// `waterfallPlacement` and `waterfallTicks` take spans and return percentages and
// labels — so the scale, its rounding and the tick algorithm are testable with
// plain numbers and no DOM. The legacy module (components/waterfall-chart.ts)
// exports the same functions for the view-based component the other adapters
// use; they are reproduced here so the primitive path can outlive that module,
// and the primitive test pins this copy against the legacy one.
//
// A primitive owns no element, so the two DOM halves are explicit seams:
//
//   attach(element)   the adapter hands the primitive the chart root; the
//                     roving-tabindex engine is created on it from then on
//   sync()            the rows changed; re-scan and re-establish the tab stop
//                     (the adapter calls it after every commit, which is the
//                     view-based component's "ref runs again" signal)
//
// The roving engine is `engines/roving`, the same one the view-based component
// uses, because the tab stop is a property of the container: the view never
// renders tabindex on a row, and the engine writes it. This module owns Left /
// Right (collapse / expand) and Enter (select); the engine owns Up / Down / Home
// / End.
//
// Decisions preserved from the view-based component:
//
// 1. The range covers every span, collapsed ones included, so collapsing a branch
//    never rescales the bars that stay on screen.
// 2. A collapsed descendant is absent from the DOM, not `hidden`: the rows that
//    render are the visible ones, so no dead row reaches the accessibility tree.
// 3. Rows are a list, not a grid. Each row's accessible name spells out the
//    numbers the bar draws; the bar and the axis are aria-hidden.
// 4. Selection and expansion are controlled by presence: the host's prop wins,
//    and the callback fires on both paths.
//
// The parser gives every part the state a render function needs (`label` for the
// text parts, `icon` for the indicator), because core has no children in a slot
// (W1-14) and the adapter must not re-derive the description's own markup.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  bindWaterfallChartRoot,
  waterfallChartRovingFor,
  waterfallChartToggleProbe,
} from "../bindings/domain-behavior";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import { formatNumber, roundNumber } from "../foundation/number";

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
    const expandedRow = branch && open.has(span.id);
    rows.push({ span, level: levelOf(span), branch, expanded: expandedRow });
    if (branch && !expandedRow) {
      for (const childId of list) {
        hide(childId);
      }
    }
  }
  return rows;
}

/** The arrow that collapses and expands a branch: right when closed, turned a
 * quarter by the stylesheet's `[data-expanded]` rule when open. */
function chevron(): Record<string, unknown> {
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

/** Adapter-owned DOM binding for row tab stops, row focus and active-row discovery. */
export interface PrimitiveWaterfallChartRoving {
  attach(element: unknown): void;
  sync(): void;
  focus(id: string): void;
  focusedRowId(): string | undefined;
  destroy(): void;
}

export type PrimitiveWaterfallChartOptions = {
  /** The spans, in the order the rows render: a pre-order trace. */
  spans?: readonly WaterfallSpan[];
  /** The host's selected span id. A present value makes selection controlled. */
  selectedId?: string;
  /** What is selected when the host does not control it. */
  defaultSelectedId?: string;
  /** Reports the span a press or Enter chose. */
  onSelect?: (id: string) => void;
  /** The host's expanded span ids. A present value makes expansion controlled. */
  expanded?: readonly string[];
  /** What is expanded when the host does not control it. */
  defaultExpanded?: readonly string[];
  /** Reports the next expanded ids; the host owns what follows. */
  onExpandedChange?: (ids: string[]) => void;
  /** Accessible name of the list, and the header above the label column. */
  label?: string;
  /** Text of the row shown when there are no spans. */
  emptyLabel?: string;
  /** The most ticks the axis shows. Ticks fall on round times, so it may show fewer. */
  maxTicks?: number;
  /** How a time in milliseconds reads, on the axis and in a row's accessible name. */
  format?: (milliseconds: number) => string;
  /** Adapter-owned binding that manages the rendered rows' tab stops and focus. */
  roving?: PrimitiveWaterfallChartRoving;
  /** Adapter-owned probe deciding whether a keyboard input came from a row toggle. */
  inputFromToggle?: (input: unknown) => boolean;
};

export type PrimitiveWaterfallChartState = {
  /** The selected span id, controlled or not. */
  selectedId: string | undefined;
  /** The expanded span ids, controlled or not. */
  expanded: readonly string[];
};

export type PrimitiveWaterfallChartApi = {
  /** The chart root the adapter rendered; null releases it. */
  attach(element: unknown): void;
  /** The rows changed; re-scan them and re-establish the roving tab stop. */
  sync(): void;
  /** The ids the chart renders, in row order. */
  visibleIds(): string[];
  /** The ids the chart is expanded on as it renders them. */
  expandedIds(): string[];
  /** The selected span id, controlled or not. */
  readonly selectedId: string | undefined;
  /** Expands or collapses a branch, exactly as its toggle would. */
  toggle(id: string): void;
  /** Selects a span, exactly as a press on its row would. */
  select(id: string): void;
  /** Focuses a row, as a press does. */
  focus(id: string): void;
  /** The component's keyboard contract for Left / Right / Enter. */
  keyDown(event: unknown): void;
};

interface ChartView {
  readonly rows: readonly WaterfallRow[];
  readonly range: WaterfallRange;
  readonly ticks: readonly WaterfallTick[];
  readonly selectedRow: WaterfallRow | undefined;
}

/**
 * The rows, axis and ticks for one (options, selection, expansion) triple.
 *
 * The row walk is O(n) and a chart asks for it once per part(), so the result is
 * cached on the three identities it depends on. Every one of them is immutable
 * and replaced on change, which makes the cache exact rather than stale.
 */
const viewCache = new WeakMap<
  object,
  {
    readonly expanded: readonly string[];
    readonly selectedId: string | undefined;
    readonly view: ChartView;
  }
>();

function viewOf(
  options: PrimitiveWaterfallChartOptions,
  expanded: readonly string[],
  selectedId: string | undefined,
): ChartView {
  const cached = viewCache.get(options);
  if (cached !== undefined && cached.expanded === expanded && cached.selectedId === selectedId) {
    return cached.view;
  }
  const spans = options.spans ?? [];
  const rows = visibleWaterfallRows(spans, expanded);
  const range = waterfallRange(spans);
  const format = options.format ?? waterfallFormat;
  const view: ChartView = {
    rows,
    range,
    ticks: waterfallTicks(range, options.maxTicks ?? 5, format),
    selectedRow:
      selectedId === undefined ? undefined : rows.find((row) => row.span.id === selectedId),
  };
  viewCache.set(options, { expanded, selectedId, view });
  return view;
}

function rowAt(view: ChartView, index: number | undefined): WaterfallRow | undefined {
  return index === undefined ? undefined : view.rows[index];
}

function rowName(row: WaterfallRow, format: (milliseconds: number) => string): string {
  const span = row.span;
  const words = [span.label, "starts at " + format(span.startMs), "lasts " + format(span.durationMs)];
  // "ok" is the absence of a problem, so the only statuses worth saying out loud
  // are the two that are one; the bar still carries data-status.
  if (span.status !== undefined && span.status !== "ok") {
    words.push(span.status);
  }
  return words.join(", ");
}

export const waterfallChartPrimitive = definePrimitive<
  PrimitiveWaterfallChartOptions,
  PrimitiveWaterfallChartState,
  PrimitiveWaterfallChartApi
>({
  name: "waterfall-chart",
  defaults: {
    spans: [],
    defaultExpanded: [],
    label: "Spans",
    emptyLabel: "No spans",
    maxTicks: 5,
  },
  options: {
    spans: "list",
    selectedId: "id",
    defaultSelectedId: "id",
    onSelect: "callback",
    expanded: "list",
    defaultExpanded: "list",
    onExpandedChange: "callback",
    label: "string",
    emptyLabel: "string",
    maxTicks: "number",
    format: "callback",
    roving: "value",
    inputFromToggle: "callback",
  },
  controlled: ["selectedId", "expanded"],
  state: (options) => ({
    selectedId: options.selectedId ?? options.defaultSelectedId,
    // Creation-time copy: the uncontrolled half is written by toggle(), never by
    // `sync`, and a later defaultExpanded change must not reset the user's work.
    expanded: [...(options.expanded ?? options.defaultExpanded ?? [])],
  }),
  api: ({ get, set, options, emit }) => {
    let apiObj: PrimitiveWaterfallChartApi | undefined;
    const roving = (): PrimitiveWaterfallChartRoving =>
      waterfallChartRovingFor(options(), apiObj as object);

    const focus = (id: string): void => {
      roving().focus(id);
    };

    const setExpanded = (id: string, expand: boolean): void => {
      const current = get().expanded;
      const next = expand
        ? current.includes(id)
          ? [...current]
          : [...current, id]
        : current.filter((entry) => entry !== id);
      const unchanged =
        next.length === current.length && next.every((entry) => current.includes(entry));
      if (unchanged) {
        return;
      }
      // A controlled `expanded` is latched by the kernel: the write is refused
      // and the host's next prop is the only thing that moves the chart.
      set({ expanded: next });
      emit("onExpandedChange", [...next]);
    };

    const select = (id: string): void => {
      if (get().selectedId === id) {
        return;
      }
      set({ selectedId: id });
      emit("onSelect", id);
    };

    const toggle = (id: string): void => {
      const view = viewOf(options(), get().expanded, get().selectedId);
      const row = view.rows.find((entry) => entry.span.id === id);
      if (row === undefined || !row.branch) {
        return;
      }
      setExpanded(id, !row.expanded);
    };

    apiObj = {
      attach(element) {
        roving().attach(element);
      },
      sync() {
        roving().sync();
      },
      visibleIds() {
        return viewOf(options(), get().expanded, get().selectedId).rows.map((row) => row.span.id);
      },
      expandedIds() {
        return [...get().expanded];
      },
      get selectedId() {
        return get().selectedId;
      },
      toggle,
      select,
      focus,
      // Left/Right are the tree's keys, not a grid movement, so they never reach
      // the engine; the engine's own Up/Down/Home/End are left alone. A key
      // pressed on the toggle is the button's, not the row's: Enter there would
      // otherwise both expand the branch and select the span.
      keyDown(input) {
        const stroke = inputKeyStroke(input);
        if (stroke === undefined) {
          return;
        }
        const key = stroke.key;
        if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Enter") {
          return;
        }
        if (waterfallChartToggleProbe(options(), input)) {
          return;
        }
        const id = roving().focusedRowId();
        if (id === undefined) {
          return;
        }
        preventInputDefault(input);
        if (key === "Enter") {
          select(id);
          return;
        }
        if (key === "ArrowLeft") {
          setExpanded(id, false);
          return;
        }
        setExpanded(id, true);
      },
    };
    return apiObj;
  },
  slots: (state, options) => {
    const view = viewOf(options, state.expanded, state.selectedId);
    const format = options.format ?? waterfallFormat;
    const label = options.label ?? "Spans";
    const emptyLabel = options.emptyLabel ?? "No spans";
    const selectedId = state.selectedId;
    const rowCount = view.rows.length;

    const rootState = (): Record<string, unknown> => ({
      count: rowCount,
      selectedId,
      expanded: state.expanded,
    });

    const rootAttrs = (): Record<string, AttrValue> => ({
      role: "list",
      "aria-label": label === "" ? undefined : label,
      "data-part": "waterfall-chart",
      "data-slot": "waterfall",
      "data-empty": flag(rowCount === 0),
    });

    const rowAttrs = (row: WaterfallRow): Record<string, AttrValue> => {
      const span = row.span;
      const placement = waterfallPlacement(span, view.range);
      const chosen = span.id === selectedId;
      return {
        role: "listitem",
        "data-part": "row",
        "data-slot": "waterfall-row",
        "data-id": span.id,
        "data-level": row.level,
        "data-branch": flag(row.branch),
        "data-expanded": flag(row.expanded),
        "data-selected": flag(chosen),
        "data-status": span.status,
        "aria-level": row.level,
        "aria-selected": chosen ? "true" : undefined,
        "aria-label": rowName(row, format),
        // The depth, the bar's start and its width are custom properties, so the
        // stylesheet owns every pixel and no layout runs here.
        style:
          "--waterfall-level: " +
          row.level +
          "; --waterfall-start: " +
          placement.start +
          "%; --waterfall-size: " +
          placement.size +
          "%",
      };
    };

    const rowState = (row: WaterfallRow): Record<string, unknown> => ({
      id: row.span.id,
      label: row.span.label,
      level: row.level,
      branch: row.branch,
      expanded: row.expanded,
      selected: row.span.id === selectedId,
      status: row.span.status,
    });

    const tickAt = (index: number | undefined) =>
      index === undefined ? undefined : view.ticks[index];

    return {
      root: {
        tag: "div",
        role: "list",
        selects: (current, currentOptions) => [
          current.expanded,
          current.selectedId,
          currentOptions.spans,
          currentOptions.label,
        ],
        state: rootState,
        attrs: rootAttrs,
        bind: bindWaterfallChartRoot,
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            ctx.api.keyDown(event);
          },
        }),
      },
      // The component's own name for the same element, kept so the exported
      // `WaterfallChartSurface` still resolves to a real part.
      "waterfall-chart": {
        tag: "div",
        role: "list",
        state: rootState,
        attrs: rootAttrs,
      },
      mark: {
        tag: "span",
        when: () => view.selectedRow !== undefined,
        state: () => {
          const row = view.selectedRow;
          return row === undefined
            ? {}
            : {
                label: format(row.span.startMs),
                position: waterfallPercentAt(row.span.startMs, view.range),
              };
        },
        attrs: (): Record<string, AttrValue> => {
          const row = view.selectedRow;
          return row === undefined
            ? {}
            : {
                "data-part": "mark",
                "data-slot": "waterfall-mark",
                style:
                  "--waterfall-mark: " +
                  waterfallPercentAt(row.span.startMs, view.range) +
                  "%",
              };
        },
      },
      axis: {
        tag: "div",
        state: () => ({ tickCount: view.ticks.length }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "axis",
          "data-slot": "waterfall-axis",
          "aria-hidden": "true",
        }),
      },
      tick: {
        tag: "span",
        when: (_current, _options, address) => tickAt(address.index) !== undefined,
        state: (_current, _options, address) => {
          const tick = tickAt(address.index);
          return tick === undefined
            ? {}
            : { time: tick.time, label: tick.label, position: tick.position };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const tick = tickAt(address.index);
          return tick === undefined
            ? {}
            : {
                "data-part": "tick",
                "data-slot": "waterfall-tick",
                style: "--waterfall-tick: " + tick.position + "%",
              };
        },
      },
      "header-row": {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "header-row",
          "data-slot": "waterfall-header-row",
          // The axis is the same information the rows already spell out, and a
          // tick is a line of text with no target: hiding the row keeps the
          // list's accessibility tree to its items.
          "aria-hidden": "true",
        }),
      },
      "column-header": {
        tag: "div",
        state: (_current, _options, address) => ({
          label: address.index === 0 ? label : "",
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "column-header",
          "data-slot": "waterfall-column-header",
        }),
      },
      row: {
        tag: "div",
        role: "listitem",
        selects: (current, currentOptions, address) => [
          current.expanded,
          current.selectedId,
          currentOptions.spans,
          address.index,
        ],
        when: (_current, _options, address) => rowAt(view, address.index) !== undefined,
        state: (_current, _options, address) => {
          const row = rowAt(view, address.index);
          return row === undefined ? {} : rowState(row);
        },
        attrs: (_current, _options, address) => {
          const row = rowAt(view, address.index);
          return row === undefined ? {} : rowAttrs(row);
        },
        on: (_current, _options, ctx, address) => {
          const row = rowAt(view, address.index);
          if (row === undefined) {
            return {};
          }
          return {
            click: () => {
              ctx.api.focus(row.span.id);
              ctx.api.select(row.span.id);
            },
          };
        },
      },
      "row-header": {
        tag: "div",
        when: (_current, _options, address) => rowAt(view, address.index) !== undefined,
        state: (_current, _options, address) => {
          const row = rowAt(view, address.index);
          return row === undefined ? {} : { branch: row.branch };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const row = rowAt(view, address.index);
          return row === undefined
            ? {}
            : {
                "data-part": "row-header",
                "data-slot": "waterfall-row-header",
                // The stylesheet offsets a leaf's label by the width of the
                // toggle it does not have, which is what aligns the two kinds of
                // row; it reads that from this attribute.
                "data-branch": flag(row.branch),
              };
        },
      },
      indicator: {
        tag: "button",
        when: (_current, _options, address) => rowAt(view, address.index)?.branch === true,
        state: (_current, _options, address) => {
          const row = rowAt(view, address.index);
          if (row === undefined) {
            return {};
          }
          return {
            expanded: row.expanded,
            label: row.expanded ? "Collapse" : "Expand",
            icon: chevron(),
          };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const row = rowAt(view, address.index);
          if (row === undefined) {
            return {};
          }
          return {
            type: "button",
            "aria-label": row.expanded ? "Collapse" : "Expand",
            "aria-expanded": row.expanded ? "true" : "false",
            // The row is the tab stop: a tabbable button per branch would
            // multiply the stops the roving pattern exists to remove.
            tabindex: -1,
            "data-part": "indicator",
            "data-slot": "waterfall-indicator",
            "data-expanded": flag(row.expanded),
            "data-toggle": "",
          };
        },
        on: (_current, _options, ctx, address) => {
          const row = rowAt(view, address.index);
          if (row === undefined) {
            return {};
          }
          return {
            click: (event) => {
              event.stopPropagation();
              ctx.api.toggle(row.span.id);
            },
          };
        },
      },
      label: {
        tag: "span",
        when: (_current, _options, address) => rowAt(view, address.index) !== undefined,
        state: (_current, _options, address) => {
          const row = rowAt(view, address.index);
          return row === undefined ? {} : { label: row.span.label };
        },
        attrs: (): Record<string, AttrValue> => ({ "data-part": "label" }),
      },
      cell: {
        tag: "span",
        when: (_current, _options, address) => rowAt(view, address.index) !== undefined,
        state: (_current, _options, address) => {
          const row = rowAt(view, address.index);
          return row === undefined ? {} : { label: format(row.span.durationMs) };
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "cell",
          "data-slot": "waterfall-cell",
        }),
      },
      bar: {
        tag: "span",
        when: (_current, _options, address) => rowAt(view, address.index) !== undefined,
        state: (_current, _options, address) => {
          const row = rowAt(view, address.index);
          if (row === undefined) {
            return {};
          }
          const placement = waterfallPlacement(row.span, view.range);
          return { start: placement.start, size: placement.size };
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "bar",
          "data-slot": "waterfall-bar",
          "aria-hidden": "true",
        }),
      },
      empty: {
        tag: "div",
        role: "listitem",
        when: () => rowCount === 0,
        state: () => ({ label: emptyLabel }),
        attrs: (): Record<string, AttrValue> => ({
          role: "listitem",
          "data-part": "empty",
          "data-empty": "",
        }),
      },
    };
  },
});
