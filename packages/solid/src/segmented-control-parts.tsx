// The composition surface for `SegmentedControl` on Solid, on the headless
// primitive. `SegmentedControlRootPart` creates the instance and publishes it; every
// part reads it from context. A repeated segment names its position with `index`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import { createParts } from "./headless";

const parts = createParts(segmentedControlPrimitive, {
  root: "div",
  control: "div",
  "control-item": "button",
});

/** Props for the composition root: the component's props, plus children. */
export type SegmentedControlRootPartProps = {
  readonly [key: string]: unknown;
  readonly children?: JSX.Element;
};

export const SegmentedControlRootPart = parts.Root;
export const SegmentedControlControlPart = parts.Control;
export const SegmentedControlControlItemPart = parts.ControlItem;
