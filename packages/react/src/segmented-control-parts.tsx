// The composition surface for `SegmentedControl`, on the headless primitive.
//
// `SegmentedControlRootPart` creates the instance and publishes it; every part reads
// it from context. The tags are the component's own: the group is a div and each
// segment is a button. A repeated segment names its position with `index`.
//
// @experimental — may change in any minor release.

import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = /* @__PURE__ */ createParts(segmentedControlPrimitive, {
  root: "div",
  control: "div",
  "control-item": "button",
  input: "input",
});

/** Props for the composition root: the component's props, plus children. */
export type SegmentedControlRootPartProps = HeadlessRootPropsOf<typeof segmentedControlPrimitive>;

export const SegmentedControlRootPart = parts.Root;
export const SegmentedControlControlPart = parts.Control;
export const SegmentedControlControlItemPart = parts.ControlItem;
export const SegmentedControlInputPart = parts.Input;
