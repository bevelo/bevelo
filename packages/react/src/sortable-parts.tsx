// The composition surface for `Sortable`: the strict composition is the surface
// now, and these are the production names for it. `SortableRoot` publishes the
// strict instance, `SortableInstructions` reads it from context. Rows are composed
// with the strict item part (see `sortable-strict`).
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

import type { ReactNode } from "react";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
} from "./sortable-strict";

/** Props for the composition root: the strict root's props, plus children. */
export interface SortableRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

export const SortableRoot = SortableStrictRoot;
export const SortableInstructions = SortableStrictInstructions;
