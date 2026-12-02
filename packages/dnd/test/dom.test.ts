/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { announceDrag, draggedPreview, measureRects, observeRects, startAutoscroll } from "../src/live/dom-helpers";
import type { MeasuredSource } from "../src/live/dom-helpers";

type Box = { x: number; y: number; width: number; height: number };

/** jsdom has no layout, so every element gets the box the test asks for. */
function elementWithRect(box: Box): HTMLElement {
  const element = document.createElement("div");
  element.getBoundingClientRect = () => {
    const rect = {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      top: box.y,
      left: box.x,
      right: box.x + box.width,
      bottom: box.y + box.height,
    };
    return { ...rect, toJSON: () => rect } as DOMRect;
  };
  document.body.append(element);
  return element;
}

function moveElement(element: HTMLElement, box: Box): void {
  element.getBoundingClientRect = () => {
    const rect = {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      top: box.y,
      left: box.x,
      right: box.x + box.width,
      bottom: box.y + box.height,
    };
    return { ...rect, toJSON: () => rect } as DOMRect;
  };
}

/** ResizeObserver does not exist in jsdom; this records what the seam does. */
class FakeResizeObserver {
  static created: FakeResizeObserver[] = [];
  readonly targets: Element[] = [];
  disconnected = false;
  private readonly callback: () => void;

  constructor(callback: () => void) {
    this.callback = callback;
    FakeResizeObserver.created.push(this);
  }

  observe(target: Element): void {
    this.targets.push(target);
  }

  unobserve(): void {}

  disconnect(): void {
    this.disconnected = true;
  }

  fire(): void {
    this.callback();
  }
}

const originalResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
  FakeResizeObserver.created = [];
  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  globalThis.ResizeObserver = originalResizeObserver;
});

describe("measureRects", () => {
  it("turns elements into plain id/rect pairs", () => {
    const first = elementWithRect({ x: 1, y: 2, width: 3, height: 4 });
    const second = elementWithRect({ x: 10, y: 0, width: 50, height: 20 });
    const sources: MeasuredSource[] = [
      { id: "a", element: first },
      { id: "b", element: second },
    ];

    expect(measureRects(sources)).toEqual([
      { id: "a", rect: { x: 1, y: 2, width: 3, height: 4 } },
      { id: "b", rect: { x: 10, y: 0, width: 50, height: 20 } },
    ]);
  });

  it("copies the DOMRect instead of handing the live object on", () => {
    const element = elementWithRect({ x: 0, y: 0, width: 10, height: 10 });
    const measured = measureRects([{ id: "a", element }]);
    const rect = measured[0]?.rect;
    expect(rect).not.toBe(element.getBoundingClientRect());
    expect(Object.keys(rect ?? {})).toEqual(["x", "y", "width", "height"]);
  });

  it("returns an empty list for no elements", () => {
    expect(measureRects([])).toEqual([]);
  });
});

describe("observeRects", () => {
  it("observes every element and reports on resize", () => {
    const element = elementWithRect({ x: 0, y: 0, width: 10, height: 10 });
    const seen: number[] = [];
    const dispose = observeRects([{ id: "a", element }], (items) => {
      seen.push(items[0]?.rect.width ?? -1);
    });

    expect(FakeResizeObserver.created).toHaveLength(1);
    expect(FakeResizeObserver.created[0]?.targets).toEqual([element]);

    moveElement(element, { x: 0, y: 0, width: 42, height: 10 });
    FakeResizeObserver.created[0]?.fire();
    expect(seen).toEqual([42]);

    dispose();
  });

  it("reports on scroll in any container, because scroll does not bubble", () => {
    const element = elementWithRect({ x: 0, y: 0, width: 10, height: 10 });
    let calls = 0;
    const dispose = observeRects([{ id: "a", element }], () => {
      calls += 1;
    });

    window.dispatchEvent(new Event("scroll"));
    expect(calls).toBe(1);

    dispose();
  });

  it("stops observing and reporting after dispose, twice safely", () => {
    const element = elementWithRect({ x: 0, y: 0, width: 10, height: 10 });
    let calls = 0;
    const dispose = observeRects([{ id: "a", element }], () => {
      calls += 1;
    });

    dispose();
    dispose();

    expect(FakeResizeObserver.created[0]?.disconnected).toBe(true);
    window.dispatchEvent(new Event("scroll"));
    FakeResizeObserver.created[0]?.fire();
    expect(calls).toBe(0);
  });

  it("survives a host without ResizeObserver", () => {
    // Safari before 13, jsdom, and SSR: the scroll and resize listeners still
    // keep measurements honest, and the seam must not throw.
    globalThis.ResizeObserver = undefined as unknown as typeof ResizeObserver;
    const element = elementWithRect({ x: 0, y: 0, width: 10, height: 10 });
    let calls = 0;
    const dispose = observeRects([{ id: "a", element }], () => {
      calls += 1;
    });

    window.dispatchEvent(new Event("resize"));
    expect(calls).toBe(1);
    dispose();
  });
});


describe("startAutoscroll", () => {
  it("scrolls a scrollable ancestor on the interval and reports the write", () => {
    vi.useFakeTimers();
    const container = elementWithRect({ x: 0, y: 0, width: 200, height: 100 });
    const row = elementWithRect({ x: 0, y: 0, width: 200, height: 30 });
    container.append(row);
    Object.defineProperty(container, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(container, "scrollHeight", { configurable: true, value: 400 });
    container.scrollTop = 100;

    let now = 0;
    let reports = 0;
    const stop = startAutoscroll({
      element: row,
      pointer: () => ({ x: 20, y: 5 }),
      clock: { now: () => now },
      onScroll: () => {
        reports += 1;
      },
    });

    now = 16;
    vi.advanceTimersByTime(16);
    expect(container.scrollTop).toBeLessThan(100);
    expect(reports).toBe(1);

    stop();
    const stoppedAt = container.scrollTop;
    now = 32;
    vi.advanceTimersByTime(16);
    expect(container.scrollTop).toBe(stoppedAt);
    expect(reports).toBe(1);
  });

  it("does not start scrolling a container that has no extra extent", () => {
    vi.useFakeTimers();
    const container = elementWithRect({ x: 0, y: 0, width: 200, height: 100 });
    const row = elementWithRect({ x: 0, y: 0, width: 200, height: 30 });
    container.append(row);
    Object.defineProperty(container, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(container, "scrollHeight", { configurable: true, value: 100 });
    container.scrollTop = 0;

    let now = 0;
    const stop = startAutoscroll({
      element: row,
      pointer: () => ({ x: 20, y: 5 }),
      clock: { now: () => now },
    });
    now = 16;
    vi.advanceTimersByTime(16);
    expect(container.scrollTop).toBe(0);
    stop();
  });
});

describe("draggedPreview", () => {
  it("applies the transform and restores the previous inline style", () => {
    const element = document.createElement("div");
    element.style.transform = "rotate(2deg)";
    element.style.willChange = "opacity";

    const preview = draggedPreview(element, { transform: "translate3d(0px, 10px, 0px)" });
    expect(element.style.transform).toBe("translate3d(0px, 10px, 0px)");
    expect(element.style.willChange).toBe("transform");

    preview.update("translate3d(0px, 20px, 0px)");
    expect(element.style.transform).toBe("translate3d(0px, 20px, 0px)");

    preview.dispose();
    expect(element.style.transform).toBe("rotate(2deg)");
    expect(element.style.willChange).toBe("opacity");
  });

  it("is idempotent and inert after dispose", () => {
    const element = document.createElement("div");
    const preview = draggedPreview(element, { transform: "translate3d(1px, 1px, 0px)" });

    preview.dispose();
    preview.dispose();
    preview.update("translate3d(9px, 9px, 0px)");

    expect(element.style.transform).toBe("");
  });
});

describe("announceDrag", () => {
  it("writes the message into the live region", () => {
    const live = document.createElement("div");
    announceDrag(live, "Row 2 of 3, position 2");
    expect(live.textContent).toBe("Row 2 of 3, position 2");
  });

  it("makes a repeated message a real change so it is announced again", () => {
    const live = document.createElement("div");
    const message = "Row 2 of 3, position 2";

    announceDrag(live, message);
    announceDrag(live, message);
    const repeated = live.textContent ?? "";
    expect(repeated).not.toBe(message);
    expect(repeated.replaceAll("\u200B", "")).toBe(message);

    // The next repeat alternates back, so every drop is an audible change.
    announceDrag(live, message);
    expect(live.textContent).toBe(message);
  });

  it("writes a new message plainly", () => {
    const live = document.createElement("div");
    announceDrag(live, "Row 2 of 3");
    announceDrag(live, "Row 3 of 3");
    expect(live.textContent).toBe("Row 3 of 3");
  });
});
