// <bevelo-tree> — strict custom element: a tree view of nested items with
// expand/collapse, roving focus and typeahead, rendered as the flat list of
// visible rows the primitive computes.
//
// @experimental — the distribution's shape may change in any minor release.

import { treePrimitive } from "@bevelo/core/primitives/tree";
import { defineStrictElement } from "../strict/element";

export const UiTreeElement = defineStrictElement(treePrimitive, {
  tag: "bevelo-tree",
  events: {
    onChange: "bevelo-change",
    onSelect: "bevelo-select",
  },
  compose: ({ part, instance }) => {
    const ids = (instance.api as { visibleIds(): readonly string[] }).visibleIds();
    const rows = ids.map((id, index) => {
      const address = { index };
      const label = (instance.part("label", address)?.state as { label?: string } | undefined)?.label ?? "";
      return part("row", [part("indicator", ["▸"], {}, address), part("label", [label], {}, address)], { key: id }, address);
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-tree": InstanceType<typeof UiTreeElement>;
  }
}
