// <bevelo-pagination> — strict custom element: first, previous, the page range
// with ellipses, next and last, each in a list row. `bevelo-change` reports the
// new page.
//
// Light-DOM children with `slot="first"`, `"previous"`, `"next"` or `"last"`
// replace that control's text. The `item` property, a function of
// `{ page, current }`, renders each page button's content. The `total` and
// `pageSize` properties derive `pageCount` the way the other adapters do.
//
// @stable — follows semver.

import { paginationPrimitive } from "@bevelo/core/primitives/pagination";
import { paginationRange } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

/** What the `item` property receives for one page button. */
export interface PaginationItemState {
  readonly page: number;
  readonly current: boolean;
}

function row(key: string, child: StrictTreeChild): StrictTreeChild {
  return { tag: "li", key, attrs: { "data-slot": "pagination-item" }, children: [child] };
}

const STEPS = { first: "First", previous: "Previous", next: "Next", last: "Last" } as const;

export const UiPaginationElement = defineStrictElement(paginationPrimitive, {
  tag: "bevelo-pagination",
  events: {
    onChange: "bevelo-change",
  },
  properties: ["item"],
  compose: ({ part, slotted, host, instance }) => {
    // The machine's state holds the page only; the count and the siblings are
    // the root part's resolved copies.
    const state = (instance.part("root")?.state ?? {}) as { page: number; pageCount: number; siblingCount: number };
    const item = (host as { item?: unknown } | undefined)?.item;
    const step = (direction: keyof typeof STEPS): StrictTreeChild => {
      const given = slotted(direction);
      return row(direction, part(direction, given.length > 0 ? given : [STEPS[direction]]));
    };
    const rows: StrictTreeChild[] = [step("first"), step("previous")];
    for (const entry of paginationRange(state.page, state.pageCount, state.siblingCount)) {
      if (entry.type === "page") {
        const content =
          typeof item === "function"
            ? (item as (state: PaginationItemState) => StrictTreeChild)({ page: entry.page, current: entry.page === state.page })
            : String(entry.page);
        rows.push(row("page:" + entry.page, part("page", [content], {}, { scope: String(entry.page) })));
        continue;
      }
      const glyph: StrictTreeChild = { tag: "span", attrs: { "aria-hidden": "true", "data-ellipsis": entry.side }, children: ["…"] };
      rows.push(part("ellipsis", [glyph], { key: "ellipsis:" + entry.side }, { scope: entry.side }));
    }
    rows.push(step("next"), step("last"));
    return [part("root", [{ tag: "ul", key: "list", attrs: { "data-slot": "pagination-list" }, children: rows }])];
  },
});

// `total` and `pageSize` are a second spelling of `pageCount`: assigning either
// writes the derived count through the element's own `pageCount` property.
const sizes = new WeakMap<HTMLElement, { total?: number; pageSize: number }>();
for (const name of ["total", "pageSize"] as const) {
  Object.defineProperty(UiPaginationElement.prototype, name, {
    configurable: true,
    get(this: HTMLElement): number | undefined {
      const entry = sizes.get(this);
      return name === "total" ? entry?.total : (entry?.pageSize ?? 10);
    },
    set(this: HTMLElement & { pageCount: number | undefined }, value: number | undefined): void {
      const entry = sizes.get(this) ?? { pageSize: 10 };
      if (name === "total") {
        if (value === undefined) delete entry.total;
        else entry.total = value;
      } else {
        entry.pageSize = value ?? 10;
      }
      sizes.set(this, entry);
      if (entry.total !== undefined && entry.pageSize > 0) {
        this.pageCount = Math.max(1, Math.ceil(entry.total / entry.pageSize));
      }
    },
  });
}

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-pagination": InstanceType<typeof UiPaginationElement> & {
      item: ((state: PaginationItemState) => StrictTreeChild) | undefined;
      total: number | undefined;
      pageSize: number;
    };
  }
}
