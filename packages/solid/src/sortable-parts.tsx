// The composition surface for `Sortable` on Solid, built on the strict
// composition. `SortableRootPart` publishes
// the strict instance, `SortableInstructionsPart` reads it from context. Rows are
// composed with the strict item part (see `sortable-strict`).
//
// @experimental — may change in any minor release.

import type { JSX } from "solid-js";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
} from "./sortable-strict";

/** Props for the composition root: the strict root's props, plus children. */
export type SortableRootPartProps = {
  readonly [key: string]: unknown;
  readonly children?: JSX.Element;
};

export const SortableRootPart = SortableStrictRoot;
export const SortableInstructionsPart = SortableStrictInstructions;
