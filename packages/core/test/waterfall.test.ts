import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualScheduler } from "@ui-kit/motion";
import {
  layoutWaterfall,
  visibleWaterfallItems,
  waterfall,
  waterfallColumns,
  waterfallContentHeight,
} from "../src/components/waterfall";
import type { WaterfallItem } from "../src/components/waterfall";
import type { Child } from "../src/render";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof waterfall>;

const instances: Instance[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof waterfall>[0] = {}): Instance {
  const instance = waterfall(options);
  instances.push(instance);
  document.body.append(instance.element);
  return instance;
}

const ITEMS: WaterfallItem[] = [
  { id: "a", height: 100 },
  { id: "b", height: 50 },
  { id: "c", height: 30 },
  { id: "d", height: 20 },
];

function text(value: string): Child {
  return { tag: "div", children: [value] };
}

function items(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-part="item"]')];
}

function container(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[role="list"]');
  if (!element) {
    throw new Error("the waterfall rendered no container");
  }
  return element;
}

function setViewport(element: HTMLElement, scrollTop: number, clientHeight: number): void {
  Object.defineProperty(element, "scrollTop", { configurable: true, value: scrollTop });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: clientHeight });
}

function scroll(element: Element): void {
  element.dispatchEvent(new Event("scroll"));
}

describe("waterfall layout", () => {
  it("returns nothing for no items", () => {
    expect(layoutWaterfall([], 3, 8)).toEqual([]);
    expect(waterfallContentHeight([])).toBe(0);
  });

  it("places the first items in the first columns", () => {
    const placements = layoutWaterfall(ITEMS, 2, 0);
    expect(placements).toEqual([
      { id: "a", column: 0, top: 0, height: 100 },
      { id: "b", column: 1, top: 0, height: 50 },
      { id: "c", column: 1, top: 50, height: 30 },
      { id: "d", column: 1, top: 80, height: 20 },
    ]);
  });

  it("always picks the shortest column", () => {
    const placements = layoutWaterfall(ITEMS, 3, 0);
    // a fills column 0 (100), b column 1 (50), c column 2 (30); d picks the
    // shortest bottom, which is c's column.
    expect(placements.map((placement) => placement.column)).toEqual([0, 1, 2, 2]);
    expect(placements[3]?.top).toBe(30);
  });

  it("breaks ties to the leftmost column", () => {
    const placed = layoutWaterfall(
      [
        { id: "one", height: 10 },
        { id: "two", height: 10 },
        { id: "three", height: 10 },
      ],
      3,
      0,
    );
    expect(placed.map((placement) => placement.column)).toEqual([0, 1, 2]);
    const tie = layoutWaterfall(
      [
        { id: "one", height: 10 },
        { id: "two", height: 10 },
        { id: "three", height: 10 },
      ],
      2,
      0,
    );
    expect(tie.map((placement) => placement.column)).toEqual([0, 1, 0]);
  });

  it("adds the gap below every item, not above the first", () => {
    const placed = layoutWaterfall(
      [
        { id: "one", height: 10 },
        { id: "two", height: 10 },
      ],
      1,
      6,
    );
    expect(placed[0]?.top).toBe(0);
    expect(placed[1]?.top).toBe(16);
    expect(waterfallContentHeight(placed)).toBe(26);
  });

  it("normalises silly column counts and heights", () => {
    expect(waterfallColumns(0)).toBe(1);
    expect(waterfallColumns(-3)).toBe(1);
    expect(waterfallColumns(Number.NaN)).toBe(1);
    expect(waterfallColumns(2.9)).toBe(2);
    const placed = layoutWaterfall(
      [
        { id: "nan", height: Number.NaN },
        { id: "negative", height: -20 },
        { id: "infinite", height: Number.POSITIVE_INFINITY },
      ],
      1,
      Number.NaN,
    );
    expect(placed.map((placement) => placement.height)).toEqual([0, 0, 0]);
    expect(placed.map((placement) => placement.top)).toEqual([0, 0, 0]);
  });

  it("keeps input order in the result", () => {
    const shuffled: WaterfallItem[] = [
      { id: "tall", height: 300 },
      { id: "short", height: 10 },
      { id: "middle", height: 100 },
    ];
    const placed = layoutWaterfall(shuffled, 2, 4);
    expect(placed.map((placement) => placement.id)).toEqual(["tall", "short", "middle"]);
  });
});

describe("waterfall visibility", () => {
  const placements = layoutWaterfall(ITEMS, 2, 0);

  it("reports the items intersecting the scroll window", () => {
    expect(visibleWaterfallItems(placements, 0, 100)).toEqual(["a", "b", "c", "d"]);
    // "a" is 100 tall, so a window starting at 60 still intersects it.
    expect(visibleWaterfallItems(placements, 60, 50)).toEqual(["a", "c", "d"]);
    expect(visibleWaterfallItems(placements, 200, 50)).toEqual([]);
  });

  it("treats a zero viewport as seeing nothing", () => {
    expect(visibleWaterfallItems(placements, 0, 0)).toEqual([]);
    expect(visibleWaterfallItems(placements, 0, Number.NaN)).toEqual([]);
  });

  it("counts a box that starts exactly at the window's bottom edge as hidden", () => {
    expect(visibleWaterfallItems([{ id: "edge", column: 0, top: 100, height: 10 }], 0, 100)).toEqual(
      [],
    );
    expect(visibleWaterfallItems([{ id: "edge", column: 0, top: 100, height: 10 }], 99, 100)).toEqual([
      "edge",
    ]);
  });
});

describe("waterfall rendering", () => {
  it("renders a labelled list with a spacer of the content height", () => {
    mount({ items: ITEMS, label: "Cards" });
    flush();
    const element = container();
    expect(element.getAttribute("role")).toBe("list");
    expect(element.getAttribute("aria-label")).toBe("Cards");
    expect(element.getAttribute("data-columns")).toBe("2");
    expect(element.getAttribute("data-count")).toBe("4");
    const spacer = element.querySelector<HTMLElement>('[data-part="spacer"]');
    // Two columns with the default 8px gap: column 1 is 50 + 8 + 30 + 8 + 20.
    expect(spacer?.style.height).toBe("116px");
  });

  it("renders each item as a positioned listitem in its column", () => {
    mount({ items: ITEMS, columns: 2, gap: 0 });
    flush();
    const elements = items();
    expect(elements).toHaveLength(4);
    expect(elements[0]?.getAttribute("role")).toBe("listitem");
    expect(elements[0]?.getAttribute("data-id")).toBe("a");
    expect(elements[0]?.getAttribute("data-column")).toBe("0");
    expect(elements[0]?.getAttribute("style")).toContain("top: 0px");
    expect(elements[0]?.getAttribute("style")).toContain("left: 0%");
    expect(elements[0]?.getAttribute("style")).toContain("width: 50%");
    expect(elements[0]?.getAttribute("style")).toContain("height: 100px");
    expect(elements[2]?.getAttribute("data-column")).toBe("1");
    expect(elements[2]?.getAttribute("style")).toContain("top: 50px");
    expect(elements[2]?.getAttribute("style")).toContain("left: 50%");
  });

  it("puts the host children inside their items, in order", () => {
    mount({ items: ITEMS, children: [text("Alpha"), text("Beta")] });
    flush();
    const elements = items();
    expect(elements[0]?.textContent).toBe("Alpha");
    expect(elements[1]?.textContent).toBe("Beta");
    expect(elements[2]?.textContent).toBe("");
  });

  it("re-lays out when the columns change", () => {
    const instance = mount({ items: ITEMS, columns: 2, gap: 0 });
    flush();
    expect(items()[3]?.getAttribute("data-column")).toBe("1");
    instance.update({ items: ITEMS, columns: 3, gap: 0 });
    flush();
    expect(container().getAttribute("data-columns")).toBe("3");
    expect(items().map((item) => item.getAttribute("data-column"))).toEqual(["0", "1", "2", "2"]);
  });

  it("re-lays out when the gap changes", () => {
    const instance = mount({ items: ITEMS, columns: 1, gap: 0 });
    flush();
    expect(items()[1]?.getAttribute("style")).toContain("top: 100px");
    instance.update({ items: ITEMS, columns: 1, gap: 10 });
    flush();
    expect(items()[1]?.getAttribute("style")).toContain("top: 110px");
  });

  it("omits the label attribute when there is no name", () => {
    mount({ items: ITEMS });
    flush();
    expect(container().hasAttribute("aria-label")).toBe(false);
  });
});

describe("waterfall list semantics", () => {
  it("renders every item as a listitem of the whole set, directly under the list", () => {
    mount({ items: ITEMS, columns: 2, gap: 0 });
    flush();
    const element = container();
    const rows = items();
    expect(rows).toHaveLength(4);
    rows.forEach((row, index) => {
      expect(row.getAttribute("role")).toBe("listitem");
      expect(row.parentElement).toBe(element);
      expect(row.getAttribute("aria-setsize")).toBe("4");
      expect(row.getAttribute("aria-posinset")).toBe(String(index + 1));
    });
    // The spacer is geometry, not an item, and it follows the rows: no non-item
    // element sits between the list and its listitems.
    const spacer = element.querySelector('[data-part="spacer"]');
    expect(spacer?.getAttribute("role")).toBeNull();
    expect(spacer?.getAttribute("aria-hidden")).toBe("true");
    expect(element.lastElementChild).toBe(spacer);
    expect(element.querySelector('[data-part="spacer"] [role="listitem"]')).toBeNull();
  });

  it("keeps the set size in step with the items", () => {
    const instance = mount({ items: ITEMS });
    flush();
    instance.update({ items: ITEMS.slice(0, 2) });
    flush();
    expect(items().map((row) => row.getAttribute("aria-setsize"))).toEqual(["2", "2"]);
    expect(items().map((row) => row.getAttribute("aria-posinset"))).toEqual(["1", "2"]);
  });
});

describe("waterfall height", () => {
  const MANY: WaterfallItem[] = Array.from({ length: 10 }, (_, index) => ({
    id: "i" + String(index),
    height: 100,
  }));

  it("grows to its content when height is 0", () => {
    mount({ items: MANY, columns: 1, gap: 0 });
    flush();
    const element = container();
    // No inline height: the root is as tall as the spacer, so the page scrolls.
    expect(element.getAttribute("style")).not.toContain("height:");
    expect(element.querySelector<HTMLElement>('[data-part="spacer"]')?.style.height).toBe(
      "1000px",
    );
  });

  it("becomes a scroll container with a positive height", () => {
    mount({ items: MANY, columns: 1, gap: 0, height: 200 });
    flush();
    expect(container().getAttribute("style")).toContain("height: 200px");
  });

  it("reports the visible set on scroll when it is a scroll container", () => {
    const scheduler = createManualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({
      items: MANY,
      columns: 1,
      gap: 0,
      height: 200,
      scheduler,
      onVisibleChange,
    });
    flush();
    // The height prop is what makes the root a scroller; jsdom has no layout, so
    // the box is declared the way the browser would measure it.
    setViewport(instance.element, 0, 200);
    scroll(instance.element);
    scheduler.advance(16);
    expect(onVisibleChange).toHaveBeenLastCalledWith(["i0", "i1"]);

    setViewport(instance.element, 500, 200);
    scroll(instance.element);
    scheduler.advance(16);
    expect(onVisibleChange).toHaveBeenLastCalledWith(["i5", "i6"]);
  });
});

describe("waterfall visibility reporting", () => {
  it("reports the visible ids once per changed scroll frame", () => {
    const scheduler = createManualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ items: ITEMS, columns: 2, gap: 0, scheduler, onVisibleChange });
    flush();
    setViewport(instance.element, 0, 100);

    scroll(instance.element);
    expect(onVisibleChange).not.toHaveBeenCalled();
    scheduler.advance(16);
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    expect(onVisibleChange).toHaveBeenLastCalledWith(["a", "b", "c", "d"]);

    scroll(instance.element);
    scheduler.advance(16);
    // The same set again is not a change, so nothing is reported.
    expect(onVisibleChange).toHaveBeenCalledTimes(1);

    setViewport(instance.element, 60, 50);
    scroll(instance.element);
    scheduler.advance(16);
    expect(onVisibleChange).toHaveBeenCalledTimes(2);
    expect(onVisibleChange).toHaveBeenLastCalledWith(["a", "c", "d"]);
  });

  it("coalesces several scroll events in one frame", () => {
    const scheduler = createManualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ items: ITEMS, columns: 2, gap: 0, scheduler, onVisibleChange });
    flush();
    setViewport(instance.element, 0, 60);
    scroll(instance.element);
    scroll(instance.element);
    scroll(instance.element);
    scheduler.advance(16);
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
  });

  it("drops a queued frame when disposed", () => {
    const scheduler = createManualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ items: ITEMS, columns: 2, gap: 0, scheduler, onVisibleChange });
    flush();
    setViewport(instance.element, 0, 60);
    scroll(instance.element);
    instance.dispose();
    scheduler.advance(16);
    expect(onVisibleChange).not.toHaveBeenCalled();
  });

  it("keeps a partially visible item in the set", () => {
    const scheduler = createManualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ items: ITEMS, columns: 2, gap: 0, scheduler, onVisibleChange });
    flush();
    setViewport(instance.element, 90, 15);
    scroll(instance.element);
    scheduler.advance(16);
    // a ends at 100 and d starts at 80; both intersect the 90..105 window.
    expect(onVisibleChange).toHaveBeenLastCalledWith(["a", "d"]);
  });

  it("stops listening after the host removes the instance", () => {
    const scheduler = createManualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ items: ITEMS, columns: 2, gap: 0, scheduler, onVisibleChange });
    flush();
    const element = instance.element;
    instance.dispose();
    setViewport(element, 0, 100);
    scroll(element);
    scheduler.advance(16);
    expect(onVisibleChange).not.toHaveBeenCalled();
  });
});
