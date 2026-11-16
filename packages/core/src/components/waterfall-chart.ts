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

import { defineComponent, prop } from "../component";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus } from "../engines/roving";
import { formatNumber, roundNumber } from "../foundation/number";
import type { Child, Description } from "../render";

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

export const waterfallChart = defineComponent({
  name: "waterfall-chart",
  props: {
    /** The spans, in the order the rows render: a pre-order trace. */
    spans: prop.list<WaterfallSpan>([]),
    /** The host's selected span id. A present value makes selection controlled. */
    selectedId: prop.data<string>(),
    /** What is selected when the host does not control it. */
    defaultSelectedId: prop.data<string>(),
    /** Reports the span a press or Enter chose. */
    onSelect: prop.fn<(id: string) => void>(),
    /** The host's expanded span ids. A present value makes expansion controlled. */
    expanded: prop.data<readonly string[]>(),
    /** What is expanded when the host does not control it. */
    defaultExpanded: prop.list<string>([]),
    /** Reports the next expanded ids; the host owns what follows. */
    onExpandedChange: prop.fn<(ids: string[]) => void>(),
    /** Accessible name of the list, and the header above the label column. */
    label: prop.text("Spans"),
    /** Text of the row shown when there are no spans. */
    emptyLabel: prop.text("No spans"),
    /** The most ticks the axis shows. Ticks fall on round times, so it may show fewer. */
    maxTicks: prop.number(5),
    /** How a time in milliseconds reads, on the axis and in a row's accessible name. */
    format: prop.fn<(milliseconds: number) => string>(),
  },
  setup({ props, signal }) {
    // The uncontrolled halves. Written only while the host passes no controlled
    // prop, so a controlled chart never renders a value the host did not hand
    // over; the callback fires on both paths, so a host can switch to controlling
    // the chart without losing an interaction.
    const ownSelection = signal<string | undefined>(props.peek().defaultSelectedId);
    const ownExpanded = signal<readonly string[]>(props.peek().defaultExpanded);

    let root: HTMLElement | undefined;
    let engine: RovingFocus | undefined;

    const selection = (): string | undefined => props.peek().selectedId ?? ownSelection();
    const expansion = (): readonly string[] => props.peek().expanded ?? ownExpanded();
    const expandedSet = (): ReadonlySet<string> => new Set(expansion());

    const rowElements = (): HTMLElement[] => {
      if (root === undefined) {
        return [];
      }
      return [...root.querySelectorAll<HTMLElement>('[data-slot="waterfall-row"]')];
    };

    const rowElement = (id: string): HTMLElement | undefined =>
      rowElements().find((element) => element.getAttribute("data-id") === id);

    // The row the keyboard is on. Focus may sit on a row or on the toggle inside
    // it, so the row is the nearest ancestor, not the active element itself.
    const focusedRowId = (): string | undefined => {
      const active = document.activeElement;
      if (root === undefined || !(active instanceof Element) || !root.contains(active)) {
        return undefined;
      }
      const row = active.closest('[data-slot="waterfall-row"]');
      return row?.getAttribute("data-id") ?? undefined;
    };

    const focusRow = (id: string): void => {
      rowElement(id)?.focus();
    };

    // The engine owns the tab stop, so the view never renders tabindex on a row:
    // a rendered tabindex would fight the engine on the next patch. The ref on
    // the root is a new function per render, which is how the engine is told the
    // rows changed (render.ts calls a changed ref again after the patch).
    const syncRoving = (): void => {
      if (root === undefined) {
        return;
      }
      if (engine === undefined) {
        engine = createRovingFocus(root, {
          orientation: "vertical",
          itemSelector: '[data-slot="waterfall-row"]',
        });
        return;
      }
      engine.refresh();
    };

    const setExpanded = (id: string, expand: boolean): void => {
      const current = expansion();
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
      if (props.peek().expanded === undefined) {
        ownExpanded.set(next);
      }
      props.peek().onExpandedChange?.([...next]);
    };

    const choose = (id: string): void => {
      if (selection() === id) {
        return;
      }
      if (props.peek().selectedId === undefined) {
        ownSelection.set(id);
      }
      props.peek().onSelect?.(id);
    };

    const toggle = (id: string): void => {
      const row = visibleWaterfallRows(props.peek().spans, expansion()).find(
        (entry) => entry.span.id === id,
      );
      if (row === undefined || !row.branch) {
        return;
      }
      setExpanded(id, !row.expanded);
    };

    // Left/Right are the tree's keys, not a grid movement, so they never reach
    // the engine; the engine's own Up/Down/Home/End are left alone. A key pressed
    // on the toggle is the button's, not the row's: Enter there would otherwise
    // both expand the branch and select the span.
    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent)) {
        return;
      }
      const key = event.key;
      if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Enter") {
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest("[data-toggle]") !== null) {
        return;
      }
      const id = focusedRowId();
      if (id === undefined) {
        return;
      }
      event.preventDefault();
      if (key === "Enter") {
        choose(id);
        return;
      }
      if (key === "ArrowLeft") {
        setExpanded(id, false);
        return;
      }
      setExpanded(id, true);
    };

    return {
      api: {
        /** The ids the chart renders, in row order. */
        visibleIds(): string[] {
          return visibleWaterfallRows(props.peek().spans, expansion()).map(
            (row) => row.span.id,
          );
        },
        /** The ids the chart is expanded on as it renders them. */
        expandedIds(): string[] {
          return [...expandedSet()];
        },
        /** The selected span id, controlled or not. */
        get selectedId(): string | undefined {
          return selection();
        },
        /** Expands or collapses a branch, exactly as its toggle would. */
        toggle(id: string): void {
          toggle(id);
        },
        /** Selects a span, exactly as a press on its row would. */
        select(id: string): void {
          choose(id);
        },
      },
      mount(element) {
        root = element;
        syncRoving();
        return () => {
          engine?.destroy();
          engine = undefined;
          root = undefined;
        };
      },
      view() {
        const p = props();
        const format = p.format ?? waterfallFormat;
        const open = expandedSet();
        const selected = selection();
        const rows = visibleWaterfallRows(p.spans, expansion());
        const range = waterfallRange(p.spans);
        const selectedRow =
          selected === undefined ? undefined : rows.find((row) => row.span.id === selected);

        const rowName = (row: WaterfallRow): string => {
          const span = row.span;
          const words = [
            span.label,
            "starts at " + format(span.startMs),
            "lasts " + format(span.durationMs),
          ];
          // "ok" is the absence of a problem, so the only statuses worth saying
          // out loud are the two that are one; the bar still carries data-status.
          if (span.status !== undefined && span.status !== "ok") {
            words.push(span.status);
          }
          return words.join(", ");
        };

        // The selected span's start, drawn down every row. It lives inside the
        // axis so that its percentage is a share of the bar column: the same
        // coordinate space the ticks and the bars use.
        const mark: Child =
          selectedRow === undefined
            ? null
            : {
                tag: "span",
                attrs: {
                  "data-part": "mark",
                  "data-slot": "waterfall-mark",
                  style:
                    "--waterfall-mark: " +
                    waterfallPercentAt(selectedRow.span.startMs, range) +
                    "%",
                },
                children: [format(selectedRow.span.startMs)],
              };

        const axis: Description = {
          tag: "div",
          attrs: {
            "data-part": "axis",
            "data-slot": "waterfall-axis",
            "aria-hidden": "true",
          },
          children: [
            ...waterfallTicks(range, p.maxTicks, format).map<Child>((tick) => ({
              tag: "span",
              key: tick.time,
              attrs: {
                "data-part": "tick",
                "data-slot": "waterfall-tick",
                style: "--waterfall-tick: " + tick.position + "%",
              },
              children: [tick.label],
            })),
            mark,
          ],
        };

        const header: Description = {
          tag: "div",
          attrs: {
            "data-part": "header-row",
            "data-slot": "waterfall-header-row",
            // The axis is the same information the rows already spell out, and a
            // tick is a line of text with no target: hiding the row keeps the
            // list's accessibility tree to its items.
            "aria-hidden": "true",
          },
          children: [
            {
              tag: "div",
              attrs: { "data-part": "column-header", "data-slot": "waterfall-column-header" },
              children: [p.label],
            },
            {
              tag: "div",
              attrs: { "data-part": "column-header", "data-slot": "waterfall-column-header" },
              children: [axis],
            },
          ],
        };

        const rowNode = (row: WaterfallRow): Description => {
          const span = row.span;
          const placement = waterfallPlacement(span, range);
          const expanded = open.has(span.id) && row.branch;
          const chosen = span.id === selected;
          return {
            tag: "div",
            key: span.id,
            attrs: {
              role: "listitem",
              "data-part": "row",
              "data-slot": "waterfall-row",
              "data-id": span.id,
              "data-level": row.level,
              "data-branch": flag(row.branch),
              "data-expanded": flag(expanded),
              "data-selected": flag(chosen),
              "data-status": span.status,
              "aria-level": row.level,
              "aria-selected": chosen ? "true" : undefined,
              "aria-label": rowName(row),
              // The depth, the bar's start and its width are custom properties,
              // so the stylesheet owns every pixel and no layout runs here.
              style:
                "--waterfall-level: " +
                row.level +
                "; --waterfall-start: " +
                placement.start +
                "%; --waterfall-size: " +
                placement.size +
                "%",
            },
            on: {
              click: () => {
                focusRow(span.id);
                choose(span.id);
              },
            },
            children: [
              {
                tag: "div",
                attrs: {
                  "data-part": "row-header",
                  "data-slot": "waterfall-row-header",
                  // The stylesheet offsets a leaf's label by the width of the
                  // toggle it does not have, which is what aligns the two kinds of
                  // row; it reads that from this attribute.
                  "data-branch": flag(row.branch),
                },
                children: [
                  row.branch
                    ? {
                        tag: "button",
                        attrs: {
                          type: "button",
                          "aria-label": expanded ? "Collapse" : "Expand",
                          "aria-expanded": expanded ? "true" : "false",
                          // The row is the tab stop: a tabbable button per branch
                          // would multiply the stops the roving pattern exists to
                          // remove.
                          tabindex: -1,
                          "data-part": "indicator",
                          "data-slot": "waterfall-indicator",
                          "data-expanded": flag(expanded),
                          "data-toggle": "",
                        },
                        on: {
                          click: (event: Event) => {
                            event.stopPropagation();
                            toggle(span.id);
                          },
                        },
                        children: [chevron()],
                      }
                    : null,
                  {
                    tag: "span",
                    attrs: { "data-part": "label" },
                    children: [span.label],
                  },
                ],
              },
              {
                tag: "span",
                attrs: { "data-part": "cell", "data-slot": "waterfall-cell" },
                children: [format(span.durationMs)],
              },
              {
                tag: "span",
                attrs: {
                  "data-part": "bar",
                  "data-slot": "waterfall-bar",
                  "aria-hidden": "true",
                },
                children: [],
              },
            ],
          };
        };

        const empty: Description = {
          tag: "div",
          attrs: {
            role: "listitem",
            "data-part": "empty",
            "data-empty": "",
          },
          children: [{ tag: "span", attrs: { role: "status" }, children: [p.emptyLabel] }],
        };

        return {
          tag: "div",
          attrs: {
            role: "list",
            "aria-label": p.label === "" ? undefined : p.label,
            "data-part": "waterfall-chart",
            "data-slot": "waterfall",
            "data-empty": flag(rows.length === 0),
          },
          on: { keydown: onKeyDown },
          // A new function per render: the patch calls it again, which is how the
          // engine learns the rows changed without the view tracking a version.
          ref: (element: Element | null) => {
            if (element instanceof HTMLElement) {
              root = element;
              syncRoving();
            }
          },
          children: rows.length === 0 ? [header, empty] : [header, ...rows.map(rowNode)],
        };
      },
    };
  },
});
