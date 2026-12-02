// <bevelo-pagination> — strict custom element: first, previous, the page range
// with ellipses, next and last, each in a list row. `bevelo-change` reports the
// new page.
//
// @experimental — the distribution's shape may change in any minor release.

import { paginationPrimitive } from "@bevelo/core/primitives/pagination";
import { paginationRange } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

function row(key: string, child: Child): Child {
  return { tag: "li", key, attrs: { "data-slot": "pagination-item" }, children: [child] };
}

export const UiPaginationElement = defineStrictElement(paginationPrimitive, {
  tag: "bevelo-pagination",
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, instance }) => {
    const state = instance.get() as { page: number; pageCount: number; siblingCount: number };
    const rows: Child[] = [
      row("first", part("first", ["First"])),
      row("previous", part("previous", ["Previous"])),
    ];
    for (const entry of paginationRange(state.page, state.pageCount, state.siblingCount)) {
      if (entry.type === "page") {
        rows.push(row("page:" + entry.page, part("page", [String(entry.page)], {}, { scope: String(entry.page) })));
        continue;
      }
      const glyph: Child = { tag: "span", attrs: { "aria-hidden": "true", "data-ellipsis": entry.side }, children: ["…"] };
      rows.push(part("ellipsis", [glyph], { key: "ellipsis:" + entry.side }, { scope: entry.side }));
    }
    rows.push(row("next", part("next", ["Next"])), row("last", part("last", ["Last"])));
    return [part("root", [{ tag: "ul", key: "list", attrs: { "data-slot": "pagination-list" }, children: rows }])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-pagination": InstanceType<typeof UiPaginationElement>;
  }
}
