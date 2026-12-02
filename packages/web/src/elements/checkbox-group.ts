// <bevelo-checkbox-group> — strict custom element: one checkbox per item with a
// shared group label and roving focus. Form-associated: each checked item's
// id is one entry under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { checkboxGroupPrimitive } from "@bevelo/core/primitives/checkbox-group";
import type { CheckboxGroupItem } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiCheckboxGroupElement = defineStrictElement(checkboxGroupPrimitive, {
  tag: "bevelo-checkbox-group",
  form: formField("value", "selected"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly CheckboxGroupItem[];
    const rows = items.map((item, index) => {
      const address = { index };
      const control = part("checkbox", [part("indicator", [], {}, address)], {}, address);
      return part("item", [control, part("label", [item.label], {}, address)], { key: item.id }, address);
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-checkbox-group": InstanceType<typeof UiCheckboxGroupElement>;
  }
}
