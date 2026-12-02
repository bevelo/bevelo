// <bevelo-autocomplete> — strict custom element: a text field that suggests from a
// list of strings as the user types, with loading and empty states in the
// popup. Form-associated: the accepted text is submitted under the host's
// `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { autocompletePrimitive } from "@bevelo/core/primitives/autocomplete";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiAutocompleteElement = defineStrictElement(autocompletePrimitive, {
  tag: "bevelo-autocomplete",
  form: formField("value", "internalValue"),
  bindings: { value: "text", defaultValue: "text" },
  events: {
    onChange: "bevelo-change",
    onInput: "bevelo-input",
  },
  compose: ({ part, instance, options }) => {
    const icons = options.optionIcons as Record<string, unknown> | undefined;
    const rows = (instance.api as { visible(): readonly string[] }).visible().map((option, index) =>
      part(
        "option",
        [part("option-icon", asChildren(icons?.[option]), {}, { index }), part("option-label", [option], {}, { index })],
        { key: option },
        { index },
      ),
    );
    const label = typeof options.label === "string" ? options.label : "";
    return [
      part("root", [
        part("label", [label]),
        part("input"),
        part("trigger", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["▾"] }]),
        part("clear", ["×"]),
        part("popup", [part("loading", ["Loading"]), part("empty", ["No suggestions"]), part("listbox", rows)]),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-autocomplete": InstanceType<typeof UiAutocompleteElement>;
  }
}
