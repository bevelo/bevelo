// Thirteenth composition proof: a time-wheel with no scroll-picker primitive.
// bindScrollPicker owns wheel/pointer samples, rest detection, fling settling
// and interruptible motion; the host owns the ticks and writes each transform
// directly from the snapshot. A click is only host policy: focus or activate a
// row, then ask the behavior for its index.

import { bindScrollPicker } from "@ui-kit/core";
import type { ScrollPickerBinding, ScrollPickerSnapshot } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

interface TestScheduler {
  now(): number;
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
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
      const target = now + ms;
      while (now < target) {
        now = Math.min(now + 16, target);
        const due = [...queue.values()];
        queue.clear();
        for (const callback of due) callback(now);
      }
    },
    pending: () => queue.size,
  };
}

function wheel(target: Element, deltaY: number, init: WheelEventInit = {}): WheelEvent {
  const event = new WheelEvent("wheel", {
    deltaY,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function pointer(
  target: Element,
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
  init: { readonly pointerId?: number; readonly clientY?: number; readonly clientX?: number; readonly button?: number } = {},
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
  Object.defineProperty(event, "pointerType", { value: "touch" });
  target.dispatchEvent(event);
}

interface PickerHarness {
  readonly container: HTMLElement;
  readonly behavior: ScrollPickerBinding;
  readonly scheduler: TestScheduler;
  readonly changes: readonly number[];
  readonly snapshots: readonly ScrollPickerSnapshot[];
  rows(): HTMLElement[];
  row(index: number): HTMLElement | undefined;
}

function renderPicker(options: {
  readonly count?: number | (() => number);
  readonly initialIndex?: number;
  readonly wrap?: boolean;
  readonly isDisabled?: (index: number) => boolean;
  readonly reducedMotion?: () => boolean;
} = {}): PickerHarness {
  const step = 20;
  const scheduler = createTestScheduler();
  const container = document.createElement("div");
  Object.defineProperty(container, "clientHeight", { value: 100, configurable: true });
  document.body.append(container);
  const changes: number[] = [];
  const snapshots: ScrollPickerSnapshot[] = [];

  const render = (snapshot: ScrollPickerSnapshot): void => {
    snapshots.push(snapshot);
    const wanted = new Set(snapshot.ticks.map((tick) => tick.index));
    for (const row of [...container.querySelectorAll<HTMLElement>("[data-index]")]) {
      if (!wanted.has(Number(row.dataset["index"]))) row.remove();
    }
    for (const tick of snapshot.ticks) {
      let row = container.querySelector<HTMLElement>(`[data-index="${tick.index}"]`);
      if (row === null) {
        row = document.createElement("div");
        row.dataset["index"] = String(tick.index);
        row.textContent = `Value ${tick.index}`;
        row.addEventListener("click", () => behavior.setIndex(tick.index));
        container.append(row);
      }
      row.style.transform = `translateY(${tick.offset * step}px)`;
      row.toggleAttribute("data-active", tick.index === snapshot.activeIndex);
    }
  };

  const behavior = bindScrollPicker(container, {
    count: options.count ?? 10,
    step,
    radius: 2,
    initialIndex: options.initialIndex ?? 2,
    ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
    ...(options.isDisabled === undefined ? {} : { isDisabled: options.isDisabled }),
    ...(options.reducedMotion === undefined ? {} : { reducedMotion: options.reducedMotion }),
    scheduler,
    onMotion: render,
    onChange: (index) => changes.push(index),
  });

  return {
    container,
    behavior,
    scheduler,
    changes,
    snapshots,
    rows: () => [...container.querySelectorAll<HTMLElement>("[data-index]")],
    row: (index) => container.querySelector<HTMLElement>(`[data-index="${index}"]`) ?? undefined,
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("scroll-picker composition", () => {
  it("starts at the initial value and gives the host live tick offsets to render", () => {
    const picker = renderPicker({ initialIndex: 2 });
    expect(picker.behavior.index()).toBe(2);
    expect(picker.behavior.position()).toBe(2);
    expect(picker.behavior.phase()).toBe("idle");
    expect(picker.rows().map((row) => Number(row.dataset["index"]))).toEqual([0, 1, 2, 3, 4]);
    expect(picker.row(2)?.style.transform).toBe("translateY(0px)");
    expect(picker.row(0)?.style.transform).toBe("translateY(-40px)");
    expect(picker.row(4)?.style.transform).toBe("translateY(40px)");
    expect(picker.row(2)?.hasAttribute("data-active")).toBe(true);
    expect(picker.container.hasAttribute("data-scrolling")).toBe(false);
  });

  it("a wheel burst moves fractionally, settles after quiet, then springs onto the tick", () => {
    const picker = renderPicker({ initialIndex: 2 });
    const event = wheel(picker.container, 10);
    expect(event.defaultPrevented).toBe(true);
    expect(picker.behavior.position()).toBe(2.5);
    expect(picker.behavior.index()).toBe(2);
    expect(picker.behavior.phase()).toBe("scrolling");
    expect(picker.container.hasAttribute("data-scrolling")).toBe(true);

    picker.scheduler.advance(112);
    expect(picker.behavior.phase()).toBe("scrolling");
    expect(picker.changes).toEqual([]);

    picker.scheduler.advance(16);
    expect(picker.changes).toEqual([3]);
    expect(picker.behavior.index()).toBe(3);
    expect(picker.behavior.phase()).toBe("settling");
    expect(picker.container.hasAttribute("data-settling")).toBe(true);

    const atRelease = picker.behavior.position();
    picker.scheduler.advance(32);
    const midFlight = picker.behavior.position();
    expect(midFlight).toBeGreaterThan(atRelease);
    expect(midFlight).toBeLessThan(3);
    expect(picker.row(3)?.hasAttribute("data-active")).toBe(true);

    picker.scheduler.advance(600);
    expect(picker.behavior.position()).toBe(3);
    expect(picker.behavior.phase()).toBe("idle");
    expect(picker.container.hasAttribute("data-settling")).toBe(false);
    expect(picker.row(3)?.style.transform).toBe("translateY(0px)");
  });

  it("wheel samples keep their measured velocity, so a fast burst becomes a fling", () => {
    const picker = renderPicker({ count: 20, initialIndex: 0 });
    wheel(picker.container, 20);
    picker.scheduler.advance(16);
    wheel(picker.container, 20);
    picker.scheduler.advance(128);

    expect(picker.behavior.index()).toBe(19);
    expect(picker.changes).toEqual([19]);
  });

  it("a settling target skips a disabled tick instead of landing on it", () => {
    const picker = renderPicker({ count: 5, initialIndex: 1, isDisabled: (index) => index === 2 });
    wheel(picker.container, 20);
    picker.scheduler.advance(128);
    expect(picker.changes).toEqual([3]);
    expect(picker.behavior.index()).toBe(3);
    picker.scheduler.advance(600);
    expect(picker.behavior.position()).toBe(3);
  });

  it("pointer drags follow the finger and release settles without a wheel-quiet wait", () => {
    const picker = renderPicker({ initialIndex: 2 });
    pointer(picker.container, "pointerdown", { clientY: 100 });
    expect(picker.behavior.phase()).toBe("scrolling");
    pointer(picker.container, "pointermove", { clientY: 90 });
    expect(picker.behavior.position()).toBe(2.5);
    pointer(picker.container, "pointerup", { clientY: 90 });

    expect(picker.changes).toEqual([3]);
    expect(picker.behavior.phase()).toBe("settling");
    picker.scheduler.advance(600);
    expect(picker.behavior.position()).toBe(3);
    expect(picker.behavior.phase()).toBe("idle");
  });

  it("a new wheel interrupts the settle spring from the frame value, not the old target", () => {
    const picker = renderPicker({ initialIndex: 1 });
    picker.behavior.setIndex(4);
    expect(picker.behavior.index()).toBe(4);
    expect(picker.behavior.phase()).toBe("settling");
    picker.scheduler.advance(48);
    const interrupted = picker.behavior.position();
    expect(interrupted).toBeGreaterThan(1);
    expect(interrupted).toBeLessThan(4);

    wheel(picker.container, 10);
    expect(picker.behavior.phase()).toBe("scrolling");
    expect(picker.behavior.position()).toBeCloseTo(interrupted + 0.5, 5);
  });

  it("a wrapped imperative move travels to the nearest copy instead of backwards around the ring", () => {
    const picker = renderPicker({ count: 5, initialIndex: 4, wrap: true });
    picker.behavior.setIndex(0);
    expect(picker.behavior.index()).toBe(0);
    picker.scheduler.advance(32);
    expect(picker.behavior.position()).toBeGreaterThan(4);
    expect(picker.behavior.position()).toBeLessThan(5);
    picker.scheduler.advance(600);
    expect(picker.behavior.position()).toBe(5);
    expect(picker.behavior.activeIndex()).toBe(0);
    expect(picker.row(0)?.style.transform).toBe("translateY(0px)");
  });

  it("reduced motion commits imperatively without a settle animation", () => {
    const picker = renderPicker({ initialIndex: 1, reducedMotion: () => true });
    picker.behavior.setIndex(3);
    expect(picker.changes).toEqual([3]);
    expect(picker.behavior.position()).toBe(3);
    expect(picker.behavior.phase()).toBe("idle");
    expect(picker.scheduler.pending()).toBe(0);
  });

  it("refresh re-reads count, clamps the position and never reports a host data change as user input", () => {
    let count = 5;
    const picker = renderPicker({ count: () => count, initialIndex: 4 });
    count = 2;
    picker.behavior.refresh();
    expect(picker.behavior.position()).toBe(1);
    expect(picker.behavior.index()).toBe(1);
    expect(picker.changes).toEqual([]);

    count = 0;
    picker.behavior.refresh();
    expect(picker.behavior.position()).toBe(0);
    expect(picker.behavior.index()).toBe(-1);
    expect(picker.behavior.ticks()).toEqual([]);
    expect(picker.container.hasAttribute("data-empty")).toBe(true);
  });

  it("host clicks remain host policy: activating a row asks the behavior for that index", () => {
    const picker = renderPicker({ initialIndex: 1 });
    picker.row(3)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(picker.changes).toEqual([3]);
    picker.scheduler.advance(600);
    expect(picker.behavior.position()).toBe(3);
  });
});
