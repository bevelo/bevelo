// <bevelo-radio> — strict custom element: a radio group with roving focus and
// arrow-key selection, one label row per item. Form-associated: the selected
// value is submitted under the host's `name`.
//
// @stable — follows semver.

import { radioPrimitive } from "@bevelo/core/primitives/radio";
import type { PrimitiveRadioApi, PrimitiveRadioItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

function itemContent(nodes: readonly Node[], label: string): (Node | string)[] {
  return nodes.length > 0 ? [...nodes] : [label];
}

export const UiRadioElement = defineStrictElement(radioPrimitive, {
  tag: "bevelo-radio",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  extendApi: (api: PrimitiveRadioApi) => ({
    ...api,
    setValue: (next: string | null) => api.select(next ?? ""),
  }),
  // A child with `slot="item:<value>"` is that radio's content, in place of
  // its label text.
  compose: ({ part, options, slotted }) => {
    const items = (options.items ?? []) as readonly PrimitiveRadioItem[];
    const rows = items.map((item, index) => {
      const address = { index };
      return part(
        "label",
        [
          part("radio", [part("indicator", [], {}, address)], {}, address),
          part("icon", asChildren(item.icon), {}, address),
          part("label-text", itemContent(slotted("item:" + item.value), item.label), {}, address),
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
