// <bevelo-radio> — strict custom element: a radio group with roving focus and
// arrow-key selection, one label row per item. Form-associated: the selected
// value is submitted under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { radioPrimitive } from "@bevelo/core/primitives/radio";
import type { PrimitiveRadioItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiRadioElement = defineStrictElement(radioPrimitive, {
  tag: "bevelo-radio",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly PrimitiveRadioItem[];
    const rows = items.map((item, index) => {
      const address = { index };
      return part(
        "label",
        [
          part("radio", [part("indicator", [], {}, address)], {}, address),
          part("icon", asChildren(item.icon), {}, address),
          part("label-text", [item.label], {}, address),
          part("description", asChildren(item.description), {}, address),
        ],
        { key: item.value },
        address,
      );
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-radio": InstanceType<typeof UiRadioElement>;
  }
}
