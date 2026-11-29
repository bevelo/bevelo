// The composition surface for `ToggleGroup`, on the headless primitive.
//
// `ToggleGroupRoot` creates the instance and publishes it; every part reads it
// from context. The group is a div, each toggle is a button, and an item's icon
// is a span. A repeated toggle names its position with `index`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { ReactNode } from "react";
import { toggleGroupPrimitive } from "@ui-kit/core/primitives/toggle-group";
import { createParts } from "./headless";

const parts = createParts(toggleGroupPrimitive, {
  root: "div",
  group: "div",
  toggle: "button",
  icon: "span",
});

/** Props for the composition root: the component's props, plus children. */
export interface ToggleGroupRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

export const ToggleGroupRoot = parts.Root;
export const ToggleGroupGroup = parts.Group;
export const ToggleGroupToggle = parts.Toggle;
export const ToggleGroupIcon = parts.Icon;
