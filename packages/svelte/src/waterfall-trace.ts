// The context a trace waterfall hands its compound parts: the time range, the
// spans by value, the expanded and selected spans, and the two actions a press
// takes. `Waterfall` sets it; each part reads it.
//
// Internal: the parts and the root share it; the package root does not export it.

import type { WaterfallDataItem } from "@bevelo/core";
import { createContextScope } from "./headless.svelte.js";

export interface WaterfallTraceContext {
  readonly range: readonly [number, number];
  readonly spans: ReadonlyMap<string, WaterfallDataItem>;
  readonly expanded: ReadonlySet<string>;
  readonly value: string | undefined;
  toggle(value: string): void;
  select(value: string): void;
}

export const FALLBACK_RANGE: readonly [number, number] = [0, 100];

export const [setWaterfallTrace, waterfallTrace] =
  createContextScope<WaterfallTraceContext>("waterfall.trace");

/** The row's value, read through a getter so a changed `value` prop reaches its parts. */
export const [setWaterfallRow, waterfallRow] =
  createContextScope<{ readonly value: string }>("waterfall.row");
