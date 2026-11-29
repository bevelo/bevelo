/**
 * @stable
 */
import { createElement, Fragment, useCallback, useMemo } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { Description } from "@ui-kit/core";
import { waterfallChartPrimitive } from "@ui-kit/core/primitives/waterfall-chart";
import { createWaterfallChartRoving, inputTargetWithin } from "@ui-kit/dom";
import type {
  PrimitiveWaterfallChartApi,
  WaterfallSpan,
} from "@ui-kit/core/primitives/waterfall-chart";
import { descriptionNode } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

// A waterfall chart on the headless path.
//
// The primitive owns the geometry, the visible rows, the selection/expansion
// pair and the keyboard contract. React owns every element. Two seams stay here
// because they need a live node: the root ref hands the primitive the chart root so
// its roving-tabindex engine can manage the tab stop (`attach`), and a layout
// effect re-scans the rows after every commit (`sync`) — the view-based
// component's "a new ref function per render" signal.
//
// The markup is the view-based component's, element for element: the header row
// holds the label column and the axis, the axis holds the ticks and the selected
// span's mark, and each row holds the row header (toggle + label), the duration
// cell and the bar.

export type WaterfallChartProps = {
  /** The spans, in the order the rows render: a pre-order trace. */
  spans?: readonly WaterfallSpan[];
  /** The host's selected span id. A present value makes selection controlled. */
  selectedId?: string | undefined;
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
  className?: string;
  style?: CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** The chart's root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`toggle`, `select`, `visibleIds`, `expandedIds`) while mounted. */
  controller?: Controller<PrimitiveWaterfallChartApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const NO_SPANS: readonly WaterfallSpan[] = Object.freeze([]);

type WaterfallChartHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One row: the row header (toggle + label), the cell and the bar. */
function WaterfallChartRowNode(props: {
  readonly handle: WaterfallChartHandle;
  readonly index: number;
}): ReactNode {
  const handle = props.handle;
  const indicator = usePart<{ expanded: boolean; label: string; icon: Description }>(
    handle,
    "indicator",
    {
      // The chevron is the component's own content. The primitive publishes the
      // description so the adapter does not re-draw it and drift.
      children: (state: { icon: Description }) => descriptionNode(state.icon, 0),
      // The primitive's own handler stops the native event, which is what keeps
      // a browser from also running the row's listener. React dispatches through
      // its own synthetic path, so the native stop alone does not skip the row;
      // stopping the synthetic one does.
      onClick: (event: { stopPropagation(): void }) => {
        event.stopPropagation();
      },
    },
    undefined,
    { index: props.index },
  );
  const label = usePart<{ label: string }>(
    handle,
    "label",
    { children: (state: { label: string }) => state.label },
    undefined,
    { index: props.index },
  );
  const rowHeader = usePart(
    handle,
    "row-header",
    { children: createElement(Fragment, null, indicator, label) },
    undefined,
    { index: props.index },
  );
  const cell = usePart<{ label: string }>(
    handle,
    "cell",
    { children: (state: { label: string }) => state.label },
    undefined,
    { index: props.index },
  );
  const bar = usePart(handle, "bar", {}, undefined, { index: props.index });

  return usePart(
    handle,
    "row",
    { children: createElement(Fragment, null, rowHeader, cell, bar) },
    undefined,
    { index: props.index },
  );
}

/** One axis tick. */
function WaterfallChartTickNode(props: {
  readonly handle: WaterfallChartHandle;
  readonly index: number;
}): ReactNode {
  return usePart<{ label: string }>(
    props.handle,
    "tick",
    { children: (state: { label: string }) => state.label },
    undefined,
    { index: props.index },
  );
}

export function WaterfallChart(props: WaterfallChartProps): ReactNode {
  const {
    spans: _spans,
    selectedId: _selectedId,
    defaultSelectedId: _defaultSelectedId,
    onSelect: _onSelect,
    expanded: _expanded,
    defaultExpanded: _defaultExpanded,
    onExpandedChange: _onExpandedChange,
    label: _label,
    emptyLabel: _emptyLabel,
    maxTicks: _maxTicks,
    format: _format,
    render,
    ref: hostRef,
    controller,
    ...element
  } = props;

  const roving = useMemo(() => createWaterfallChartRoving(), []);
  const handle = usePrimitive(waterfallChartPrimitive, {
    spans: props.spans ?? NO_SPANS,
    ...(props.selectedId === undefined ? {} : { selectedId: props.selectedId }),
    ...(props.defaultSelectedId === undefined ? {} : { defaultSelectedId: props.defaultSelectedId }),
    ...(props.onSelect === undefined ? {} : { onSelect: props.onSelect }),
    ...(props.expanded === undefined ? {} : { expanded: props.expanded }),
    ...(props.defaultExpanded === undefined ? {} : { defaultExpanded: props.defaultExpanded }),
    ...(props.onExpandedChange === undefined
      ? {}
      : { onExpandedChange: props.onExpandedChange }),
    label: props.label ?? "Spans",
    emptyLabel: props.emptyLabel ?? "No spans",
    maxTicks: props.maxTicks ?? 5,
    ...(props.format === undefined ? {} : { format: props.format }),
    roving,
    inputFromToggle: (input: unknown) => inputTargetWithin(input, "[data-toggle]"),
  });
  const api = handle.api;
  useControllerAttach(controller, api);

  const attach = useCallback(
    (node: unknown) => {
      api.attach(node instanceof HTMLElement ? node : null);
    },
    [api],
  );
  const capture = hostRef;
  useIsomorphicLayoutEffect(() => {
    api.sync();
  });

  const ids = api.visibleIds();
  const rows: ReactNode[] = [];
  for (let index = 0; index < ids.length; index += 1) {
    rows.push(
      createElement(WaterfallChartRowNode, {
        key: ids[index] ?? String(index),
        handle: handle as WaterfallChartHandle,
        index,
      }),
    );
  }

  // Ticks are their own small list; the primitive owns how many there are and
  // what each says.
  const tickCount = Number(handle.part("axis")?.state["tickCount"] ?? 0);
  const ticks: ReactNode[] = [];
  for (let index = 0; index < tickCount; index += 1) {
    ticks.push(
      createElement(WaterfallChartTickNode, {
        key: "tick:" + String(index),
        handle: handle as WaterfallChartHandle,
        index,
      }),
    );
  }

  const mark = usePart<{ label: string }>(handle, "mark", {
    children: (state: { label: string }) => state.label,
  });
  const axis = usePart(handle, "axis", {
    children: createElement(Fragment, null, ...ticks, mark),
  });
  const labelHeader = usePart<{ label: string }>(handle, "column-header", {
    children: (state: { label: string }) => state.label,
  }, undefined, { index: 0 });
  const axisHeader = usePart(
    handle,
    "column-header",
    { children: axis },
    undefined,
    { index: 1 },
  );
  const header = usePart(handle, "header-row", {
    children: createElement(Fragment, null, labelHeader, axisHeader),
  });
  const empty = usePart<{ label: string }>(handle, "empty", {
    children: (state: { label: string }) => createElement("span", { role: "status" }, state.label),
  });

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref: mergeRefs(attach, capture),
      children: createElement(Fragment, null, header, ...rows, empty),
    },
    render as never,
  ) as ReactNode;
}

WaterfallChart.displayName = "waterfall-chart";

/** A controller for a `WaterfallChart`: its api, once the chart is mounted. */
export function createWaterfallChartController(): Controller<PrimitiveWaterfallChartApi> {
  return createController<PrimitiveWaterfallChartApi>();
}

export {
  WaterfallChartAxis,
  WaterfallChartBar,
  WaterfallChartCell,
  WaterfallChartColumnHeader,
  WaterfallChartEmpty,
  WaterfallChartHeaderRow,
  WaterfallChartIndicator,
  WaterfallChartLabel,
  WaterfallChartMark,
  WaterfallChartRow,
  WaterfallChartRowHeader,
  WaterfallChartTick,
} from "./waterfall-chart-parts";
export type { WaterfallChartRootProps } from "./waterfall-chart-parts";
