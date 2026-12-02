// The composition surface for `Combobox` on the headless adapter.
//
// `ComboboxRootPart` creates the instance and provides it; each part reads the
// primitive's slot for that name off the same instance, so the markup a part
// renders is the markup the composed wrapper renders for it. `scope` selects the
// value icon from an item icon and the visible label from a group or item label;
// `index` picks an item.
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
export const ComboboxRootPart = parts.Root;

export const ComboboxCreatePart = parts.Create;
export const ComboboxIconPart = parts.Icon;
export const ComboboxLabelPart = parts.Label;
export const ComboboxIndicatorPart = parts.Indicator;
export const ComboboxStatusPart = parts.Status;
export const ComboboxTriggerPart = parts.Trigger;
export const ComboboxClearPart = parts.Clear;
