/** @vitest-environment jsdom */
// The velocity a flick hands to a throw.
//
// The bug: a flick is "move fast, then lift", and the lift is a sample that did not move, so the
// velocity computed from the last two samples is exactly 0 — every momentum consumer got nothing
// from the most ordinary gesture there is. The velocity tracker keeps the last movement's velocity
// and fades it out over a stillness window, so a pointer that stops and then lifts reports a stop.

import { describe, expect, it } from "vite-plus/test";
import { createPointerTracker } from "../src/pointer";
import { createVelocityTracker } from "../src/velocity";
import type { Point, PointerSignal } from "../src/types";

interface PointerInit {
  readonly clientX?: number;
  readonly clientY?: number;
  readonly timeStamp?: number;
}

/**
 * jsdom 26 has no PointerEvent, so the pointer-only fields are defined on a MouseEvent — the same
 * shim the tracker's own suite uses, kept here so the tracker is never written against it.
 */
function pointerEvent(type: string, init: PointerInit = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  Object.defineProperty(event, "pointerId", { configurable: true, value: 1 });
  Object.defineProperty(event, "isPrimary", { configurable: true, value: true });
  Object.defineProperty(event, "pointerType", { configurable: true, value: "mouse" });
  // MouseEvent.timeStamp is read at construction; the tracker reads it for velocity.
  Object.defineProperty(event, "timeStamp", { configurable: true, value: init.timeStamp ?? 1000 });
  return event as unknown as PointerEvent;
}

interface Harness {
  readonly node: HTMLElement;
  readonly signals: (PointerSignal & { readonly vx: number; readonly vy: number })[];
  readonly dispose: () => void;
}

function harness(): Harness {
  const signals: Harness["signals"] = [];
  const velocity = createVelocityTracker();
  const tracker = createPointerTracker({
    activation: { distance: 0 },
    onSignal: (signal) => {
      const v: Point = velocity(signal);
      signals.push({ ...signal, vx: v.x, vy: v.y });
    },
  });
  const node = document.createElement("div");
  document.body.append(node);
  const detach = tracker.attach(node);
  return { node, signals, dispose: () => detach() };
}

const releaseOf = (signals: Harness["signals"]): Harness["signals"][number] | undefined =>
  signals.find((signal) => signal.phase === "release");

describe("the velocity a release reports", () => {
  it("is the last movement's velocity, not the lift's zero", () => {
    const { node, signals, dispose } = harness();
    node.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0, timeStamp: 0 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 0, timeStamp: 10 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 0, timeStamp: 20 }));
    // The lift is 2ms after the last move and does not move: the raw sample velocity is 0.
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 60, clientY: 0, timeStamp: 22 }));

    const release = releaseOf(signals);
    expect(release).toBeDefined();
    // 40px in 10ms is 4px/ms, faded slightly by the 2ms of stillness.
    expect(release?.vx).toBeGreaterThan(3);
    expect(release?.vx).toBeLessThanOrEqual(4);
    dispose();
  });

  it("fades to zero while the pointer rests before the lift", () => {
    const { node, signals, dispose } = harness();
    node.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0, timeStamp: 0 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 0, timeStamp: 10 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 0, timeStamp: 20 }));
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 60, clientY: 0, timeStamp: 200 }));

    expect(releaseOf(signals)?.vx).toBe(0);
    dispose();
  });

  it("reports zero when nothing ever moved", () => {
    const { node, signals, dispose } = harness();
    node.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10, timeStamp: 0 }));
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 10, timeStamp: 30 }));

    const release = releaseOf(signals);
    expect(release?.vx).toBe(0);
    expect(release?.vy).toBe(0);
    dispose();
  });

  it("keeps the sign of the movement", () => {
    const { node, signals, dispose } = harness();
    node.dispatchEvent(pointerEvent("pointerdown", { clientX: 100, clientY: 100, timeStamp: 0 }));
    // The first move is the activation, which is not movement: the tracker emits "activate" with
    // the press's own velocity. A second move is what a flick's velocity comes from.
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 80, clientY: 115, timeStamp: 10 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 40, clientY: 145, timeStamp: 20 }));
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 40, clientY: 145, timeStamp: 22 }));

    const release = releaseOf(signals);
    expect(release?.vx).toBeLessThan(0);
    expect(release?.vy).toBeGreaterThan(0);
    dispose();
  });
});
