// Eleventh composition proof: a long activity feed with no virtual-list
// primitive. createVirtualizer owns which rows may exist and the scroller's
// geometry; bindSelection owns what a press means; the host owns the rows and
// re-syncs selection after each window render.

import { bindSelection } from "@bevelo/core";
import { createVirtualizer } from "@bevelo/virtual";
import type { Range, Scheduler, Virtualizer } from "@bevelo/virtual";
import { afterEach, describe, expect, it } from "vite-plus/test";

interface TestScheduler extends Scheduler {
  advance(ms: number): void;
  pending(): number;
}

function createTestScheduler(): TestScheduler {
  let now = 0;
  let nextHandle = 1;
  const queue = new Map<number, (now: number) => void>();
  return {
    now: () => now,
    request(callback) {
      const handle = nextHandle;
      nextHandle += 1;
      queue.set(handle, callback);
      return handle;
    },
    cancel(handle) {
      queue.delete(handle);
    },
    advance(ms) {
      now += ms;
      const due = [...queue.values()];
      queue.clear();
      for (const callback of due) callback(now);
    },
    pending: () => queue.size,
  };
}

function click(target: Element, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
}

function renderFeed(options: { readonly count?: number; readonly itemSize?: number } = {}) {
  const count = options.count ?? 1000;
  const itemSize = options.itemSize ?? 20;
  const scheduler = createTestScheduler();
  const scroller = document.createElement("div");
  Object.defineProperty(scroller, "clientHeight", { value: 100, configurable: true });
  document.body.append(scroller);

  let range: Range | undefined;
  let renders = 0;
  let selection: ReturnType<typeof bindSelection>;
  let virtualizer: Virtualizer;

  const indices = (): number[] =>
    [...scroller.querySelectorAll<HTMLElement>('[role="option"]')].map((row) => Number(row.dataset["index"]));

  const render = (next: Range): void => {
    range = next;
    renders += 1;
    scroller.innerHTML = "";
    for (let index = next.start; index < next.end; index += 1) {
      const row = document.createElement("div");
      row.setAttribute("role", "option");
      row.dataset["index"] = String(index);
      row.dataset["value"] = `row-${index}`;
      row.textContent = `Row ${index}`;
      row.style.position = "absolute";
      row.style.transform = `translateY(${next.offset + (index - next.start) * itemSize}px)`;
      scroller.append(row);
    }
    const spacer = document.createElement("div");
    spacer.setAttribute("aria-hidden", "true");
    spacer.style.height = `${next.total}px`;
    scroller.append(spacer);
    // The window replaced the DOM; selection is a separate behavior and its
    // attributes must be re-expressed on the rows that now exist.
    selection.sync();
  };

  virtualizer = createVirtualizer(scroller, {
    count: () => count,
    itemSize,
    overscan: 1,
    scheduler,
    onRange: render,
  });
  selection = bindSelection(scroller, { itemSelector: '[role="option"]' });

  return {
    scroller,
    scheduler,
    selection,
    virtualizer,
    indices,
    range: () => range,
    renders: () => renders,
    update: () => virtualizer.update(),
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
  it("emits no range before the host's first update, then renders only the window", () => {
    const feed = renderFeed();
    expect(feed.scroller.querySelectorAll('[role="option"]')).toHaveLength(0);

    feed.update();
    expect(feed.indices()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(feed.range()?.total).toBe(20_000);
    expect(feed.scroller.querySelector('[aria-hidden="true"]')?.getAttribute("style")).toContain("20000px");
  });

  it("batches a scroll burst into one window render", () => {
    const feed = renderFeed();
    feed.update();
    const initialRenders = feed.renders();

    feed.scroller.scrollTop = 390;
    feed.scroller.dispatchEvent(new Event("scroll"));
    feed.scroller.scrollTop = 400;
    feed.scroller.dispatchEvent(new Event("scroll"));
    expect(feed.renders()).toBe(initialRenders);

    feed.scheduler.advance(16);
    expect(feed.renders()).toBe(initialRenders + 1);
    expect(feed.indices()).toEqual([19, 20, 21, 22, 23, 24, 25]);
  });

  it("scrollToIndex writes the scroller and reports the window even without a scroll event", () => {
    const feed = renderFeed();
    feed.update();
    feed.virtualizer.scrollToIndex(40, "start");

    expect(feed.scroller.scrollTop).toBe(800);
    expect(feed.indices()).toEqual([39, 40, 41, 42, 43, 44, 45]);
  });

  it("measureElement replaces the estimate in the geometry the host renders", () => {
    const feed = renderFeed();
    feed.update();
    const row = feed.row(1);
    Object.defineProperty(row, "getBoundingClientRect", {
      value: () => ({ height: 60 }),
      configurable: true,
    });

    feed.virtualizer.measureElement(row);
    expect(feed.virtualizer.sizeOf(1)).toBe(60);
    expect(feed.virtualizer.getTotalSize()).toBe(20_040);
    expect(feed.virtualizer.offsetOf(2)).toBe(80);
  });

  it("selection survives rows leaving and returning because each behavior owns a different fact", () => {
    const feed = renderFeed();
    feed.update();
    click(feed.row(1));
    expect(feed.selection.selection().ids).toEqual(["row-1"]);

    feed.virtualizer.scrollToIndex(40, "start");
    expect(feed.scroller.querySelector('[data-index="1"]')).toBeNull();
    expect(feed.selection.selection().ids).toEqual(["row-1"]);

    feed.virtualizer.scrollToIndex(0, "start");
    expect(feed.row(1).getAttribute("aria-selected")).toBe("true");
    expect(feed.row(0).getAttribute("aria-selected")).toBe("false");
  });

  it("destroy stops scroll observation without touching host markup", () => {
    const feed = renderFeed();
    feed.update();
    const before = feed.renders();
    feed.virtualizer.destroy();

    feed.scroller.scrollTop = 200;
    feed.scroller.dispatchEvent(new Event("scroll"));
    feed.scheduler.advance(16);
    expect(feed.renders()).toBe(before);
    expect(feed.scroller.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
  });
});
