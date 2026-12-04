// <bevelo-field> — strict custom element: label, hint and error captions around
// the host's control (the light-DOM children), the set/whole modes the
// primitive composes. The host's control is wired to the field's ids after
// every render, so the caption's `for` and the messages reach it.
//
// @stable — follows semver.

import { fieldPrimitive } from "@bevelo/core/primitives/field";
import type { Child, PrimitiveFieldApi } from "@bevelo/core";
import { defineStrictElement, provideField } from "../strict/element";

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

/** The attributes this element wrote on each control, so a host's own value is never overwritten. */
const written = new WeakMap<Element, Map<string, string>>();

/**
 * Wires the host's control (the light-DOM `[data-part="control"]`, else the
 * first `input`, `select` or `textarea`) to the field: the id the caption's
 * `for` names, the messages that describe it and the field's state. An
 * attribute the host set itself is left alone.
 */
function wireControl(
  host: HTMLElement,
  ids: { controlId(): string; describedBy(): string },
  state: FieldState & { disabled?: boolean; invalid?: boolean },
): void {
  const control =
    host.querySelector('[data-part="control"]') ??
    host.querySelector("input, select, textarea");
  if (control === null) return;
  const mine = written.get(control) ?? new Map<string, string>();
  written.set(control, mine);
  const wanted: Record<string, string | undefined> = {
    id: ids.controlId(),
    "aria-describedby": ids.describedBy() || undefined,
    "aria-invalid": state.invalid === true ? "true" : undefined,
    disabled: state.disabled === true ? "" : undefined,
    required: state.required === true ? "" : undefined,
  };
  for (const [name, value] of Object.entries(wanted)) {
    const current = control.getAttribute(name);
    const ours = mine.get(name);
    if (current !== null && current !== ours) continue;
    if (value === undefined) {
      if (ours !== undefined) control.removeAttribute(name);
      mine.delete(name);
    } else {
      control.setAttribute(name, value);
      mine.set(name, value);
    }
  }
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
  afterRender: (host, instance) => {
    wireControl(
      host,
      instance.api as { controlId(): string; describedBy(): string },
      instance.get() as unknown as FieldState,
    );
  },
  compose: ({ part, slot, instance, options, host }) => {
    if (host !== undefined) provideField(host, instance, instance.api as PrimitiveFieldApi);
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
