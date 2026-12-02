// The composition surface for `ToggleGroup` on Solid, on the headless primitive.
// `ToggleGroupRootPart` creates the instance and publishes it; every part reads it
// from context. A repeated toggle names its position with `index`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { toggleGroupPrimitive } from "@bevelo/core/primitives/toggle-group";
import { createParts } from "./headless";

const parts = createParts(toggleGroupPrimitive, {
  root: "div",
  group: "div",
  toggle: "button",
  icon: "span",
});

/** Props for the composition root: the component's props, plus children. */
export type ToggleGroupRootPartProps = {
  readonly [key: string]: unknown;
  readonly children?: JSX.Element;
};

export const ToggleGroupRootPart = parts.Root;
export const ToggleGroupGroupPart = parts.Group;
export const ToggleGroupTogglePart = parts.Toggle;
export const ToggleGroupIconPart = parts.Icon;
