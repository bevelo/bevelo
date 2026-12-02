// The composition surface for `WaterfallChart`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per part
// the primitive describes. A host that wants the kit's whole element uses
// `WaterfallChart` from its wrapper; this file is for the host that places the
// pieces itself.
//
// `row`, `row-header`, `indicator`, `label`, `cell` and `bar` are repeated: pass
// `index` to pick the row. A repeated part a collapsed branch does not render
// answers null, so a host can render its own list without knowing which span ids
// are visible. `surface` is the component's own name for the root element, so
// `WaterfallChartSurface` renders the same element `WaterfallChartRoot` does.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { waterfallChartPrimitive } from "@bevelo/core/primitives/waterfall-chart";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type WaterfallChartRootProps = HeadlessRootPropsOf<typeof waterfallChartPrimitive>;

const parts = createParts(waterfallChartPrimitive, {
  root: "div",
  "waterfall-chart": "div",
  mark: "span",
  axis: "div",
  tick: "span",
  "header-row": "div",
  "column-header": "div",
  row: "div",
  "row-header": "div",
  indicator: "button",
  label: "span",
  cell: "span",
  bar: "span",
  empty: "div",
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const WaterfallChartRoot = Object.assign(parts.Root, {
  displayName: "WaterfallChartRoot",
}) as (props: WaterfallChartRootProps) => ReactNode;

/** The `waterfall-chart` part: the root element under the component's own name. */
export const WaterfallChartSurface = parts.WaterfallChart;

/** The `mark` part: the selected span's start, drawn down every row. */
export const WaterfallChartMark = parts.Mark;

/** The `axis` part. */
export const WaterfallChartAxis = parts.Axis;

/** The `tick` part. */
export const WaterfallChartTick = parts.Tick;

/** The `header-row` part. */
export const WaterfallChartHeaderRow = parts.HeaderRow;

/** The `column-header` part. */
export const WaterfallChartColumnHeader = parts.ColumnHeader;

/** The `row` part. */
export const WaterfallChartRow = parts.Row;

/** The `row-header` part. */
export const WaterfallChartRowHeader = parts.RowHeader;

/** The `indicator` part: the branch's collapse/expand toggle. */
export const WaterfallChartIndicator = parts.Indicator;

/** The `label` part. */
export const WaterfallChartLabel = parts.Label;

/** The `cell` part. */
export const WaterfallChartCell = parts.Cell;

/** The `bar` part. */
export const WaterfallChartBar = parts.Bar;

/** The `empty` part. */
export const WaterfallChartEmpty = parts.Empty;
