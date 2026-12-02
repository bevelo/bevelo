// <bevelo-toggle-group> — strict custom element: a set of pressed/unpressed
// buttons sharing one tab stop, single or multiple by `type`. Form-associated:
// each pressed value is one entry under the host's `name`. Light-DOM children
// with `slot="item-<value>"` replace that toggle's icon and label.
//
// @stable — follows semver.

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
  compose: ({ part, slotted, options }) => {
    const items = (options.items ?? []) as readonly PrimitiveToggleGroupItem[];
    const rows = items.map((item, index) => {
      const content = slotted("item-" + item.value);
      return part(
        "toggle",
        content.length > 0 ? content : [part("icon", asChildren(item.icon), {}, { index }), item.label],
        { key: item.value },
        { index },
      );
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-toggle-group": InstanceType<typeof UiToggleGroupElement>;
  }
}
