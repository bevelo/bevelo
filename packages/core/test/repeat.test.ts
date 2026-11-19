import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRepeat } from "../src/interactions";
import { restoringAttrs } from "../src/attaching";
import { repeatDelay } from "../src/foundation/repeat";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

function button(): HTMLButtonElement {
  const element = document.createElement("button");
  document.body.append(element);
  return element;
}

function pointer(
  target: Element | Document | Window,
  type: string,
  init: PointerEventInit = {},
): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe("repeatDelay", () => {
  const plan = { delay: 400, interval: 60 };

  it("waits `delay` before the first repeat, then `interval`", () => {
    expect(repeatDelay(plan, 0)).toBe(400);
    expect(repeatDelay(plan, 1)).toBe(60);
    expect(repeatDelay(plan, 5)).toBe(60);
  });

  it("accelerates per repeat and floors at minInterval", () => {
    const fast = { delay: 400, interval: 100, accelerate: 0.5, minInterval: 30 };
    expect(repeatDelay(fast, 1)).toBe(100);
    expect(repeatDelay(fast, 2)).toBe(50);
    expect(repeatDelay(fast, 3)).toBe(30);
    expect(repeatDelay(fast, 9)).toBe(30);
  });
});

describe("createRepeat", () => {
  it("ticks once on press, then on the clock while held", () => {
    vi.useFakeTimers();
    const ticks: Element[] = [];
    const el = button();
    const repeat = createRepeat({ tick: (target) => ticks.push(target), delay: 400, interval: 60 });
    repeat.bind(el);

    pointer(el, "pointerdown");
    expect(ticks).toEqual([el]);
    expect(el.hasAttribute("data-repeat-holding")).toBe(true);
    expect(repeat.holding()).toBe(true);

    vi.advanceTimersByTime(400);
    expect(ticks).toHaveLength(2);
    vi.advanceTimersByTime(60);
    expect(ticks).toHaveLength(3);
    vi.advanceTimersByTime(60);
    expect(ticks).toHaveLength(4);

    pointer(el, "pointerup");
    expect(ticks).toHaveLength(4);
    expect(el.hasAttribute("data-repeat-holding")).toBe(false);
    expect(repeat.holding()).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(ticks).toHaveLength(4);
  });

  it("stops on pointercancel, pointerleave and window blur", () => {
    vi.useFakeTimers();
    for (const end of ["pointercancel", "pointerleave"] as const) {
      const ticks: unknown[] = [];
      const el = button();
      const repeat = createRepeat({ tick: () => ticks.push(1), delay: 10, interval: 10 });
      repeat.bind(el);
      pointer(el, "pointerdown");
      pointer(el, end);
      vi.advanceTimersByTime(100);
      expect(ticks).toHaveLength(1);
      repeat.dispose();
    }

    const ticks: unknown[] = [];
    const el = button();
    const repeat = createRepeat({ tick: () => ticks.push(1), delay: 10, interval: 10 });
    repeat.bind(el);
    pointer(el, "pointerdown");
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(100);
    expect(ticks).toHaveLength(1);
    repeat.dispose();
  });

  it("refuses disabled, non-primary and non-left presses", () => {
    vi.useFakeTimers();
    const ticks: unknown[] = [];
    const el = button();
    let disabled = true;
    const repeat = createRepeat({
      tick: () => ticks.push(1),
      disabled: () => disabled,
    });
    repeat.bind(el);

    pointer(el, "pointerdown");
    expect(ticks).toHaveLength(0);

    disabled = false;
    pointer(el, "pointerdown", { isPrimary: false });
    pointer(el, "pointerdown", { pointerType: "mouse", button: 2 });
    expect(ticks).toHaveLength(0);

    pointer(el, "pointerdown", { pointerType: "mouse", button: 0 });
    expect(ticks).toHaveLength(1);
    pointer(el, "pointerup");
    repeat.dispose();
  });

  it("suppresses the context menu while held only", () => {
    const el = button();
    const repeat = createRepeat({ tick: () => {} });
    repeat.bind(el);

    const before = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    el.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);

    pointer(el, "pointerdown");
    const during = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    el.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);

    pointer(el, "pointerup");
    const after = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    el.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
    repeat.dispose();
  });

  it("holds two elements independently and reports holding until both end", () => {
    vi.useFakeTimers();
    const ticks: string[] = [];
    const down = button();
    const up = button();
    down.setAttribute("data-step", "down");
    up.setAttribute("data-step", "up");
    const repeat = createRepeat({
      tick: (target) => ticks.push(target.getAttribute("data-step") ?? ""),
      delay: 10,
      interval: 10,
    });
    repeat.bind(down);
    repeat.bind(up);

    pointer(down, "pointerdown");
    pointer(up, "pointerdown");
    expect(repeat.holding()).toBe(true);

    pointer(down, "pointerup");
    expect(repeat.holding()).toBe(true);
    pointer(up, "pointerup");
    expect(repeat.holding()).toBe(false);
    repeat.dispose();
  });

  it("ignores a second bind on the same element and cleans up fully", () => {
    const ticks: unknown[] = [];
    const el = button();
    el.setAttribute("data-repeat-holding", "host-value");
    const repeat = createRepeat({ tick: () => ticks.push(1) });
    const unbind = repeat.bind(el, { attrs: restoringAttrs() });
    const again = repeat.bind(el);

    pointer(el, "pointerdown");
    pointer(el, "pointerup");
    expect(ticks).toHaveLength(1);

    again();
    unbind();
    expect(el.getAttribute("data-repeat-holding")).toBe("host-value");

    pointer(el, "pointerdown");
    expect(ticks).toHaveLength(1);
    repeat.dispose();
  });

  it("dispose ends a live hold and refuses new presses", () => {
    vi.useFakeTimers();
    const ticks: unknown[] = [];
    const el = button();
    const repeat = createRepeat({ tick: () => ticks.push(1), delay: 10, interval: 10 });
    repeat.bind(el);

    pointer(el, "pointerdown");
    expect(repeat.holding()).toBe(true);
    repeat.dispose();
    expect(repeat.holding()).toBe(false);
    expect(el.hasAttribute("data-repeat-holding")).toBe(false);

    vi.advanceTimersByTime(100);
    pointer(el, "pointerdown");
    vi.advanceTimersByTime(100);
    expect(ticks).toHaveLength(1);
  });
});
