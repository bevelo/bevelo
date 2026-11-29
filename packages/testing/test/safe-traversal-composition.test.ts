// Composition proof: safe traversal is the geometric part of hover intent. The
// host still owns markup and positioning; pure corridor geometry decides whether
// leaving a region is travel toward the other region or a real exit.

import {
  createHoverPopup,
  pointInSafePolygon,
  pointInSafeTraversal,
  safeTraversalPolygon,
} from "@ui-kit/core";
import type { SafeTraversalRect } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventShim extends MouseEvent {
    constructor(type: string, init: MouseEventInit = {}) {
      super(type, init);
    }
  }
  (globalThis as Record<string, unknown>).PointerEvent = PointerEventShim;
}

function pointer(type: string, x = 0, y = 0, relatedTarget: EventTarget | null = null): PointerEvent {
  const event = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, relatedTarget });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  if (event.relatedTarget !== relatedTarget) Object.defineProperty(event, "relatedTarget", { value: relatedTarget });
  return event;
}

function box(element: HTMLElement, rect: SafeTraversalRect): void {
  element.getBoundingClientRect = () => ({
    ...rect,
    left: rect.x,
    top: rect.y,
    right: rect.x + rect.width,
    bottom: rect.y + rect.height,
    toJSON: () => rect,
  }) as DOMRect;
}

function renderTraversal(options: { readonly buffer?: number } = {}) {
  const anchor = document.createElement("button");
  const panel = document.createElement("div");
  document.body.append(anchor, panel);
  box(anchor, { x: 0, y: 0, width: 100, height: 40 });
  box(panel, { x: 130, y: 20, width: 120, height: 100 });
  const behavior = createHoverPopup({
    canHover: () => true,
    openDelay: 20,
    closeDelay: 80,
    safeTraversal: { buffer: options.buffer ?? 4 },
  });
  behavior.bindAnchor(anchor);
  behavior.bindPanel(panel);
  return { anchor, panel, behavior };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("safe traversal geometry", () => {
  it("builds a corridor toward the target edge facing the origin", () => {
    const target = { x: 130, y: 20, width: 120, height: 100 };
    const polygon = safeTraversalPolygon({ x: 100, y: 20 }, target, 4);

    expect(polygon).toEqual([
      { x: 100, y: 20 },
      { x: 126, y: 16 },
      { x: 126, y: 124 },
    ]);
    expect(pointInSafePolygon({ x: 115, y: 20 }, polygon)).toBe(true);
    expect(pointInSafePolygon({ x: 115, y: 2 }, polygon)).toBe(false);
    expect(pointInSafeTraversal({ x: 129, y: 20 }, { x: 100, y: 20 }, target, 4)).toBe(true);
  });

  it("uses the vertical target edge for a popup below the anchor", () => {
    const target = { x: 0, y: 60, width: 120, height: 100 };
    const polygon = safeTraversalPolygon({ x: 50, y: 40 }, target, 2);

    expect(polygon).toEqual([
      { x: 50, y: 40 },
      { x: -2, y: 58 },
      { x: 122, y: 58 },
    ]);
    expect(pointInSafePolygon({ x: 50, y: 50 }, polygon)).toBe(true);
    expect(pointInSafePolygon({ x: 2, y: 50 }, polygon)).toBe(false);
  });
});

describe("safe traversal composition", () => {
  it("keeps the popup open while the pointer crosses the corridor slowly", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    expect(behavior.isOpen()).toBe(true);

    anchor.dispatchEvent(pointer("pointerleave", 100, 20));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(true);

    document.dispatchEvent(pointer("pointermove", 115, 20));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(true);
  });

  it("starts the normal close once the pointer leaves the corridor", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    anchor.dispatchEvent(pointer("pointerleave", 100, 20));
    document.dispatchEvent(pointer("pointermove", 115, 20));
    expect(behavior.isOpen()).toBe(true);

    document.dispatchEvent(pointer("pointermove", 115, 2));
    vi.advanceTimersByTime(79);
    expect(behavior.isOpen()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(behavior.isOpen()).toBe(false);
  });

  it("moving back toward the anchor is an exit, not permanent suspension", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    anchor.dispatchEvent(pointer("pointerleave", 100, 20));
    document.dispatchEvent(pointer("pointermove", 90, 20));
    vi.advanceTimersByTime(80);
    expect(behavior.isOpen()).toBe(false);
  });

  it("entering the panel completes traversal without a close/reopen flicker", () => {
    vi.useFakeTimers();
    const { anchor, panel, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    anchor.dispatchEvent(pointer("pointerleave", 100, 20));
    document.dispatchEvent(pointer("pointermove", 115, 20));
    panel.dispatchEvent(pointer("pointerenter", 135, 30));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(true);
    expect(panel.hasAttribute("hidden")).toBe(false);
  });

  it("supports traversal back from the panel to the anchor", () => {
    vi.useFakeTimers();
    const { anchor, panel, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    anchor.dispatchEvent(pointer("pointerleave", 100, 20, panel));
    panel.dispatchEvent(pointer("pointerenter", 135, 30));
    panel.dispatchEvent(pointer("pointerleave", 130, 60));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(true);

    document.dispatchEvent(pointer("pointermove", 115, 35));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(true);
    document.dispatchEvent(pointer("pointermove", 115, 100));
    vi.advanceTimersByTime(80);
    expect(behavior.isOpen()).toBe(false);
  });

  it("directly entering the other region does not need a corridor", () => {
    vi.useFakeTimers();
    const { anchor, panel, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    anchor.dispatchEvent(pointer("pointerleave", 100, 20, panel));
    panel.dispatchEvent(pointer("pointerenter", 135, 30));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(true);
  });

  it("pointerdown ends traversal and allows the close lifecycle", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    anchor.dispatchEvent(pointer("pointerleave", 100, 20));
    document.dispatchEvent(pointer("pointermove", 115, 20));
    document.dispatchEvent(pointer("pointerdown", 115, 20));
    vi.advanceTimersByTime(80);
    expect(behavior.isOpen()).toBe(false);
  });

  it("dispose removes the document pointer listeners", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderTraversal();

    anchor.dispatchEvent(pointer("pointerenter", 20, 20));
    vi.advanceTimersByTime(20);
    anchor.dispatchEvent(pointer("pointerleave", 100, 20));
    behavior.dispose();
    document.dispatchEvent(pointer("pointermove", 115, 2));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(true);
  });
});
