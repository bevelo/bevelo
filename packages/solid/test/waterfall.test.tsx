// The waterfall on Solid's headless path: the primitive owns the placement maths
// and the scroll report, Solid owns the elements. These tests pin the markup, the
// positional children mapping and the reactive re-layout.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@ui-kit/core";
import { Waterfall } from "../src/waterfall";

const ITEMS = [
  { id: "a", height: 100 },
  { id: "b", height: 50 },
  { id: "c", height: 30 },
  { id: "d", height: 20 },
] as const;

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
    throw new Error("no waterfall");
  }
  return element;
};

const itemsOf = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[data-part="item"]'),
];

describe("Solid Waterfall", () => {
  it("renders a labelled list with the layout facts and the spacer", () => {
    const rendered = renderView(() => <Waterfall items={ITEMS} label="Cards" />);
    const root = listOf(rendered);
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Cards");
    expect(root.getAttribute("data-part")).toBe("container");
    expect(root.getAttribute("data-slot")).toBe("waterfall");
    expect(root.getAttribute("data-columns")).toBe("2");
    expect(root.getAttribute("data-count")).toBe("4");
    expect(itemsOf(root)).toHaveLength(4);
    const spacer = root.querySelector<HTMLElement>('[data-part="spacer"]');
    // Column 1: 50 + 8 + 30 + 8 + 20 = 116. Solid writes the style string
    // through cssText, so the attribute carries a trailing semicolon.
    expect(spacer?.getAttribute("style")).toBe("height: 116px;");
    expect(root.lastElementChild).toBe(spacer);
  });

  it("positions each item in its column as a listitem of the whole set", () => {
    const rendered = renderView(() => <Waterfall items={ITEMS} columns={2} gap={0} />);
    const root = listOf(rendered);
    const items = itemsOf(root);
    expect(items[0]?.getAttribute("role")).toBe("listitem");
    expect(items[0]?.getAttribute("data-id")).toBe("a");
    expect(items[0]?.getAttribute("data-column")).toBe("0");
    expect(items[0]?.getAttribute("aria-setsize")).toBe("4");
    expect(items[0]?.getAttribute("aria-posinset")).toBe("1");
    expect(items[0]?.getAttribute("style")).toContain("top: 0px");
    expect(items[0]?.getAttribute("style")).toContain("left: 0%");
    expect(items[0]?.getAttribute("style")).toContain("width: 50%");
    expect(items[2]?.getAttribute("data-id")).toBe("c");
    expect(items[2]?.getAttribute("style")).toContain("top: 50px");
    expect(items[2]?.getAttribute("style")).toContain("left: 50%");
  });

  it("places JSX children in their items, in order", () => {
    const rendered = renderView(() => (
      <Waterfall items={ITEMS}>
        <p data-card="a">Alpha</p>
        <p data-card="b">Beta</p>
      </Waterfall>
    ));
    const root = listOf(rendered);
    expect(root.querySelector('[data-card="a"]')?.textContent).toBe("Alpha");
    expect(itemsOf(root)[0]?.contains(root.querySelector('[data-card="a"]'))).toBe(true);
  });

  it("accepts description children unchanged", () => {
    const cards: readonly Child[] = [
      { tag: "b", children: ["Alpha"] },
      { tag: "i", children: ["Beta"] },
    ];
    const rendered = renderView(() => <Waterfall items={ITEMS} children={cards} />);
    const root = listOf(rendered);
    expect(root.querySelector("b")?.textContent).toBe("Alpha");
    expect(root.querySelector("i")?.textContent).toBe("Beta");
    expect(itemsOf(root)[0]?.querySelector("b")).not.toBeNull();
  });

  it("re-lays out when the columns change", async () => {
    const [columns, setColumns] = createSignal(2);
    const rendered = renderView(() => (
      <Waterfall items={ITEMS} columns={columns()} gap={0} />
    ));
    const root = listOf(rendered);
    expect(itemsOf(root).map((item) => item.getAttribute("data-column"))).toEqual([
      "0",
      "1",
      "1",
      "1",
    ]);
    setColumns(3);
    await frame();
    expect(root.getAttribute("data-columns")).toBe("3");
    expect(itemsOf(root).map((item) => item.getAttribute("data-column"))).toEqual([
      "0",
      "1",
      "2",
      "2",
    ]);
  });

  it("makes the root its own scroller and reports the visible set on scroll", async () => {
    const onVisibleChange = vi.fn();
    const rendered = renderView(() => (
      <Waterfall items={ITEMS} height={200} gap={8} onVisibleChange={onVisibleChange} />
    ));
    const root = listOf(rendered);
    expect(root.getAttribute("style")).toBe("position: relative; overflow: auto; height: 200px;");
    stub(root, "clientHeight", 60);
    stub(root, "scrollTop", 0);

    root.dispatchEvent(new Event("scroll"));
    await frame();

    // "a" is 0-100, "b" 0-50, "c" 58-88: all three intersect [0, 60).
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    expect(onVisibleChange).toHaveBeenLastCalledWith(["a", "b", "c"]);
  });
});
