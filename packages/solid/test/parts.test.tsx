// The composition contract: the kit renders every part, the host's element
// borrows the part's attributes and listeners through the projection.

import { createContext } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { item } from "@ui-kit/core";
import { createSolidPart, createSolidPartsRoot } from "../src/parts";

const ItemContext = createContext<never>();
const ItemRoot = createSolidPartsRoot(item as never, ItemContext as never);
const ItemDescription = createSolidPart(ItemContext as never, "description");
const ItemSwipeRow = createSolidPart(ItemContext as never, "swipe-row");

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

function mount(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

describe("solid parts", () => {
  it("projects the root and named parts onto host elements", () => {
    const root = mount(() => (
      <ItemRoot description="the desc">
        <ItemDescription>hello</ItemDescription>
      </ItemRoot>
    ));
    // The host's root element carries the kit's contract attributes.
    const host = root.firstElementChild as HTMLElement;
    expect(host.getAttribute("data-slot")).toBe("item");
    expect(host.getAttribute("data-size")).not.toBeNull();
    // The composed part resolved the kit's `description` part and borrowed
    // its contract: the projected element is addressable by data-part.
    const part = root.querySelector<HTMLElement>('[data-part="description"]');
    expect(part).not.toBeNull();
    expect(part!.textContent).toBe("hello");
  });

  it("a part outside its root throws", () => {
    expect(() =>
      mount(() => <ItemDescription>orphan</ItemDescription>),
    ).toThrow(/outside its composition root/);
  });
});
