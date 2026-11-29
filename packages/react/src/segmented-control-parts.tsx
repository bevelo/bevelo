// The composition surface for `SegmentedControl`, on the headless primitive.
//
// `SegmentedControlRoot` creates the instance and publishes it; every part reads
// it from context. The tags are the component's own: the group is a div and each
// segment is a button. A repeated segment names its position with `index`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { ReactNode } from "react";
import { segmentedControlPrimitive } from "@ui-kit/core/primitives/segmented-control";
import { createParts } from "./headless";

const parts = createParts(segmentedControlPrimitive, {
  root: "div",
  control: "div",
  "control-item": "button",
});

/** Props for the composition root: the component's props, plus children. */
export interface SegmentedControlRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

export const SegmentedControlRoot = parts.Root;
export const SegmentedControlControl = parts.Control;
export const SegmentedControlControlItem = parts.ControlItem;
