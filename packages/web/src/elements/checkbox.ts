// <bevelo-checkbox> — strict custom element. Authored light-DOM children are the
// drawn mark inside the indicator part.
//
// @experimental — the distribution's shape may change in any minor release.

import { checkboxPrimitive } from "@bevelo/core/primitives/checkbox";
import { defineStrictElement } from "../strict/element";
import { checkedField } from "../strict/form-value";

export const UiCheckboxElement = defineStrictElement(checkboxPrimitive, {
  tag: "bevelo-checkbox",
  form: checkedField,
  bindings: {
    checked: "boolean",
    defaultChecked: "boolean",
    indeterminate: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    required: "boolean",
    name: "text",
    value: "text",
    label: "text",
    renderAsButton: "boolean",
  },
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slot, instance, options }) => {
    const state = instance.get() as { asButton?: boolean; labelled?: boolean };
    const label = typeof options.label === "string" ? options.label : "";
    const markElement = part("indicator", [...slot]);
    const control = state.asButton === true
      ? part("control", [markElement])
      : part("root", [part("input"), markElement]);
    if (state.labelled !== true) return [control];
    return [part("label", [control, part("label-text", [label])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-checkbox": InstanceType<typeof UiCheckboxElement>;
  }
}
