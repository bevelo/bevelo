// <bevelo-segmented-control> — strict custom element: a single choice among a few
// adjacent segments with roving focus. Form-associated: the chosen value is
// submitted under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import type { PrimitiveSegmentedControlItem } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiSegmentedControlElement = defineStrictElement(segmentedControlPrimitive, {
  tag: "bevelo-segmented-control",
  form: formField("value", "selected"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly PrimitiveSegmentedControlItem[];
    return [
      part(
        "root",
        items.map((item, index) => part("control-item", [item.label], { key: item.value }, { index })),
      ),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-segmented-control": InstanceType<typeof UiSegmentedControlElement>;
  }
}
