// The composition surface for `Sortable` on Solid: the strict composition is the
// surface now, and these are the production names for it. `SortableRoot` publishes
// the strict instance, `SortableInstructions` reads it from context. Rows are
// composed with the strict item part (see `sortable-strict`).
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

import type { JSX } from "solid-js";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
} from "./sortable-strict";

/** Props for the composition root: the strict root's props, plus children. */
export type SortableRootProps = {
  readonly [key: string]: unknown;
  readonly children?: JSX.Element;
};

export const SortableRoot = SortableStrictRoot;
export const SortableInstructions = SortableStrictInstructions;
