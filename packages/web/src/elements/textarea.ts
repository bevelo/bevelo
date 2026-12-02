// <bevelo-textarea> — strict custom element: control, counter and clear composed
// in light DOM.
//
// @stable — follows semver.

import { textareaPrimitive } from "@bevelo/core/primitives/textarea";
import { defineStrictElement } from "../strict/element";
import { fieldApi } from "../strict/field-api";
import { formField } from "../strict/form-value";

export const UiTextareaElement = defineStrictElement(textareaPrimitive, {
  tag: "bevelo-textarea",
  form: formField("value"),
  bindings: {
    value: "text",
    defaultValue: "text",
    rows: "number",
    cols: "number",
    resize: "text",
    maxLength: "number",
    showCount: "boolean",
    autoResize: "boolean",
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
    clearLabel: "text",
  },
  extendApi: fieldApi,
  events: {
    onChange: "bevelo-change",
    onEnter: "bevelo-enter",
    onClear: "bevelo-clear",
  },
  compose: ({ part, instance }) => {
    const counterState = instance.part("counter")?.state as { readonly text?: string } | undefined;
    return [
      part("root", [
        part("control"),
        part("counter", [counterState?.text ?? ""]),
        part("clear", [part("clear-icon", ["×"])]),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-textarea": InstanceType<typeof UiTextareaElement>;
  }
}
