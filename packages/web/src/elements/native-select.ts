// <bevelo-native-select> — strict custom element: a styled native `<select>` with
// its label, a prompt option when a placeholder is set, and the chevron.
// Form-associated: the chosen value is submitted under the host's `name`.
//
// @stable — follows semver.

import { nativeSelectPrimitive } from "@bevelo/core/primitives/native-select";
import { nativeSelectPrompt } from "@bevelo/core";
import type { NativeSelectOption } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";
import type { StrictTreeChild } from "../strict/element";

export const UiNativeSelectElement = defineStrictElement(nativeSelectPrimitive, {
  tag: "bevelo-native-select",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, options }) => {
    const list = (options.options ?? []) as readonly NativeSelectOption[];
    const label = typeof options.label === "string" ? options.label : "";
    const prompt = nativeSelectPrompt({ options: list, placeholder: typeof options.placeholder === "string" ? options.placeholder : "" });
    const rows: StrictTreeChild[] = list.map((option) => ({
      tag: "option",
      key: option.value,
      attrs: { value: option.value, disabled: option.disabled === true ? true : undefined, "data-slot": "native-select-option" },
      children: [option.label],
    }));
    if (prompt !== undefined) {
      rows.unshift({ tag: "option", key: "__prompt", attrs: { value: "", disabled: true }, children: [prompt] });
    }
    const caption = label === "" ? null : part("label", [label, part("required-marker", ["*"])]);
    return [part("root", [caption, part("select", rows), part("icon", ["▾"])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-native-select": InstanceType<typeof UiNativeSelectElement>;
  }
}
