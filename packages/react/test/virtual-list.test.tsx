// The virtual list on the headless path: the primitive owns the window, React
// owns the elements. These tests pin the row-renderer seam (the reason this
// wrapper exists), the markup the view-based component produced, the scroll
// re-window and the ref handle.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vite-plus/test";
import { VirtualList, createVirtualListController } from "../src/virtual-list";
import { VirtualListRootPart, VirtualListRowsPart, VirtualListSpacerPart } from "../src/virtual-list-parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  container = undefined;
  document.body.innerHTML = "";
});

/** Scroll work is batched through a scheduler frame, so a test waits one. */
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

const scrollerOf = (host: HTMLElement): HTMLElement => {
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

it("renders JSX rows through renderRow", () => {
  const view = render(
    <VirtualList
      count={100}
      itemSize={20}
      height={200}
      label="Rows"
      renderRow={(index) => <span data-cell={index}>Row {index}</span>}
    />,
  );
  const row = view.container.querySelector("[data-cell]") as HTMLElement;
  expect(row).toBeTruthy();
  expect(row.textContent).toBe("Row " + row.dataset["cell"]);
  expect(row.tagName).toBe("SPAN");
  view.unmount();
});

it("accepts a description-returning renderRow unchanged", () => {
  const view = render(
    <VirtualList
      count={10}
      itemSize={20}
      height={100}
      label="Rows"
      renderRow={(index) => [{ tag: "b", children: ["#" + index] }]}
    />,
  );
  const bold = view.container.querySelector("b") as HTMLElement;
  expect(bold.textContent).toBe("#" + bold.textContent!.slice(1));
  view.unmount();
});

it("renders the list's ARIA, the initial window and the spacer", () => {
  const view = render(<VirtualList count={100} itemSize={20} height={200} label="Rows" />);
  const root = scrollerOf(view.container);
  expect(root.getAttribute("role")).toBe("list");
  expect(root.getAttribute("tabindex")).toBe("0");
  expect(root.getAttribute("aria-label")).toBe("Rows");
  expect(root.getAttribute("data-visible")).toBe("0-13");
  expect(root.getAttribute("style")).toContain("height: 200px");
  expect(indexesOf(root)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const spacer = root.querySelector<HTMLElement>('[data-part="spacer"]');
  expect(spacer?.getAttribute("aria-hidden")).toBe("true");
  expect(spacer?.getAttribute("style")).toBe("position: relative; height: 2000px;");
  // Rows are the list's own children, the spacer after them.
  expect(root.lastElementChild).toBe(spacer);
  view.unmount();
});

it("re-windows when the scroller scrolls", async () => {
  const view = render(<VirtualList count={100} itemSize={20} height={200} label="Rows" />);
  const root = scrollerOf(view.container);
  stub(root, "clientHeight", 200);
  stub(root, "scrollTop", 100);

  await act(async () => {
    root.dispatchEvent(new Event("scroll"));
    await frame();
  });

  expect(root.getAttribute("data-visible")).toBe("2-18");
  expect(indexesOf(root)[0]).toBe(2);
  view.unmount();
});

it("re-windows inside the composition root", async () => {
  const view = render(
    <VirtualListRootPart
      count={100}
      itemSize={20}
      height={200}
      label="Rows"
    >
      <VirtualListRowsPart renderRow={(index: number) => <span data-cell={index}>Row {index}</span>} />
      <VirtualListSpacerPart />
    </VirtualListRootPart>,
  );
  const root = scrollerOf(view.container);
  stub(root, "clientHeight", 200);
  stub(root, "scrollTop", 100);

  await act(async () => {
    root.dispatchEvent(new Event("scroll"));
    await frame();
  });

  expect(root.getAttribute("data-visible")).toBe("2-18");
  expect(indexesOf(root)[0]).toBe(2);
  expect(root.querySelector('[data-cell="2"]')?.textContent).toBe("Row 2");
  expect(root.lastElementChild?.getAttribute("data-part")).toBe("spacer");
  view.unmount();
});

it("keeps the nodes of rows that stay visible", async () => {
  const view = render(<VirtualList count={100} itemSize={20} height={200} label="Rows" />);
  const root = scrollerOf(view.container);
  const fifth = root.querySelector<HTMLElement>('[data-index="5"]');
  expect(fifth).not.toBeNull();
  stub(root, "clientHeight", 200);
  stub(root, "scrollTop", 20);

  await act(async () => {
    root.dispatchEvent(new Event("scroll"));
    await frame();
  });

  expect(root.querySelector('[data-index="5"]')).toBe(fifth);
  expect(fifth?.isConnected).toBe(true);
  view.unmount();
});

it("renders the empty slot instead of rows", () => {
  const view = render(<VirtualList count={0} label="Rows" />);
  const root = scrollerOf(view.container);
  expect(indexesOf(root)).toEqual([]);
  expect(root.querySelector("[data-empty]")).not.toBeNull();
  expect(root.getAttribute("data-visible")).toBe("0-0");
  view.unmount();
});

it("re-windows when a prop changes", () => {
  const view = render(<VirtualList count={100} itemSize={20} height={200} label="Rows" />);
  const root = scrollerOf(view.container);
  expect(indexesOf(root)).toHaveLength(13);
  view.rerender(<VirtualList count={5} itemSize={20} height={200} label="Rows" />);
  expect(root.getAttribute("data-visible")).toBe("0-5");
  expect(indexesOf(root)).toEqual([0, 1, 2, 3, 4]);
  view.unmount();
});

it("removes the scroll binding when it unmounts", () => {
  const view = render(<VirtualList count={100} itemSize={20} height={200} label="Rows" />);
  const root = scrollerOf(view.container);
  const original = root.removeEventListener.bind(root);
  let removedScroll = false;
  root.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
    if (type === "scroll") removedScroll = true;
    original(type, listener, options);
  }) as typeof root.removeEventListener;

  view.unmount();

  expect(removedScroll).toBe(true);
});

it("exposes the component API through its controller, and only while mounted", () => {
  const list = createVirtualListController();
  let element: HTMLElement | null = null;
  const view = render(
    <VirtualList
      count={100}
      itemSize={20}
      height={200}
      label="Rows"
      controller={list}
      ref={(value) => {
        element = value;
      }}
    />,
  );
  const root = element as HTMLElement | null;
  expect(root).toBe(scrollerOf(view.container));
  stub(root as HTMLElement, "clientHeight", 200);
  stub(root as HTMLElement, "scrollTop", 0);

  act(() => {
    list.scrollToIndex(10);
  });
  expect((root as HTMLElement).scrollTop).toBe(200);
  expect(list.visibleRange()).toEqual({ start: 7, end: 23 });
  view.unmount();
  expect(() => list.visibleRange()).toThrow(/not mounted/);
});
