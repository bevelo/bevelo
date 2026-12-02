// The composition surface for `Combobox`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `Combobox` from its wrapper; this file is for the host that places the
// pieces itself.
//
// The exported names are the generated surface's. The tags and the attributes
// come from the primitive's slots, so a part renders the same markup the composed
// wrapper renders for it. `scope` selects the value icon from an item icon and the
// visible label from a group or item label; `index` picks an item.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { comboboxPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ComboboxRootPartProps = HeadlessRootPropsOf<typeof comboboxPrimitive>;

const parts = createParts(comboboxPrimitive, {
  root: "div",
  create: "div",
  icon: "span",
  label: "label",
  indicator: "span",
  status: "div",
  trigger: "button",
  clear: "button",
});

/** The composition root: it creates the instance and renders the root part. */
export const ComboboxRootPart = Object.assign(parts.Root, { displayName: "ComboboxRootPart" });

export const ComboboxCreatePart = parts.Create;
export const ComboboxIconPart = parts.Icon;
export const ComboboxLabelPart = parts.Label;
export const ComboboxIndicatorPart = parts.Indicator;
export const ComboboxStatusPart = parts.Status;
export const ComboboxTriggerPart = parts.Trigger;
export const ComboboxClearPart = parts.Clear;
