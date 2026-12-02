// <bevelo-switch> — strict custom element: the thumb and the hidden input are the
// primitive's parts; the host owns the checked value, the element owns the DOM.
//
// @stable — follows semver.

import { switchPrimitive } from "@bevelo/core/primitives/switch";
import { defineStrictElement } from "../strict/element";
import { checkedField } from "../strict/form-value";

export const UiSwitchElement = defineStrictElement(switchPrimitive, {
  tag: "bevelo-switch",
  form: checkedField,
  bindings: {
    checked: "boolean",
    defaultChecked: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    label: "text",
    ariaLabel: "text",
    labelledBy: "text",
    name: "text",
    value: "text",
    // Not a primitive option: the form association reads it for `valueMissing`.
    required: "boolean",
  },
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slot, instance, options }) => {
    const state = instance.get() as { labelled?: boolean };
    const label = typeof options.label === "string" ? options.label : "";
    const control = part("root", [
      part("thumb", slot.length > 0 ? [...slot] : []),
      part("input"),
    ]);
    if (state.labelled !== true) return [control];
    return [part("label", [part("label-text", [label]), control])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-switch": InstanceType<typeof UiSwitchElement>;
  }
}
