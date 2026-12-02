// Every element that wraps a core primitive exposes each option the
// primitive's schema declares: as an attribute-backed property, an event
// callback property, or a property-only override.

import { flush, schemaOptionNames } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import * as elements from "../src/elements";
import { StrictSortableBoardElement } from "../src/sortable-board-strict";
import { StrictVirtualListElement } from "../src/virtual-list-strict";

/**
 * Options an element cannot expose as a property of its own name, because the
 * host element already owns that name with different semantics.
 */
const EXCLUDED = new Set([
  // `children` is the DOM's live element collection; content is authored as
  // light-DOM children instead.
  "children",
]);

interface PrimitiveElement {
  readonly tag: string;
  readonly prototype: object;
  readonly primitive: { readonly schema?: Partial<Record<string, unknown>> };
}

const strictElements = Object.entries(elements).filter(
  (entry): entry is [string, PrimitiveElement & (typeof elements)[keyof typeof elements]] =>
    typeof entry[1] === "function" && "primitive" in entry[1],
);

afterEach(() => {
  document.body.innerHTML = "";
});

describe("schema coverage", () => {
  it("finds the element modules", () => {
    expect(strictElements.length).toBeGreaterThan(30);
  });

  for (const [name, element] of strictElements) {
    it(`${name} exposes a property for every schema option`, () => {
      const missing = schemaOptionNames(element.primitive.schema as never).filter(
        (option) => !EXCLUDED.has(option) && !(option in element.prototype),
      );
      expect(missing).toEqual([]);
    });

    it(`${name} connects, renders and disconnects`, () => {
      const host = document.createElement(element.tag);
      document.body.append(host);
      flush();
      expect(host.childNodes.length + (document.querySelector(`[data-portal="${element.tag}"]`) === null ? 0 : 1)).toBeGreaterThan(0);
      host.remove();
      flush();
    });
  }

  it("covers the strict list elements", () => {
    expect(customElements.get(StrictVirtualListElement.tag)).toBe(StrictVirtualListElement);
    expect(customElements.get(StrictSortableBoardElement.tag)).toBe(StrictSortableBoardElement);
  });
});
