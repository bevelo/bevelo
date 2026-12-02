// <bevelo-input> — strict custom element: the control is a live input the renderer
// patches in place, so typing never loses the caret. The value is a property
// sync, not an attribute echo — what the user typed wins over the attribute
// until the host writes a new one.
//
// @stable — follows semver.

import { inputPrimitive } from "@bevelo/core/primitives/input";
import { defineStrictElement } from "../strict/element";
import { fieldApi } from "../strict/field-api";
import { formField } from "../strict/form-value";

export const UiInputElement = defineStrictElement(inputPrimitive, {
  tag: "bevelo-input",
  form: formField("value"),
  bindings: {
    value: "text",
    defaultValue: "text",
    type: "text",
    placeholder: "text",
    disabled: "boolean",
    readOnly: "boolean",
    required: "boolean",
    invalid: "boolean",
    valid: "boolean",
    name: "text",
    label: "text",
    autocomplete: "text",
    inputMode: "text",
    id: "text",
    describedBy: "text",
    clearable: "boolean",
  },
  extendApi: fieldApi,
  events: {
    onChange: "bevelo-change",
    onEnter: "bevelo-enter",
    onClear: "bevelo-clear",
  },
  compose: ({ part }) => [
    part("root", [
      part("control"),
      part("clear", [part("clear-icon", ["×"])]),
    ]),
  ],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-input": InstanceType<typeof UiInputElement>;
  }
}
