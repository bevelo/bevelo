// <bevelo-segmented-control> — strict custom element: a radio group of
// segments built from the `items` property, submitting the selected value.
//
// Light-DOM children with `slot="item-<value>"` replace that segment's label.
// An `indicator` attribute present when the element connects adds the sliding
// indicator after the segments: a decoration the shared binding measures under
// the checked segment.
//
// @stable — follows semver.

import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import { bindSegmentedIndicator } from "@bevelo/core";
import type { PrimitiveSegmentedControlItem } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { extendApi } from "../strict/extend-api";
import { formField } from "../strict/form-value";

/** One indicator node per element, kept across renders so its measured style survives patching. */
const indicators = new WeakMap<HTMLElement, HTMLElement>();

function indicatorFor(host: HTMLElement): HTMLElement {
  let indicator = indicators.get(host);
  if (indicator === undefined) {
    indicator = host.ownerDocument.createElement("span");
    indicator.setAttribute("data-slot", "segmented-control-indicator");
    indicator.setAttribute("data-part", "indicator");
    indicator.setAttribute("aria-hidden", "true");
    indicators.set(host, indicator);
  }
  return indicator;
}

const SegmentedControlElement = defineStrictElement(segmentedControlPrimitive, {
  tag: "bevelo-segmented-control",
  form: formField("value", "selected"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slotted, host, options }) => {
    const items = (options.items ?? []) as readonly PrimitiveSegmentedControlItem[];
    const segments = items.map((item, index) => {
      const label = slotted("item-" + item.value);
      return part("control-item", label.length > 0 ? label : [item.label], { key: item.value }, { index });
    });
    const indicator = host !== undefined && host.hasAttribute("indicator") ? [indicatorFor(host)] : [];
    return [part("root", [...segments, ...indicator])];
  },
  bind: (host) => {
    const indicator = indicators.get(host);
    return indicator === undefined ? undefined : bindSegmentedIndicator(indicator);
  },
});

/** The element's `api`: the primitive's methods plus the controller's `setValue`. */
export const UiSegmentedControlElement = extendApi(SegmentedControlElement, (api) => ({
  setValue: (next: string | null): void => api.select(next ?? ""),
}));

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-segmented-control": InstanceType<typeof UiSegmentedControlElement>;
  }
}
