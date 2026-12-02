// The composition surface for `WaterfallChart` on Solid, on the headless adapter.
//
// `WaterfallChartRootPart` creates the instance and provides it; each part renders the
// primitive's own attributes onto the host's element through `createParts`. A host
// that wants the kit's whole element uses `WaterfallChart` from its wrapper.
//
// `row`, `row-header`, `indicator`, `label`, `cell` and `bar` are repeated: pass
// `index` to pick the row. `surface` is the component's own name for the root
// element, so `WaterfallChartSurfacePart` renders the same element
// `WaterfallChartRootPart` does.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { waterfallChartPrimitive } from "@bevelo/core/primitives/waterfall-chart";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type WaterfallChartRootPartProps = HeadlessRootPropsOf<typeof waterfallChartPrimitive>;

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
export const WaterfallChartRootPart = parts.Root;

/** The `waterfall-chart` part: the root element under the component's own name. */
export const WaterfallChartSurfacePart = parts.WaterfallChart;

/** The `mark` part: the selected span's start, drawn down every row. */
export const WaterfallChartMarkPart = parts.Mark;

/** The `axis` part. */
export const WaterfallChartAxisPart = parts.Axis;

/** The `tick` part. */
export const WaterfallChartTickPart = parts.Tick;

/** The `header-row` part. */
export const WaterfallChartHeaderRowPart = parts.HeaderRow;

/** The `column-header` part. */
export const WaterfallChartColumnHeaderPart = parts.ColumnHeader;

/** The `row` part. */
export const WaterfallChartRowPart = parts.Row;

/** The `row-header` part. */
export const WaterfallChartRowHeaderPart = parts.RowHeader;

/** The `indicator` part: the branch's collapse/expand toggle. */
export const WaterfallChartIndicatorPart = parts.Indicator;

/** The `label` part. */
export const WaterfallChartLabelPart = parts.Label;

/** The `cell` part. */
export const WaterfallChartCellPart = parts.Cell;

/** The `bar` part. */
export const WaterfallChartBarPart = parts.Bar;

/** The `empty` part. */
export const WaterfallChartEmptyPart = parts.Empty;
