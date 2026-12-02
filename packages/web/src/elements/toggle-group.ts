// <bevelo-toggle-group> — strict custom element: a set of pressed/unpressed
// buttons sharing one tab stop, single or multiple by `type`. Form-associated:
// each pressed value is one entry under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { toggleGroupPrimitive } from "@bevelo/core/primitives/toggle-group";
import type { PrimitiveToggleGroupItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiToggleGroupElement = defineStrictElement(toggleGroupPrimitive, {
  tag: "bevelo-toggle-group",
  form: formField("value", "pressed"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly PrimitiveToggleGroupItem[];
    const rows = items.map((item, index) =>
      part("toggle", [part("icon", asChildren(item.icon), {}, { index }), item.label], { key: item.value }, { index }),
    );
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-toggle-group": InstanceType<typeof UiToggleGroupElement>;
  }
}
