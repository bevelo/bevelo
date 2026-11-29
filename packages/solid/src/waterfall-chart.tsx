// A waterfall chart on Solid's headless path.
//
// The primitive owns the geometry, the visible rows, the selection/expansion pair
// and the keyboard contract. Solid owns every element. Two seams stay here
// because they need a live node: the root ref hands the primitive the chart root so
// its roving-tabindex engine can manage the tab stop (`attach`), and an effect
// re-scans the rows after every change (`sync`). Solid does not call a ref with
// null on dispose, so the cleanup releases the engine explicitly.
//
// The markup is the view-based component's, element for element: the header row
// holds the label column and the axis, the axis holds the ticks and the selected
// span's mark, and each row holds the row header (toggle + label), the duration
// cell and the bar.
//
// @stable — follows semver.

import { For, createEffect, createMemo, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { Child, Description } from "@ui-kit/core";
import { waterfallChartPrimitive } from "@ui-kit/core/primitives/waterfall-chart";
import { createWaterfallChartRoving, inputTargetWithin } from "@ui-kit/dom";
import type {
  PrimitiveWaterfallChartApi,
  WaterfallSpan,
} from "@ui-kit/core/primitives/waterfall-chart";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes } from "./headless-props";

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_SPANS: readonly never[] = [];

export type WaterfallChartProps = {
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
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The root element. */
  ref?: HTMLElement | ((element: HTMLElement) => void);
  /** Receives the component's api (`toggle`, `select`, `visibleIds`, ...) while mounted. */
  controller?: Controller<PrimitiveWaterfallChartApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type WaterfallChartHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "spans",
  "selectedId",
  "defaultSelectedId",
  "onSelect",
  "expanded",
  "defaultExpanded",
  "onExpandedChange",
  "label",
  "emptyLabel",
  "maxTicks",
  "format",
  "render",
  "ref",
  "controller",
] as const;

/** One callback ref for several: functions are called, boxes are written. */
function chainRefs(refs: readonly unknown[]): (value: unknown) => void {
  return (value) => {
    for (const ref of refs) {
      if (ref === null || ref === undefined) {
        continue;
      }
      if (typeof ref === "function") {
        (ref as (node: unknown) => void)(value);
        continue;
      }
      if (typeof ref === "object") {
        (ref as { current?: unknown }).current = value;
      }
    }
  };
}

/** One row: the row header (toggle + label), the cell and the bar. */
function WaterfallChartRowNode(props: {
  readonly handle: WaterfallChartHandle;
  readonly index: number;
}): JSX.Element {
  const handle = props.handle;
  const address = { index: props.index };

  const indicator = usePart(
    handle,
    "indicator",
    () => ({
      // The chevron is the component's own content; the primitive publishes the
      // description so the adapter does not re-draw it and drift.
      children: (state: { icon: Description }) => descriptionNodes([state.icon as Child]),
    }),
    undefined,
    address,
  );
  const label = usePart(
    handle,
    "label",
    () => ({ children: (state: { label: string }) => state.label }),
    undefined,
    address,
  );
  const rowHeader = usePart(
    handle,
    "row-header",
    () => ({ children: [indicator, label] }),
    undefined,
    address,
  );
  const cell = usePart(
    handle,
    "cell",
    () => ({ children: (state: { label: string }) => state.label }),
    undefined,
    address,
  );
  const bar = usePart(handle, "bar", {}, undefined, address);

  return usePart(
    handle,
    "row",
    () => ({ children: [rowHeader, cell, bar] }),
    undefined,
    address,
  );
}

/** One axis tick. */
function WaterfallChartTickNode(props: {
  readonly handle: WaterfallChartHandle;
  readonly index: number;
}): JSX.Element {
  return usePart(
    props.handle,
    "tick",
    () => ({ children: (state: { label: string }) => state.label }),
    undefined,
    { index: props.index },
  );
}

export function WaterfallChart(props: WaterfallChartProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const roving = createWaterfallChartRoving();
  const handle = usePrimitive(waterfallChartPrimitive, () => ({
    spans: local.spans ?? EMPTY_SPANS,
    ...(local.selectedId === undefined ? {} : { selectedId: local.selectedId }),
    ...(local.defaultSelectedId === undefined
      ? {}
      : { defaultSelectedId: local.defaultSelectedId }),
    ...(local.onSelect === undefined ? {} : { onSelect: local.onSelect }),
    ...(local.expanded === undefined ? {} : { expanded: local.expanded }),
    ...(local.defaultExpanded === undefined ? {} : { defaultExpanded: local.defaultExpanded }),
    ...(local.onExpandedChange === undefined
      ? {}
      : { onExpandedChange: local.onExpandedChange }),
    label: local.label ?? "Spans",
    emptyLabel: local.emptyLabel ?? "No spans",
    maxTicks: local.maxTicks ?? 5,
    ...(local.format === undefined ? {} : { format: local.format }),
    roving,
    inputFromToggle: (input: unknown) => inputTargetWithin(input, "[data-toggle]"),
  }));
  const api = handle.api;
  useControllerAttach(local.controller, api);

  // The chart root the roving engine manages. Solid calls the ref once, so the
  // cleanup is what destroys the engine.
  const attach = (value: unknown): void => {
    api.attach(value instanceof HTMLElement ? value : null);
  };
  onCleanup(() => {
    api.attach(null);
  });
  const rootRef = chainRefs([attach, local.ref]);

  // After every change the rows may have moved: the engine re-scans them and
  // re-establishes exactly one tab stop.
  createEffect(() => {
    handle.revision();
    api.sync();
  });

  const ids = createMemo(() => {
    handle.revision();
    return api.visibleIds();
  });

  const tickIndexes = createMemo(() => {
    handle.revision();
    const count = Number(handle.part("axis")?.state["tickCount"] ?? 0);
    return Array.from({ length: count }, (_unused, index) => index);
  });

  const mark = usePart(
    handle,
    "mark",
    () => ({ children: (state: { label: string }) => state.label }),
  );
  const axis = usePart(
    handle,
    "axis",
    () => ({
      children: [
        <For each={tickIndexes()}>
          {(index) => (
            <WaterfallChartTickNode
              handle={handle as WaterfallChartHandle}
              index={index}
            />
          )}
        </For>,
        mark,
      ],
    }),
  );
  const labelHeader = usePart(
    handle,
    "column-header",
    () => ({ children: (state: { label: string }) => state.label }),
    undefined,
    { index: 0 },
  );
  const axisHeader = usePart(
    handle,
    "column-header",
    () => ({ children: axis }),
    undefined,
    { index: 1 },
  );
  const header = usePart(handle, "header-row", () => ({
    children: [labelHeader, axisHeader],
  }));
  const empty = usePart(
    handle,
    "empty",
    () => ({
      children: (state: { label: string }) => <span role="status">{state.label}</span>,
    }),
  );

  return usePart(
    handle,
    "root",
    () => ({
      ...element,
      ref: rootRef,
      children: [
        header,
        <For each={ids()}>
          {(_id, position) => (
            <WaterfallChartRowNode
              handle={handle as WaterfallChartHandle}
              index={position()}
            />
          )}
        </For>,
        empty,
      ],
    }),
    local.render,
  );
}

/** A controller for a `WaterfallChart`: its api, once the chart is mounted. */
export function createWaterfallChartController(): Controller<PrimitiveWaterfallChartApi> {
  return createController<PrimitiveWaterfallChartApi>();
}
