// <bevelo-steps> — strict custom element: a progress trail of steps with an
// indicator, label and description each. Steps render as buttons that report
// `bevelo-select` when the host sets the `interactive` attribute.
//
// @experimental — the distribution's shape may change in any minor release.

import { stepsPrimitive } from "@bevelo/core/primitives/steps";
import type { StepItem } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

export const UiStepsElement = defineStrictElement(stepsPrimitive, {
  tag: "bevelo-steps",
  events: {
    onSelect: "bevelo-select",
  },
  compose: ({ part, options, host }) => {
    const items = (options.items ?? []) as readonly StepItem[];
    const interactive = host?.hasAttribute("interactive") === true;
    const trail = items.map((item, index) => {
      const address = { index };
      const labels = part(
        "labels",
        [part("label", [item.label], {}, address), part("description", item.description === undefined ? [] : [item.description], {}, address)],
        {},
        address,
      );
      const step = part("step", [part("indicator", [String(index + 1)], {}, address), labels], { tag: interactive ? "button" : "div" }, address);
      return part("item", [step], { key: item.id || index }, address);
    });
    return [part("root", [part("list", trail)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-steps": InstanceType<typeof UiStepsElement>;
  }
}
