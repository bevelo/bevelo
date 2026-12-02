// <bevelo-waterfall-chart> — strict custom element: a trace waterfall with one
// row per visible span (expandable for nested spans), a time axis with ticks,
// and an empty state. `bevelo-select` reports the chosen span.
//
// @experimental — the distribution's shape may change in any minor release.

import { waterfallChartPrimitive } from "@bevelo/core/primitives/waterfall-chart";
import type { Child } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";

export const UiWaterfallChartElement = defineStrictElement(waterfallChartPrimitive, {
  tag: "bevelo-waterfall-chart",
  events: {
    onSelect: "bevelo-select",
    onExpandedChange: "bevelo-expanded-change",
  },
  compose: ({ part, instance }) => {
    const stateOf = (name: string, address?: { index: number }): Record<string, unknown> =>
      (instance.part(name, address)?.state ?? {}) as Record<string, unknown>;
    const ids = (instance.api as { visibleIds(): readonly string[] }).visibleIds();
    const rows: Child[] = ids.map((id, index) => {
      const address = { index };
      const indicator = part("indicator", asChildren(stateOf("indicator", address).icon), { onClick: (event: Event) => event.stopPropagation() }, address);
      const header = part("row-header", [indicator, part("label", [String(stateOf("label", address).label ?? "")], {}, address)], {}, address);
      const cell = part("cell", [String(stateOf("cell", address).label ?? "")], {}, address);
      return part("row", [header, cell, part("bar", [], {}, address)], { key: id }, address);
    });
    const tickCount = Number(stateOf("axis").tickCount ?? 0);
    const ticks = Array.from({ length: tickCount }, (_, index) => part("tick", [String(stateOf("tick", { index }).label ?? "")], { key: `tick:${index}` }, { index }));
    const axis = part("axis", [...ticks, part("mark", [String(stateOf("mark").label ?? "")])]);
    const header = part("header-row", [
      part("column-header", [String(stateOf("column-header", { index: 0 }).label ?? "")], { key: "ch0" }, { index: 0 }),
      part("column-header", [axis], { key: "ch1" }, { index: 1 }),
    ]);
    const empty = part("empty", [{ tag: "span", attrs: { role: "status" }, children: [String(stateOf("empty").label ?? "")] }]);
    return [part("root", [header, ...rows, empty])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-waterfall-chart": InstanceType<typeof UiWaterfallChartElement>;
  }
}
