// The composition surface for `SegmentedControl` on Solid, on the headless
// primitive. `SegmentedControlRootPart` creates the instance and publishes it; every
// part reads it from context. A repeated segment names its position with `index`.
//
// @experimental — may change in any minor release.

import type { JSX } from "solid-js";
import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import { createParts } from "./headless";

const parts = createParts(segmentedControlPrimitive, {
  root: "div",
  control: "div",
  "control-item": "button",
  input: "input",
});

/** Props for the composition root: the component's props, plus children. */
export type SegmentedControlRootPartProps = {
  readonly [key: string]: unknown;
  readonly children?: JSX.Element;
};

export const SegmentedControlRootPart = parts.Root;
export const SegmentedControlControlPart = parts.Control;
export const SegmentedControlControlItemPart = parts.ControlItem;
export const SegmentedControlInputPart = parts.Input;
