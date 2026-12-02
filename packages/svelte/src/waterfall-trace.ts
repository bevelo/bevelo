// The context a trace waterfall hands its compound parts: the time range, the
// spans by value, the expanded and selected spans, and the two actions a press
// takes. `Waterfall` sets it; each part reads it.
//
// Internal: the parts and the root share it; the package root does not export it.

import { getContext, setContext } from "svelte";
import type { WaterfallDataItem } from "@bevelo/core";

export interface WaterfallTraceContext {
  readonly range: readonly [number, number];
  readonly spans: ReadonlyMap<string, WaterfallDataItem>;
  readonly expanded: ReadonlySet<string>;
  readonly value: string | undefined;
  toggle(value: string): void;
  select(value: string): void;
}

const TRACE = Symbol("waterfall.trace");
const ROW = Symbol("waterfall.row");

export const FALLBACK_RANGE: readonly [number, number] = [0, 100];

export function setWaterfallTrace(context: WaterfallTraceContext): void {
  setContext(TRACE, context);
}

export function waterfallTrace(): WaterfallTraceContext | undefined {
  return getContext<WaterfallTraceContext | undefined>(TRACE);
}

/** The row's value, read through a getter so a changed `value` prop reaches its parts. */
export function setWaterfallRow(row: { readonly value: string }): void {
  setContext(ROW, row);
}

export function waterfallRow(): { readonly value: string } | undefined {
  return getContext<{ readonly value: string } | undefined>(ROW);
}
