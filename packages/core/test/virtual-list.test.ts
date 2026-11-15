// The virtual list is a binding layer, so these tests assert the seam: what the
// DOM shows for a given scroll position, which nodes survive a scroll, and what
// stops happening after a dispose. The window maths itself is @ui-kit/virtual's
// tests; this file never asserts one of its internal numbers without a DOM fact
// next to it.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { virtualList } from "../src/components/virtual-list";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof virtualList>;
type Options = NonNullable<Parameters<typeof virtualList>[0]>;

const instances: Instance[] = [];

// Scroll work is batched through a scheduler frame, so a test has to wait one
// before the range lands. jsdom has requestAnimationFrame only in visual mode
// (the test environment enables it); the fallback keeps the helper honest in an
// environment that does not.
const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 25);
  });

const settle = (): void => {
  flush();
};

function mount(options: Options = {}): Instance {
  const instance = virtualList(options);
  document.body.append(instance.element);
  // jsdom has no layout: a scroller reports 0 for both numbers a virtualizer
  // needs. Stub the box with the height prop, which is what a browser with a
  // 300px-tall list would measure.
  Object.defineProperty(instance.element, "clientHeight", {
    value: options.height ?? 300,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(instance.element, "scrollTop", {
    value: 0,
    configurable: true,
    writable: true,
  });
  instances.push(instance);
  return instance;
}

function rescope(instance: Instance, height: number): void {
  Object.defineProperty(instance.element, "clientHeight", {
    value: height,
    configurable: true,
    writable: true,
  });
}

// update() refills defaults for anything left out, so a test that changes one
// prop passes the rest back explicitly - the same way an adapter would.
function update(instance: Instance, patch: Options): void {
  instance.update({ ...instance.props(), ...patch });
  settle();
}

function scrollTo(instance: Instance, top: number): void {
  instance.element.scrollTop = top;
  instance.element.dispatchEvent(new Event("scroll"));
}

const rows = (instance: Instance): HTMLElement[] => [
  ...instance.element.querySelectorAll<HTMLElement>("[data-index]"),
];

const indexes = (instance: Instance): number[] =>
  rows(instance).map((element) => Number(element.getAttribute("data-index")));

const row = (instance: Instance, index: number): HTMLElement | null =>
  instance.element.querySelector<HTMLElement>('[data-index="' + index + '"]');

const visible = (instance: Instance): string | null =>
  instance.element.getAttribute("data-visible");

const styleOf = (element: Element | null): string => element?.getAttribute("style") ?? "";

const spacerOf = (instance: Instance): Element | null =>
  instance.element.querySelector('[data-part="spacer"]');

const range = (start: number, end: number): number[] =>
  Array.from({ length: end - start }, (_, offset) => start + offset);

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

describe("rendering", () => {
  it("renders a scroll container with the ARIA a windowed list needs", () => {
    const instance = mount({ count: 100, label: "Results" });
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("list");
    expect(element.getAttribute("tabindex")).toBe("0");
    expect(element.getAttribute("aria-label")).toBe("Results");
    // aria-rowcount is a table/grid attribute, never a list one: the set is
    // described on the items instead.
    expect(element.hasAttribute("aria-rowcount")).toBe(false);
    expect(visible(instance)).toBe("0-13");
    expect(styleOf(element)).toContain("height: 300px");
    expect(styleOf(element)).toContain("overflow: auto");
  });

  it("renders each row as a listitem of the whole set, directly under the list", () => {
    const instance = mount({ count: 100 });
    const element = instance.element;
    const rendered = rows(instance);
    expect(rendered.length).toBeGreaterThan(0);
    for (const node of rendered) {
      expect(node.getAttribute("role")).toBe("listitem");
      // Direct children: a spacer wrapper between the list and its items is what
      // made the first version's rows invisible to a screen reader.
      expect(node.parentElement).toBe(element);
      expect(node.getAttribute("aria-setsize")).toBe("100");
      const posinset = Number(node.getAttribute("aria-posinset"));
      const index = Number(node.getAttribute("data-index"));
      expect(posinset).toBe(index + 1);
    }
    // The spacer is geometry, not an item, and it comes after the rows: no
    // non-item element sits between the list and its listitems.
    const spacer = spacerOf(instance);
    expect(spacer).not.toBeNull();
    expect(spacer?.getAttribute("role")).toBeNull();
    expect(spacer?.getAttribute("aria-hidden")).toBe("true");
    expect(element.lastElementChild).toBe(spacer);
    expect(element.querySelector('[data-part="spacer"] [role="listitem"]')).toBeNull();
  });

  it("has no accessible name until the host gives one", () => {
    const instance = mount({ count: 3 });
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("renders only the window and reserves the height of the whole list", () => {
    const instance = mount({ count: 100 });
    // 100 rows of 32px: the scrollbar describes the data, the DOM describes the
    // viewport plus overscan (3 rows each side of 10 visible ones).
    const spacer = spacerOf(instance);
    expect(styleOf(spacer)).toBe("position: relative; height: 3200px;");
    expect(indexes(instance)).toEqual(range(0, 13));
    expect(styleOf(rows(instance)[0] ?? null)).toContain("height: 32px");
    expect(styleOf(rows(instance)[0] ?? null)).toContain("top: 0px");
    expect(styleOf(rows(instance)[3] ?? null)).toContain("top: 96px");
  });

  it("windows with the overscan prop on both sides", async () => {
    const instance = mount({ count: 100, overscan: 1 });
    scrollTo(instance, 320);
    await frame();
    settle();
    // Rows 10-19 are visible at 320px; one extra row on each side.
    expect(indexes(instance)).toEqual(range(9, 21));
    expect(visible(instance)).toBe("9-21");
  });

  it("renders an empty state when there is no data", () => {
    const instance = mount({ count: 0 });
    expect(indexes(instance)).toEqual([]);
    expect(instance.element.querySelector("[data-empty]")).not.toBeNull();
    expect(visible(instance)).toBe("0-0");
    expect(instance.element.querySelectorAll('[role="listitem"]')).toHaveLength(0);
    expect(styleOf(spacerOf(instance))).toContain("height: 0px");
  });

  it("replaces the empty state when data arrives", () => {
    const instance = mount({ count: 0 });
    update(instance, { count: 3 });
    expect(instance.element.querySelector("[data-empty]")).toBeNull();
    expect(indexes(instance)).toEqual([0, 1, 2]);
  });

  it("normalises a count that is not a whole number of rows", () => {
    // NaN from a failed fetch and a negative from a filter are data, not a
    // programming error: they clamp to no rows instead of throwing mid-render,
    // and the ARIA agrees with the window rather than with the prop.
    const nan = mount({ count: Number.NaN });
    expect(indexes(nan)).toEqual([]);
    expect(nan.element.querySelectorAll('[role="listitem"]')).toHaveLength(0);
    expect(nan.element.querySelector("[data-empty]")).not.toBeNull();

    const negative = mount({ count: -5 });
    expect(indexes(negative)).toEqual([]);
    expect(negative.element.querySelectorAll('[role="listitem"]')).toHaveLength(0);

    const fraction = mount({ count: 2.9 });
    expect(indexes(fraction)).toEqual([0, 1]);
    // The set size the ARIA reports is the normalised count, not the prop.
    expect(rows(fraction)[0]?.getAttribute("aria-setsize")).toBe("2");
  });
});

describe("scrolling", () => {
  it("updates the window when the scroller scrolls", async () => {
    const instance = mount({ count: 100 });
    expect(visible(instance)).toBe("0-13");

    scrollTo(instance, 128);
    await frame();
    settle();

    expect(visible(instance)).toBe("1-17");
    expect(indexes(instance)).toEqual(range(1, 17));
    expect(instance.api.visibleRange()).toEqual({ start: 1, end: 17 });
    // The window starts one row in, so the first row's absolute offset is one row.
    expect(styleOf(rows(instance)[0] ?? null)).toContain("top: 32px");
  });

  it("coalesces a burst of scroll events into one frame", async () => {
    const instance = mount({ count: 100 });
    scrollTo(instance, 128);
    scrollTo(instance, 320);
    // The frame has not run yet, so the window is still the one the props describe.
    expect(visible(instance)).toBe("0-13");

    await frame();
    settle();
    // Only the final scroll position is turned into a range, which is what keeps
    // momentum scrolling from computing a window per event.
    expect(visible(instance)).toBe("7-23");
    expect(indexes(instance)).toEqual(range(7, 23));
  });

  it("keeps the rows that stay visible, and the content a host put in them", async () => {
    const instance = mount({ count: 100 });
    const fifth = row(instance, 5);
    expect(fifth).not.toBeNull();
    const content = document.createElement("span");
    content.textContent = "row five";
    fifth?.append(content);

    scrollTo(instance, 128);
    await frame();
    settle();

    // Rows 1-12 are in both windows: same nodes, same content, no re-creation.
    expect(row(instance, 5)).toBe(fifth);
    expect(fifth?.contains(content)).toBe(true);
    expect(indexes(instance)).toEqual(range(1, 17));
  });

  it("removes the rows that leave the window", async () => {
    const instance = mount({ count: 100 });
    const first = row(instance, 0);
    scrollTo(instance, 128);
    await frame();
    settle();
    expect(row(instance, 0)).toBeNull();
    expect(first?.isConnected).toBe(false);
  });

  it("moves the scroller and the window with scrollToIndex", () => {
    const instance = mount({ count: 100 });
    instance.api.scrollToIndex(10);
    settle();
    expect(instance.element.scrollTop).toBe(320);
    expect(visible(instance)).toBe("7-23");
    expect(row(instance, 10)).not.toBeNull();
    expect(instance.api.visibleRange()).toEqual({ start: 7, end: 23 });
  });

  it("aligns scrollToIndex to the centre or the end", () => {
    const centred = mount({ count: 100 });
    centred.api.scrollToIndex(10, "center");
    settle();
    expect(centred.element.scrollTop).toBe(186);
    expect(visible(centred)).toBe("2-19");

    const ended = mount({ count: 100 });
    ended.api.scrollToIndex(10, "end");
    settle();
    expect(ended.element.scrollTop).toBe(52);
    expect(visible(ended)).toBe("0-14");
  });

  it("clamps scrollToIndex to the list and the scrollable range", () => {
    const instance = mount({ count: 100 });
    instance.api.scrollToIndex(10_000);
    settle();
    expect(instance.element.scrollTop).toBe(2900);
    expect(visible(instance)).toBe("87-100");

    instance.api.scrollToIndex(-5);
    settle();
    expect(instance.element.scrollTop).toBe(0);
    expect(visible(instance)).toBe("0-13");
  });

  it("does nothing for an empty list", () => {
    const instance = mount({ count: 0 });
    instance.api.scrollToIndex(3);
    settle();
    expect(instance.element.scrollTop).toBe(0);
    expect(visible(instance)).toBe("0-0");
  });
});

describe("prop changes", () => {
  it("re-windows when the count changes", () => {
    const instance = mount({ count: 100 });
    expect(indexes(instance)).toHaveLength(13);

    update(instance, { count: 5 });
    expect(rows(instance)[0]?.getAttribute("aria-setsize")).toBe("5");
    expect(rows(instance)[4]?.getAttribute("aria-posinset")).toBe("5");
    expect(indexes(instance)).toEqual(range(0, 5));
    expect(visible(instance)).toBe("0-5");
    expect(styleOf(spacerOf(instance))).toContain("height: 160px");

    update(instance, { count: 100 });
    expect(indexes(instance)).toHaveLength(13);
  });

  it("re-windows when the row height changes", () => {
    const instance = mount({ count: 100 });
    update(instance, { itemSize: 40 });
    // A 40px row puts the viewport's bottom edge at row 7.5, so rows 0-7 are
    // visible and overscan adds three more.
    expect(indexes(instance)).toEqual(range(0, 11));
    expect(visible(instance)).toBe("0-11");
    expect(styleOf(rows(instance)[0] ?? null)).toContain("height: 40px");
    expect(styleOf(spacerOf(instance))).toContain("height: 4000px");
  });

  it("sizes the scroller from the height prop and measures the box after that", () => {
    const instance = mount({ count: 100 });
    // A list that becomes 200px tall: the element's box is the truth once it has
    // one, so the assertion is about the box, not just the prop.
    rescope(instance, 200);
    instance.update({ ...instance.props(), height: 200 });
    settle();
    expect(styleOf(instance.element)).toContain("height: 200px");
    expect(visible(instance)).toBe("0-10");
  });

  it("rebuilds the binding when the overscan changes", async () => {
    const instance = mount({ count: 100, overscan: 1 });
    scrollTo(instance, 320);
    await frame();
    settle();
    expect(visible(instance)).toBe("9-21");

    update(instance, { overscan: 3 });
    expect(visible(instance)).toBe("7-23");

    // The rebuilt virtualizer measures with the new overscan, not the one it was
    // first constructed with.
    scrollTo(instance, 100);
    await frame();
    settle();
    expect(visible(instance)).toBe("0-16");
  });
});

describe("dispose", () => {
  it("stops listening to scroll", async () => {
    const instance = mount({ count: 100 });
    scrollTo(instance, 320);
    await frame();
    settle();
    expect(visible(instance)).toBe("7-23");

    instance.dispose();
    scrollTo(instance, 0);
    await frame();
    settle();

    // The scroller moved; the listener that turned that into a window is gone.
    expect(instance.element.scrollTop).toBe(0);
    expect(visible(instance)).toBe("7-23");
    expect(indexes(instance)).toEqual(range(7, 23));
  });

  it("stops driving the scroller", () => {
    const instance = mount({ count: 100 });
    instance.dispose();
    instance.api.scrollToIndex(10);
    expect(instance.element.scrollTop).toBe(0);
    expect(instance.api.visibleRange()).toEqual({ start: 0, end: 13 });
  });
});
describe("virtual-list row content", () => {
  it("reads row content from renderRow, by data index", () => {
    const instance = virtualList({
      count: 100,
      itemSize: 20,
      height: 200,
      label: "Rows",
      renderRow: (index) => ["Row " + index],
    });
    document.body.append(instance.element);
    flush();
    const rows = Array.from(instance.element.querySelectorAll('[data-index]')) as HTMLElement[];
    expect(rows.length).toBeGreaterThan(0);
    const first = rows[0]!;
    expect(first.textContent).toBe("Row " + first.dataset["index"]);
    instance.dispose();
    instance.element.remove();
  });

  it("leaves the row empty when no renderRow is given", () => {
    const instance = virtualList({ count: 10, itemSize: 20, height: 200, label: "Rows" });
    document.body.append(instance.element);
    flush();
    const row = instance.element.querySelector('[data-index]') as HTMLElement;
    expect(row.textContent).toBe("");
    instance.dispose();
    instance.element.remove();
  });

  it("keeps the element children renderRow returns, and their keyed identity", () => {
    const instance = virtualList({
      count: 50,
      itemSize: 20,
      height: 200,
      label: "Rows",
      renderRow: (index) => [{ tag: "span", attrs: { "data-cell": index }, children: ["#" + index] }],
    });
    document.body.append(instance.element);
    flush();
    const span = instance.element.querySelector("[data-cell]") as HTMLElement;
    expect(span.textContent).toBe("#" + span.dataset["cell"]);
    instance.dispose();
    instance.element.remove();
  });
});
