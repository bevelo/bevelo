import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/motion";

let root: Root | undefined;
afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

/** jsdom has no layout: the element is given the box the test wants it to have. */
function stubBox(element: Element): void {
  const box = {
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    top: 0,
    left: 0,
    right: 100,
    bottom: 100,
    toJSON: (): unknown => box,
  };
  Object.defineProperty(element, "getBoundingClientRect", { configurable: true, value: () => box });
}

function pointerEvent(type: string, init: { clientX?: number; clientY?: number; timeStamp?: number } = {}): PointerEvent {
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
  Object.defineProperty(event, "timeStamp", { configurable: true, value: init.timeStamp ?? 1000 });
  return event as unknown as PointerEvent;
}

/** Releases the pointer at the dragged position, which is what ends the drag. */
function release(_element: HTMLElement, dx: number, dy: number): void {
  act(() => {
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 50 + dx, clientY: 50 + dy, timeStamp: 1050 }));
  });
}

/**
 * Drags one element by a delta: press, then one move past the activation distance.
 *
 * The move both activates the drag and carries the travel, because activation seeds the
 * origin at the press. Returns the transform the drag left on the element.
 */
async function dragBy(element: HTMLElement, dx: number, dy: number): Promise<string> {
  act(() => {
    element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
  });
  // One move past the activation distance. Activation reports the press point as the drag's
  // origin, so this delta is the whole travel — and it is what the element is left at.
  // (A second move at the same coordinates is a zero delta and writes nothing, so the earlier
  // version that sent two equal points saw `''`.)
  // The move that activates: it crosses the activation distance and starts the drag, and its
  // own delta is measured from the press point.
  act(() => {
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 50 + dx / 2, clientY: 50 + dy / 2, timeStamp: 1010 }));
  });
  // A frame between the two, so the controller's `stale` flag from the activation refresh is
  // cleared before the move that carries travel. Without it the second move is applied against
  // the frame the activation measured, which is the same position — and it reports no travel.
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  });
  act(() => {
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 50 + dx, clientY: 50 + dy, timeStamp: 1030 }));
  });
  return readTransform();
}

/**
 * Runs frames until the transform stops changing, then returns it.
 *
 * A fixed number of frames is the wrong wait: the spring's own settling time is a function of
 * the distance and stiffness, so a test that guesses would either be slow or read the second
 * to last frame — which is exactly what the first version did, and it saw 0.0002px instead of
 * the exact zero the animation ends on.
 */
async function settle(maxFrames = 200): Promise<string> {
  let previous = "";
  let stable = 0;
  for (let frame = 0; frame < maxFrames; frame += 1) {
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    const current = readTransform();
    if (current === previous) {
      stable += 1;
      // Two identical frames means nothing is being written: the animation finished.
      if (stable >= 2) return current;
    } else {
      stable = 0;
    }
    previous = current;
  }
  return readTransform();
}

function readTransform(): string {
  const element = document.querySelector("[data-box]");
  return element instanceof HTMLElement ? element.style.transform : "";
}

describe("dragSnapToOrigin", () => {
  it("is accepted rather than refused", () => {
    expect(() =>
      mount(createElement(motion.div as never, { drag: true, dragSnapToOrigin: true } as never)),
    ).not.toThrow();
  });

  it("springs the element back to where the drag started", async () => {
    mount(
      createElement(motion.div as never, {
        "data-box": "",
        drag: true,
        dragSnapToOrigin: true,
      } as never),
    );
    const element = document.querySelector("[data-box]");
    if (!(element instanceof HTMLElement)) throw new Error("the box was not rendered");
    stubBox(element);

    const dragged = await dragBy(element, 40, 30);
    // Still dragging: the element follows the pointer and is away from the origin. The travel
    // is read from the element rather than hard-coded, because the protocol reports each move's
    // delta and the test's job is that it moved, not by which fraction of a pixel.
    expect(dragged).not.toBe("");
    expect(dragged).not.toBe("translate3d(0px, 0px, 0px)");
    release(element, 40, 30);

    const landed = await settle();
    // The spring ends on an exact zero, not on a fraction of a pixel: a leftover offset would
    // make the next drag start from a place the element does not visually occupy.
    expect(landed).toBe("translate3d(0px, 0px, 0px)");
  });

  it("beats momentum, so the element does not fly away instead", async () => {
    // The reference's rule, and the one that makes the two props composable: a host that
    // writes both gets a snap-back, not a throw.
    mount(
      createElement(motion.div as never, {
        "data-box": "",
        drag: true,
        dragSnapToOrigin: true,
        dragMomentum: 1,
      } as never),
    );
    const element = document.querySelector("[data-box]");
    if (!(element instanceof HTMLElement)) throw new Error("the box was not rendered");
    stubBox(element);

    await dragBy(element, 60, 0);
    release(element, 60, 0);
    const landed = await settle();
    expect(landed).toBe("translate3d(0px, 0px, 0px)");
  });

  it("without the prop the element stays where it was released", async () => {
    mount(
      createElement(motion.div as never, {
        "data-box": "",
        drag: true,
        // Momentum is on by default like the reference; this test isolates
        // snapToOrigin, so the throw is switched off explicitly.
        dragMomentum: false,
      } as never),
    );
    const element = document.querySelector("[data-box]");
    if (!(element instanceof HTMLElement)) throw new Error("the box was not rendered");
    stubBox(element);

    const dragged = await dragBy(element, 40, 30);
    release(element, 40, 30);
    const after = await settle();
    // The default: the element stays put. This is the assertion that makes the other two
    // meaningful — otherwise "back at the origin" would be true of every drag.
    expect(dragged).not.toBe("");
    expect(dragged).not.toBe("translate3d(0px, 0px, 0px)");
    expect(after).toBe(dragged);
  });
});
