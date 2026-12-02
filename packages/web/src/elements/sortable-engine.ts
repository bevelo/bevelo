// <bevelo-sortable-engine> — strict custom element: the bare sortable engine over
// a list of ids, each row showing its id and, with `handle-only`, a drag
// handle. The element's `api` exposes `order()`, `cancel()` and the rest of
// the primitive's controls; `bevelo-sort-change` reports the new order.
//
// @experimental — the distribution's shape may change in any minor release.

import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import { defineStrictElement } from "../strict/element";

export const UiSortableEngineElement = defineStrictElement(sortableStrictPrimitive, {
  tag: "bevelo-sortable-engine",
  events: {
    onSortChange: "bevelo-sort-change",
    onSelectionChange: "bevelo-selection-change",
  },
  compose: ({ part, options }) => {
    const ids = (options.items ?? []) as readonly string[];
    const rows = ids.map((id, index) =>
      part("item", options.handleOnly === true ? [part("handle", ["⣿"], {}, { index }), id] : [id], { key: id }, { index }),
    );
    return [part("root", [part("instructions"), part("announcer"), ...rows])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-sortable-engine": InstanceType<typeof UiSortableEngineElement>;
  }
}
