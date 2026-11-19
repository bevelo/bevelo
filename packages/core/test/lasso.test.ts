import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createLasso } from "../src/interactions";
import type { MarqueeItem } from "../src/foundation/selection/marquee";

afterEach(() => {
  document.body.innerHTML = "";
});

function surface(): HTMLElement {
  const el = document.createElement("div");
  document.body.append(el);
  return el;
}

const ITEMS: MarqueeItem[] = [
  { id: "a", rect: { left: 0, top: 0, right: 10, bottom: 10 } },
  { id: "b", rect: { left: 20, top: 20, right: 30, bottom: 30 } },
  { id: "c", rect: { left: 100, top: 100, right: 110, bottom: 110 } },
];

function pointer(target: Element | Document, type: string, init: PointerEventInit = {}): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    clientX: 0,
    clientY: 0,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe("createLasso", () => {
  it("selects items the rectangle touches, live and on release", () => {
    const scope = surface();
    const seen: string[][] = [];
    const lasso = createLasso({ items: () => ITEMS, change: (ids) => seen.push([...ids]) });
    lasso.bind(scope);

    pointer(scope, "pointerdown", { clientX: -5, clientY: -5 });
    expect(lasso.active()).toBe(true);
    // A zero-area marquee touches nothing — selection starts on the first move.
    expect(lasso.selected()).toEqual([]);
    expect(scope.getAttribute("data-lasso-active")).toBe("");

    pointer(document, "pointermove", { clientX: 35, clientY: 35 });
    expect(lasso.selected()).toEqual(["a", "b"]);
    expect(lasso.rect()).toEqual({ left: -5, top: -5, right: 35, bottom: 35 });

    pointer(document, "pointerup", { clientX: 35, clientY: 35 });
    expect(lasso.active()).toBe(false);
    expect(lasso.selected()).toEqual(["a", "b"]);
    expect(seen.at(-1)).toEqual(["a", "b"]);

    lasso.clear();
    expect(lasso.selected()).toEqual([]);
    expect(lasso.rect()).toBeUndefined();
    lasso.dispose();
  });

  it("calls items() once per gesture, not per move", () => {
    const scope = surface();
    const items = vi.fn(() => ITEMS);
    const lasso = createLasso({ items });
    lasso.bind(scope);

    pointer(scope, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(document, "pointermove", { clientX: 50, clientY: 50 });
    pointer(document, "pointermove", { clientX: 60, clientY: 60 });
    pointer(document, "pointerup", { clientX: 70, clientY: 70 });
    expect(items).toHaveBeenCalledTimes(1);
    lasso.dispose();
  });

  it("contain mode selects only enclosed items; shift keeps the base", () => {
    const scope = surface();
    const lasso = createLasso({ items: () => ITEMS, mode: "contain" });
    lasso.bind(scope);

    pointer(scope, "pointerdown", { clientX: -1, clientY: -1 });
    // Rectangle (-1,-1)-(15,15) touches "a" but does not contain it fully? a is 0..10 — it does contain.
    pointer(document, "pointerup", { clientX: 15, clientY: 15 });
    expect(lasso.selected()).toEqual(["a"]);
    lasso.clear();

    const withBase = createLasso({
      items: () => ITEMS,
      base: () => ["z"],
    });
    withBase.bind(scope);
    pointer(scope, "pointerdown", { clientX: 200, clientY: 200, shiftKey: true });
    pointer(document, "pointerup", { clientX: 200, clientY: 200 });
    expect(withBase.selected()).toEqual(["z"]);
    withBase.dispose();
    lasso.dispose();
  });

  it("presses inside ignore never start a lasso", () => {
    const scope = surface();
    const item = document.createElement("div");
    item.setAttribute("data-item", "");
    scope.append(item);
    const lasso = createLasso({ items: () => ITEMS });
    lasso.bind(scope, { ignore: "[data-item]" });

    pointer(item, "pointerdown", { clientX: 0, clientY: 0 });
    expect(lasso.active()).toBe(false);

    pointer(scope, "pointerdown", { clientX: 0, clientY: 0 });
    expect(lasso.active()).toBe(true);
    pointer(document, "pointercancel");
    lasso.dispose();
  });

  it("cancel restores nothing and keeps no selection", () => {
    const scope = surface();
    const lasso = createLasso({ items: () => ITEMS });
    lasso.bind(scope);

    pointer(scope, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(document, "pointermove", { clientX: 50, clientY: 50 });
    expect(lasso.selected()).toEqual(["a", "b"]);
    pointer(document, "pointercancel");
    expect(lasso.active()).toBe(false);
    expect(lasso.selected()).toEqual([]);
    expect(lasso.rect()).toBeUndefined();
    expect(scope.hasAttribute("data-lasso-active")).toBe(false);
    lasso.dispose();
  });
});
