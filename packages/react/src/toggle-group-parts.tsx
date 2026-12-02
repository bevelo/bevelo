// The composition surface for `ToggleGroup`, on the headless primitive.
//
// `ToggleGroupRootPart` creates the instance and publishes it; every part reads it
// from context. The group is a div, each toggle is a button, and an item's icon
// is a span. A repeated toggle names its position with `index`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { toggleGroupPrimitive } from "@bevelo/core/primitives/toggle-group";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = createParts(toggleGroupPrimitive, {
  root: "div",
  group: "div",
  toggle: "button",
  icon: "span",
});

/** Props for the composition root: the component's props, plus children. */
export type ToggleGroupRootPartProps = HeadlessRootPropsOf<typeof toggleGroupPrimitive>;

export const ToggleGroupRootPart = parts.Root;
export const ToggleGroupGroupPart = parts.Group;
export const ToggleGroupTogglePart = parts.Toggle;
export const ToggleGroupIconPart = parts.Icon;
