// Composition proof: a long activity feed with no virtual-list primitive.
// createVirtualizer owns which rows may exist and the scroller's geometry;
// bindSelection owns what a press means; the host owns the rows and re-syncs
// selection after each window render.

import { bindSelection } from "@bevelo/core";
import { createVirtualizer } from "@bevelo/virtual";
import type { VirtualSnapshot, Virtualizer } from "@bevelo/virtual";
import { afterEach, describe, expect, it } from "vite-plus/test";

const wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

function click(target: Element, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
}

/** A 100 px tall scroller; jsdom has no layout, so scroll offsets live in `backing`. */
function stubScroller(): { el: HTMLElement; backing: { top: number } } {
  const backing = { top: 0 };
  const el = document.createElement("div");
  for (const [key, get] of Object.entries<() => number>({
    scrollTop: () => backing.top,
    scrollLeft: () => 0,
    clientHeight: () => 100,
    clientWidth: () => 300,
  })) {
    Object.defineProperty(el, key, { configurable: true, get });
  }
  el.scrollTo = ((options: ScrollToOptions) => {
    if (options.top !== undefined) backing.top = options.top;
    el.dispatchEvent(new Event("scroll"));
  }) as typeof el.scrollTo;
  document.body.append(el);
  return { el, backing };
}

function renderFeed(count = 1000, itemSize = 20) {
  const { el: scroller, backing } = stubScroller();
  let renders = 0;
  const virtualizer: Virtualizer = createVirtualizer({
    scroller,
    count,
    key: (index) => `row-${index}`,
    estimate: itemSize,
    overscan: 1,
  });
  const selection = bindSelection(scroller, { itemSelector: '[role="option"]' });

  const render = (snapshot: VirtualSnapshot): void => {
    renders += 1;
    scroller.innerHTML = "";
    for (const item of snapshot.items) {
      const row = document.createElement("div");
      row.setAttribute("role", "option");
      row.dataset["index"] = String(item.index);
      row.dataset["key"] = item.key;
      row.dataset["value"] = item.key;
      row.textContent = `Row ${item.index}`;
      row.style.position = "absolute";
      row.style.transform = `translateY(${item.start}px)`;
      scroller.append(row);
    }
    const spacer = document.createElement("div");
    spacer.setAttribute("aria-hidden", "true");
    spacer.style.height = `${snapshot.total}px`;
    scroller.append(spacer);
    // The window replaced the DOM; selection is a separate behavior and its
    // attributes must be re-expressed on the rows that now exist.
    selection.sync();
  };
  const stop = virtualizer.subscribe(() => render(virtualizer.get()));
  render(virtualizer.get());

  return {
    scroller,
    selection,
    virtualizer,
    stop,
    renders: () => renders,
    indices: () =>
      [...scroller.querySelectorAll<HTMLElement>('[role="option"]')].map((row) => Number(row.dataset["index"])),
    scroll(top: number) {
      backing.top = top;
      scroller.dispatchEvent(new Event("scroll"));
    },
    row(index: number) {
      const element = scroller.querySelector<HTMLElement>(`[data-index="${index}"]`);
      if (element === null) throw new Error(`row ${index} is outside the rendered window`);
      return element;
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("virtualizer composition", () => {
  it("renders only the window once the scroller is read", async () => {
    const feed = renderFeed();
    await wait();
    expect(feed.indices()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(feed.virtualizer.get().total).toBe(20_000);
    expect(feed.scroller.querySelector('[aria-hidden="true"]')?.getAttribute("style")).toContain("20000px");
    feed.virtualizer.dispose();
  });

  it("batches a scroll burst into one window render", async () => {
    const feed = renderFeed();
    await wait();
    const initialRenders = feed.renders();
    feed.scroll(390);
    feed.scroll(400);
    expect(feed.renders()).toBe(initialRenders);
    await wait();
    expect(feed.renders()).toBe(initialRenders + 1);
    expect(feed.indices()).toEqual([19, 20, 21, 22, 23, 24, 25]);
    feed.virtualizer.dispose();
  });

  it("scrollToIndex writes the scroller in a frame and renders the target window", async () => {
    const feed = renderFeed();
    feed.virtualizer.scrollToIndex(40, { align: "start" });
    await wait(100);
    expect(feed.scroller.scrollTop).toBe(800);
    expect(feed.indices()).toEqual([39, 40, 41, 42, 43, 44, 45]);
    feed.virtualizer.dispose();
  });

  it("selection survives rows leaving and returning because each behavior owns a different fact", async () => {
    const feed = renderFeed();
    await wait();
    click(feed.row(1));
    expect(feed.selection.selection().ids).toEqual(["row-1"]);

    feed.virtualizer.scrollToIndex(40, { align: "start" });
    await wait(100);
    expect(feed.scroller.querySelector('[data-index="1"]')).toBeNull();
    expect(feed.selection.selection().ids).toEqual(["row-1"]);

    feed.virtualizer.scrollToIndex(0, { align: "start" });
    await wait(100);
    expect(feed.row(1).getAttribute("aria-selected")).toBe("true");
    expect(feed.row(0).getAttribute("aria-selected")).toBe("false");
    feed.virtualizer.dispose();
  });

  it("dispose stops scroll observation without touching host markup", async () => {
    const feed = renderFeed();
    await wait();
    const before = feed.renders();
    feed.virtualizer.dispose();
    feed.scroll(200);
    await wait();
    expect(feed.renders()).toBe(before);
    expect(feed.scroller.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
  });
});
