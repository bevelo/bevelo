/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { createPinchGesture } from "../src/live/pinch";

// jsdom 26 has no PointerEvent and no layout: positions come from MouseEvent's
// own clientX/clientY, and the pointer-only fields are defined on the event —
// the same compromise gesture.test.ts makes.

interface PointerInit {
  readonly pointerId?: number;
  readonly clientX?: number;
  readonly clientY?: number;
}

function define(event: Event, property: string, value: unknown): void {
  Object.defineProperty(event, property, { configurable: true, value });
}

function pointerEvent(type: string, init: PointerInit = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: type !== "pointerenter" && type !== "pointerleave",
    cancelable: true,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  if (init.pointerId !== undefined) define(event, "pointerId", init.pointerId);
  return event as unknown as PointerEvent;
}

function down(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointerdown", init));
}

function move(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointermove", init));
}

function up(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointerup", init));
}

function cancel(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointercancel", init));
}

function setup(): { element: HTMLElement; document: Document } {
  const element = document.createElement("div");
  document.body.appendChild(element);
  return { element, document: element.ownerDocument };
}

describe("createPinchGesture", () => {
  it("stays neutral with no pointers and reports pointerCount as pointers land", () => {
    const { element } = setup();
    const pinch = createPinchGesture({ element });
    expect(pinch.state.active).toBe(false);
    expect(pinch.state.pointerCount).toBe(0);

    down(element, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(pinch.state.pointerCount).toBe(1);
    expect(pinch.state.active).toBe(false);
    expect(pinch.state.center).toEqual({ x: 100, y: 100 });

    down(element, { pointerId: 2, clientX: 200, clientY: 100 });
    expect(pinch.state.pointerCount).toBe(2);
    expect(pinch.state.active).toBe(true);
    pinch.dispose();
    element.remove();
  });

  it("measures scale, rotation and pan against the pair's baseline", () => {
    const { element, document: doc } = setup();
    const pinch = createPinchGesture({ element });
    const seen: number[] = [];
    pinch.onChange((s) => seen.push(s.scale));

    down(element, { pointerId: 1, clientX: 100, clientY: 100 });
    down(element, { pointerId: 2, clientX: 200, clientY: 100 });
    // Baseline: distance 100, angle 0, center (150,100).
    expect(pinch.state.distance).toBe(100);
    expect(pinch.state.scale).toBe(1);
    expect(pinch.state.rotation).toBe(0);
    expect(pinch.state.pan).toEqual({ x: 0, y: 0 });

    // Spread to 200 wide and slide down 50: scale 2, pan y +50.
    move(doc, { pointerId: 2, clientX: 300, clientY: 150 });
    expect(pinch.state.distance).toBeCloseTo(Math.hypot(200, 50));
    expect(pinch.state.scale).toBeCloseTo(Math.hypot(200, 50) / 100);
    // Center moved from (150,100) to (200,125).
    expect(pinch.state.pan.x).toBeCloseTo(50);
    expect(pinch.state.pan.y).toBeCloseTo(25);
    expect(pinch.state.rotation).toBeCloseTo((Math.atan2(50, 200) * 180) / Math.PI);

    // Pure rotation: keep distance, swing the second pointer around the first.
    move(doc, { pointerId: 1, clientX: 200, clientY: 200 });
    move(doc, { pointerId: 2, clientX: 200, clientY: 300 });
    // angle now PI/2 vs baseline 0 → +90°.
    expect(pinch.state.rotation).toBeCloseTo(90);
    expect(seen.length).toBeGreaterThan(0);
    pinch.dispose();
    element.remove();
  });

  it("re-baselines when the pair breaks and reforms", () => {
    const { element, document: doc } = setup();
    const pinch = createPinchGesture({ element });

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    down(element, { pointerId: 2, clientX: 100, clientY: 0 });
    move(doc, { pointerId: 2, clientX: 200, clientY: 0 });
    expect(pinch.state.scale).toBeCloseTo(2);

    up(doc, { pointerId: 2 });
    expect(pinch.state.active).toBe(false);
    expect(pinch.state.scale).toBe(1);
    expect(pinch.state.pointerCount).toBe(1);
    // The remaining finger still reports a live center.
    expect(pinch.state.center).toEqual({ x: 0, y: 0 });

    // A new partner at distance 50: scale 1 again, not 0.5 of the old baseline.
    down(element, { pointerId: 3, clientX: 50, clientY: 0 });
    expect(pinch.state.active).toBe(true);
    expect(pinch.state.distance).toBe(50);
    expect(pinch.state.scale).toBe(1);
    pinch.dispose();
    element.remove();
  });

  it("a third pointer joins the measurement via the farthest pair", () => {
    const { element, document: _doc } = setup();
    const pinch = createPinchGesture({ element });

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    down(element, { pointerId: 2, clientX: 100, clientY: 0 });
    down(element, { pointerId: 3, clientX: 500, clientY: 0 });
    // Farthest pair is 1↔3 at distance 500 → scale 5 against the 100 baseline.
    expect(pinch.state.distance).toBe(500);
    expect(pinch.state.scale).toBe(5);
    expect(pinch.state.pointerCount).toBe(3);
    pinch.dispose();
    element.remove();
  });

  it("pointercancel ends the gesture and resets to neutral", () => {
    const { element, document: doc } = setup();
    const pinch = createPinchGesture({ element });
    const seen: boolean[] = [];
    pinch.onChange((s) => seen.push(s.active));

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    down(element, { pointerId: 2, clientX: 100, clientY: 0 });
    cancel(doc, { pointerId: 1 });
    expect(pinch.state.active).toBe(false);
    expect(pinch.state.pointerCount).toBe(1);

    cancel(doc, { pointerId: 2 });
    expect(pinch.state.pointerCount).toBe(0);
    expect(pinch.state.center).toEqual({ x: 0, y: 0 });
    expect(pinch.state.distance).toBe(0);
    // The listener saw active true then false — the reset was published.
    expect(seen).toContain(true);
    expect(seen[seen.length - 1]).toBe(false);
    pinch.dispose();
    element.remove();
  });

  it("an id-less end clears everything, the gesture.ts compromise", () => {
    const { element } = setup();
    const pinch = createPinchGesture({ element });

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    down(element, { pointerId: 2, clientX: 100, clientY: 0 });
    expect(pinch.state.active).toBe(true);

    up(element, {});
    expect(pinch.state.pointerCount).toBe(0);
    expect(pinch.state.active).toBe(false);
    pinch.dispose();
    element.remove();
  });

  it("ignores moves and ends for pointers it never saw", () => {
    const { element, document: doc } = setup();
    const pinch = createPinchGesture({ element });

    move(doc, { pointerId: 99, clientX: 10, clientY: 10 });
    up(doc, { pointerId: 99 });
    expect(pinch.state.pointerCount).toBe(0);

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    down(element, { pointerId: 2, clientX: 100, clientY: 0 });
    move(doc, { pointerId: 77, clientX: 999, clientY: 999 });
    expect(pinch.state.distance).toBe(100);
    pinch.dispose();
    element.remove();
  });

  it("only publishes when a measured value changed", () => {
    const { element, document: _doc } = setup();
    const pinch = createPinchGesture({ element });
    let notifications = 0;
    pinch.onChange(() => {
      notifications += 1;
    });

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    const afterFirst = notifications;
    // A second down at the same spot changes pointerCount — that IS a change.
    down(element, { pointerId: 2, clientX: 0, clientY: 0 });
    expect(notifications).toBeGreaterThan(afterFirst);
    // Zero-distance pair stays active but scale is guarded at 1.
    expect(pinch.state.active).toBe(true);
    expect(pinch.state.scale).toBe(1);
    pinch.dispose();
    element.remove();
  });

  it("detach resets state and a second attach rebinds cleanly", () => {
    const { element, document: doc } = setup();
    const pinch = createPinchGesture({ element });
    const detach = pinch.attach(element);

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    down(element, { pointerId: 2, clientX: 100, clientY: 0 });
    detach();
    expect(pinch.state.pointerCount).toBe(0);
    expect(pinch.state.active).toBe(false);

    // After detach the element no longer tracks.
    down(element, { pointerId: 3, clientX: 5, clientY: 5 });
    expect(pinch.state.pointerCount).toBe(0);

    pinch.attach(element);
    down(element, { pointerId: 4, clientX: 10, clientY: 10 });
    down(element, { pointerId: 5, clientX: 60, clientY: 10 });
    move(doc, { pointerId: 5, clientX: 110, clientY: 10 });
    expect(pinch.state.scale).toBeCloseTo(2);
    pinch.dispose();
    element.remove();
  });

  it("dispose clears listeners and forgets pointers without notifying", () => {
    const { element } = setup();
    const pinch = createPinchGesture({ element });
    let notifications = 0;
    pinch.onChange(() => {
      notifications += 1;
    });

    down(element, { pointerId: 1, clientX: 0, clientY: 0 });
    down(element, { pointerId: 2, clientX: 100, clientY: 0 });
    const before = notifications;
    pinch.dispose();
    expect(notifications).toBe(before);
    expect(pinch.state.pointerCount).toBe(0);
    // Listeners added after dispose are inert.
    pinch.onChange(() => {
      notifications += 1;
    });
    down(element, { pointerId: 3, clientX: 0, clientY: 0 });
    expect(notifications).toBe(before);
    element.remove();
  });
});
