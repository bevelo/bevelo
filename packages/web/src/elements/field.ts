// <bevelo-field> — strict custom element: label, hint and error captions around
// the host's control (the light-DOM children), the set/whole modes the
// primitive composes.
//
// @experimental — the distribution's shape may change in any minor release.

import { fieldPrimitive } from "@bevelo/core/primitives/field";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

interface FieldState {
  label: string;
  hint: string;
  error: string;
  required?: boolean;
  composed?: boolean;
  set?: boolean;
}

function shown(state: FieldState, text: string): boolean {
  return state.composed === true || text !== "";
}

export const UiFieldElement = defineStrictElement(fieldPrimitive, {
  tag: "bevelo-field",
  bindings: {
    label: "text",
    hint: "text",
    error: "text",
    required: "boolean",
    disabled: "boolean",
    invalid: "boolean",
    valid: "boolean",
    id: "text",
    parts: "boolean",
  },
  events: {},
  compose: ({ part, slot, instance, options }) => {
    const state = instance.get() as unknown as FieldState;
    const labelChildren: Child[] = [state.label];
    if (state.required === true) {
      labelChildren.push({
        tag: "span",
        key: "required",
        attrs: { "aria-hidden": "true", "data-required-marker": "" },
        children: ["*"],
      } as unknown as Child);
    }
    const label = part("label", labelChildren);
    const description = part("description", state.hint === "" ? [] : [state.hint]);
    const error = part("error", state.error === "" ? [] : [state.error]);
    const items = options.items as readonly Child[] | undefined;
    const legend = part("legend", [state.label]);
    const group = part("group", Array.isArray(items) ? [...items] : []);
    const setContent: Child[] = [
      legend,
      group,
      ...(shown(state, state.hint) ? [description] : []),
      ...(shown(state, state.error) ? [error] : []),
    ];
    const set = part("set", setContent);
    const content: Child[] = state.set === true
      ? [set]
      : [
          ...(shown(state, state.label) ? [label] : []),
          ...slot as unknown as Child[],
          ...(shown(state, state.hint) ? [description] : []),
          ...(shown(state, state.error) ? [error] : []),
        ];
    return [part("root", content)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-field": InstanceType<typeof UiFieldElement>;
  }
}
