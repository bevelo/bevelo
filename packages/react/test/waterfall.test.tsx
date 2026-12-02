// The waterfall on the headless path: the primitive owns the placement maths and
// the scroll report, React owns the elements. These tests pin the markup the
// view-based component produced, the positional children mapping and the
// visible-set callback.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@bevelo/core";
import { Waterfall, WaterfallRow } from "../src/waterfall";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ITEMS = [
  { id: "a", height: 100 },
  { id: "b", height: 50 },
  { id: "c", height: 30 },
  { id: "d", height: 20 },
] as const;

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
    throw new Error("no waterfall");
  }
  return element;
};

const itemsOf = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[data-part="item"]'),
];

describe("Waterfall", () => {
  it("renders a labelled list with the layout facts and the spacer", () => {
    const view = render(<Waterfall items={ITEMS} label="Cards" />);
    const root = listOf(view.container);
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Cards");
    expect(root.getAttribute("data-part")).toBe("container");
    expect(root.getAttribute("data-slot")).toBe("waterfall");
    expect(root.getAttribute("data-columns")).toBe("2");
    expect(root.getAttribute("data-count")).toBe("4");
    expect(itemsOf(root)).toHaveLength(4);
    const spacer = root.querySelector<HTMLElement>('[data-part="spacer"]');
    // Column 1: 50 + 8 + 30 + 8 + 20 = 116.
    // React serializes the primitive's style string through its style object, so
    // the attribute carries a trailing semicolon.
    expect(spacer?.getAttribute("style")).toBe("height: 116px;");
    expect(root.lastElementChild).toBe(spacer);
    view.unmount();
  });

  it("positions each item in its column as a listitem of the whole set", () => {
    const view = render(<Waterfall items={ITEMS} columns={2} gap={0} />);
    const root = listOf(view.container);
    const items = itemsOf(root);
    const first = items[0];
    expect(first?.getAttribute("role")).toBe("listitem");
    expect(first?.getAttribute("data-id")).toBe("a");
    expect(first?.getAttribute("data-column")).toBe("0");
    expect(first?.getAttribute("aria-setsize")).toBe("4");
    expect(first?.getAttribute("aria-posinset")).toBe("1");
    expect(first?.getAttribute("style")).toContain("top: 0px");
    expect(first?.getAttribute("style")).toContain("left: 0%");
    expect(first?.getAttribute("style")).toContain("width: 50%");
    expect(items[2]?.getAttribute("data-id")).toBe("c");
    expect(items[2]?.getAttribute("style")).toContain("top: 50px");
    expect(items[2]?.getAttribute("style")).toContain("left: 50%");
    view.unmount();
  });

  it("places JSX children in their items, in order", () => {
    const view = render(
      <Waterfall items={ITEMS}>
        <p data-card="a">Alpha</p>
        <p data-card="b">Beta</p>
      </Waterfall>,
    );
    const root = listOf(view.container);
    expect(root.querySelector('[data-card="a"]')?.textContent).toBe("Alpha");
    expect(root.querySelector('[data-card="b"]')?.textContent).toBe("Beta");
    expect(itemsOf(root)[0]?.contains(root.querySelector('[data-card="a"]'))).toBe(true);
    view.unmount();
  });

  it("accepts description children unchanged", () => {
    const cards: readonly Child[] = [
      { tag: "b", children: ["Alpha"] },
      { tag: "i", children: ["Beta"] },
    ];
    const view = render(<Waterfall items={ITEMS} children={cards} />);
    const root = listOf(view.container);
    expect(root.querySelector("b")?.textContent).toBe("Alpha");
    expect(root.querySelector("i")?.textContent).toBe("Beta");
    expect(itemsOf(root)[0]?.querySelector("b")).not.toBeNull();
    view.unmount();
  });

  it("re-lays out when the columns change", () => {
    const view = render(<Waterfall items={ITEMS} columns={2} gap={0} />);
    const root = listOf(view.container);
    expect(itemsOf(root).map((item) => item.getAttribute("data-column"))).toEqual([
      "0",
      "1",
      "1",
      "1",
    ]);
    view.rerender(<Waterfall items={ITEMS} columns={3} gap={0} />);
    expect(root.getAttribute("data-columns")).toBe("3");
    expect(itemsOf(root).map((item) => item.getAttribute("data-column"))).toEqual([
      "0",
      "1",
      "2",
      "2",
    ]);
    view.unmount();
  });

  it("makes the root its own scroller and reports the visible set on scroll", async () => {
    const onVisibleChange = vi.fn();
    const view = render(
      <Waterfall
        items={ITEMS}
        height={200}
        gap={8}
        onVisibleChange={onVisibleChange}
      />,
    );
    const root = listOf(view.container);
    expect(root.getAttribute("style")).toBe(
      "position: relative; overflow: auto; height: 200px;",
    );
    stub(root, "clientHeight", 60);
    stub(root, "scrollTop", 0);

    await act(async () => {
      root.dispatchEvent(new Event("scroll"));
      await frame();
    });

    // "a" is 0-100, "b" 0-50, "c" 58-88: all three intersect [0, 60).
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    expect(onVisibleChange).toHaveBeenLastCalledWith(["a", "b", "c"]);
    view.unmount();
  });

  it("renders trace rows the host wrapped in its own component", () => {
    function MyRow(props: { readonly value: string }) {
      return <WaterfallRow value={props.value}>{props.value}</WaterfallRow>;
    }
    const onValueChange = vi.fn();
    const view = render(
      <Waterfall label="Trace" onValueChange={onValueChange}>
        <MyRow value="a" />
        <MyRow value="b" />
      </Waterfall>,
    );
    const grid = view.container.querySelector('[role="treegrid"]');
    expect(grid).not.toBeNull();
    const rows = grid?.querySelectorAll('[role="row"]') ?? [];
    expect(rows).toHaveLength(2);
    act(() => {
      (rows[1] as HTMLElement).click();
    });
    expect(onValueChange).toHaveBeenLastCalledWith("b");
    expect(rows[1]?.getAttribute("aria-selected")).toBe("true");
    view.unmount();
  });
});
