// A waterfall chart on the headless kernel: the spans of one distributed trace,
// each on a shared time axis, indented by depth and openable like a tree.
//
// The geometry is a pure function of the data — `waterfallRange`,
// `waterfallPlacement` and `waterfallTicks` take spans and return percentages and
// labels — so the scale, its rounding and the tick algorithm are testable with
// plain numbers and no DOM. ./waterfall-chart-logic exports the same
// functions; the two copies must stay in step.
//
// A primitive owns no element, so the two DOM halves are explicit seams:
//
//   attach(element)   the adapter hands the primitive the chart root; the
//                     roving-tabindex engine is created on it from then on
//   sync()            the rows changed; re-scan and re-establish the tab stop
//                     (the adapter calls it after every commit)
//
// The roving engine (bound through ../bindings/domain-behavior) owns the tab
// stop, because the tab stop is a property of the container: no row renders
// tabindex, and the engine writes it. This module owns Left /
// Right (collapse / expand) and Enter (select); the engine owns Up / Down / Home
// / End.
//
// Decisions:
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
// and the adapter must not re-derive the description's own markup.
//
// @stable

import {
  bindWaterfallChartRoot,
  waterfallChartRovingFor,
  waterfallChartToggleProbe,
} from "../bindings/domain-behavior";
import { definePrimitive } from "../primitive";
import type { AttrValue, Description } from "../description";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import { attrFlag } from "./internal-attrs";
import {
  visibleWaterfallRows,
  waterfallFormat,
  waterfallPercentAt,
  waterfallPlacement,
  waterfallRange,
  waterfallTickTimes,
  waterfallTicks,
} from "./waterfall-chart-logic";
import type {
  WaterfallRange,
  WaterfallRow,
  WaterfallSpan,
  WaterfallSpanStatus,
  WaterfallTick,
} from "./waterfall-chart-logic";

export {
  visibleWaterfallRows,
  waterfallFormat,
  waterfallPercentAt,
  waterfallPlacement,
  waterfallRange,
  waterfallTickTimes,
  waterfallTicks,
};
export type {
  WaterfallRange,
  WaterfallRow,
  WaterfallSpan,
  WaterfallSpanStatus,
  WaterfallTick,
};

/** State exposed on a visible waterfall indicator part. */
export interface PrimitiveWaterfallChartIndicatorPartState {
  readonly expanded: boolean;
  readonly label: string;
  readonly icon: Description;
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
const viewCache = /* @__PURE__ */ new WeakMap<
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

export const waterfallChartPrimitive = /* @__PURE__ */ definePrimitive<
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
      "data-empty": attrFlag(rowCount === 0),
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
        "data-branch": attrFlag(row.branch),
        "data-expanded": attrFlag(row.expanded),
        "data-selected": attrFlag(chosen),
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
      // A second part name for the same element, so the exported
      // `WaterfallChartSurface` resolves to a real part.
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
                "data-branch": attrFlag(row.branch),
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
            "data-expanded": attrFlag(row.expanded),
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
  agent: {
    actions: {
      toggle: { args: { id: "string" } },
      select: { args: { id: "string" } },
    },
  },
});
