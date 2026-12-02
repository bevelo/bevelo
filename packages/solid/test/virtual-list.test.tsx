// The virtual list on Solid's headless path: the primitive owns the window, Solid
// owns the elements. These tests pin the row-renderer seam, the markup, the scroll
// re-window, the DOM ref and the controller.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Child } from "@bevelo/core";
import {
  VirtualList,
  VirtualListRootPart,
  VirtualListRowsPart,
  VirtualListSpacerPart,
  createVirtualListController,
} from "../src/virtual-list";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 25);
  });

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

const listOf = (host: HTMLElement): HTMLElement => {
  const element = host.querySelector<HTMLElement>('[role="list"]');
  if (element === null) {
    throw new Error("no virtual list");
  }
  return element;
};

const indexesOf = (root: HTMLElement): number[] =>
  [...root.querySelectorAll<HTMLElement>("[data-index]")].map((row) =>
    Number(row.getAttribute("data-index")),
  );

describe("Solid VirtualList", () => {
  it("renders JSX rows, the list's ARIA and the spacer", () => {
    const rendered = renderView(() => (
      <VirtualList
        count={100}
        itemSize={20}
        height={200}
        label="Rows"
        renderRow={(index) => <span data-cell={index}>Row {index}</span>}
      />
    ));
    const root = listOf(rendered);
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(root.getAttribute("aria-label")).toBe("Rows");
    expect(root.getAttribute("data-visible")).toBe("0-13");
    expect(indexesOf(root)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const row = root.querySelector("[data-cell]") as HTMLElement;
    expect(row.textContent).toBe("Row " + row.dataset["cell"]);
    const spacer = root.querySelector<HTMLElement>('[data-part="spacer"]');
    expect(spacer?.getAttribute("style")).toBe("position: relative; height: 2000px;");
    expect(root.lastElementChild).toBe(spacer);
  });

  it("accepts a description-returning renderRow", () => {
    const rendered = renderView(() => (
      <VirtualList
        count={10}
        itemSize={20}
        height={100}
        label="Rows"
        renderRow={(index) => [{ tag: "b", children: ["#" + index] }] as readonly Child[]}
      />
    ));
    const bold = listOf(rendered).querySelector("b") as HTMLElement;
    expect(bold.textContent).toBe("#" + bold.textContent!.slice(1));
  });

  it("re-windows when the scroller scrolls", async () => {
    const rendered = renderView(() => (
      <VirtualList count={100} itemSize={20} height={200} label="Rows" />
    ));
    const root = listOf(rendered);
    stub(root, "clientHeight", 200);
    stub(root, "scrollTop", 100);

    root.dispatchEvent(new Event("scroll"));
    await frame();

    expect(root.getAttribute("data-visible")).toBe("2-18");
    expect(indexesOf(root)[0]).toBe(2);
  });

  it("re-windows inside the composition root", async () => {
    const rendered = renderView(() => (
      <VirtualListRootPart
        count={100}
        itemSize={20}
        height={200}
        label="Rows"
      >
        <VirtualListRowsPart renderRow={(index: number) => <span data-cell={index}>Row {index}</span>} />
        <VirtualListSpacerPart />
      </VirtualListRootPart>
    ));
    const root = listOf(rendered);
    stub(root, "clientHeight", 200);
    stub(root, "scrollTop", 100);

    root.dispatchEvent(new Event("scroll"));
    await frame();

    expect(root.getAttribute("data-visible")).toBe("2-18");
    expect(indexesOf(root)[0]).toBe(2);
    expect(root.querySelector('[data-cell="2"]')?.textContent).toBe("Row 2");
    expect(root.lastElementChild?.getAttribute("data-part")).toBe("spacer");
  });

  it("keeps the nodes of rows that stay visible", async () => {
    const rendered = renderView(() => (
      <VirtualList count={100} itemSize={20} height={200} label="Rows" />
    ));
    const root = listOf(rendered);
    const fifth = root.querySelector<HTMLElement>('[data-index="5"]');
    stub(root, "clientHeight", 200);
    stub(root, "scrollTop", 20);

    root.dispatchEvent(new Event("scroll"));
    await frame();

    expect(root.querySelector('[data-index="5"]')).toBe(fifth);
  });

  it("re-windows when a prop changes", async () => {
    const [count, setCount] = createSignal(100);
    const rendered = renderView(() => (
      <VirtualList count={count()} itemSize={20} height={200} label="Rows" />
    ));
    const root = listOf(rendered);
    expect(indexesOf(root)).toHaveLength(13);
    setCount(5);
    await frame();
    expect(root.getAttribute("data-visible")).toBe("0-5");
    expect(indexesOf(root)).toEqual([0, 1, 2, 3, 4]);
  });

  it("renders the empty slot instead of rows", () => {
    const rendered = renderView(() => <VirtualList count={0} label="Rows" />);
    const root = listOf(rendered);
    expect(indexesOf(root)).toEqual([]);
    expect(root.querySelector("[data-empty]")).not.toBeNull();
    expect(root.getAttribute("data-visible")).toBe("0-0");
  });

  it("removes the scroll binding when it unmounts", () => {
    const rendered = renderView(() => (
      <VirtualList count={100} itemSize={20} height={200} label="Rows" />
    ));
    const root = listOf(rendered);
    const original = root.removeEventListener.bind(root);
    let removedScroll = false;
    root.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
      if (type === "scroll") removedScroll = true;
      original(type, listener, options);
    }) as typeof root.removeEventListener;

    dispose?.();
    dispose = undefined;

    expect(removedScroll).toBe(true);
  });

  it("hands ref the list element and reaches the api through the controller", async () => {
    const list = createVirtualListController();
    let element: HTMLElement | undefined;
    const rendered = renderView(() => (
      <VirtualList
        count={100}
        itemSize={20}
        height={200}
        label="Rows"
        controller={list}
        ref={(node) => {
          element = node;
        }}
      />
    ));
    await frame();
    expect(element).toBe(listOf(rendered));
    const root = element as HTMLElement;
    stub(root, "clientHeight", 200);
    stub(root, "scrollTop", 0);

    list.scrollToIndex(10);
    await frame();
    expect(root.scrollTop).toBe(200);
    expect(list.visibleRange()).toEqual({ start: 7, end: 23 });
  });
});
