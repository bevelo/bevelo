// <ui-checkbox> — strict custom element. The indicator is a property-only
// channel: a description list assigned to `element.indicator` renders as the
// mark; authored light-DOM children are the mark when no indicator is given.
//
// @experimental — the distribution's shape may change in any minor release.

import { checkboxPrimitive } from "@ui-kit/core/primitives/checkbox";
import type { Child } from "@ui-kit/core";
import { defineStrictElement } from "../strict/element";

export const UiCheckboxElement = defineStrictElement(checkboxPrimitive, {
  tag: "ui-checkbox",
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
    onChange: "ui-change",
  },
  compose: ({ part, slot, instance, options }) => {
    const state = instance.get() as { asButton?: boolean; labelled?: boolean };
    const label = typeof options.label === "string" ? options.label : "";
    const indicator = options.indicator as readonly Child[] | undefined;
    const mark = Array.isArray(indicator)
      ? [...indicator]
      : slot.length > 0
        ? [...slot]
        : [];
    const markElement = part("indicator", mark);
    const control = state.asButton === true
      ? part("control", [markElement])
      : part("root", [part("input"), markElement]);
    if (state.labelled !== true) return [control];
    return [part("label", [control, part("label-text", [label])])];
  },
});
