import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

function define(event: Event, property: string, value: unknown): void {
  Object.defineProperty(event, property, { configurable: true, value });
}

function pointerEvent(
  type: string,
  init: { readonly clientX?: number; readonly clientY?: number; readonly timeStamp?: number } = {},
): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  define(event, "pointerId", 1);
  define(event, "isPrimary", true);
  define(event, "pointerType", "mouse");
  define(event, "timeStamp", init.timeStamp ?? 1000);
  return event as unknown as PointerEvent;
}

/** Press at (50,50), walk the pointer through the given moves, release at the last one. */
function dragThrough(
  element: Element,
  moves: ReadonlyArray<{ readonly x: number; readonly y: number }>,
): void {
  act(() => {
    element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
  });
  moves.forEach((at, index) => {
    act(() => {
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: at.x, clientY: at.y, timeStamp: 1010 + index * 10 }),
      );
    });
  });
  const last = moves[moves.length - 1] ?? { x: 50, y: 50 };
  act(() => {
    document.dispatchEvent(pointerEvent("pointerup", { clientX: last.x, clientY: last.y, timeStamp: 1990 }));
  });
}

describe("drag prop", () => {
  it("accepts drag instead of refusing it", () => {
    expect(() => mount(createElement(motion.div, { drag: true }))).not.toThrow();
  });

  it("accepts drag=x with constraints and callbacks", () => {
    expect(() =>
      mount(createElement(motion.div, {
        drag: "x",
        dragConstraints: { left: -100, right: 100 },
        dragElastic: 0.2,
        onDragStart: () => undefined,
        onDrag: () => undefined,
        onDragEnd: () => undefined,
      })),
    ).not.toThrow();
  });

  it("accepts dragMomentum, which throws with the engine's inertia segment", () => {
    expect(() => mount(createElement(motion.div as never, { drag: true, dragMomentum: 0.5 } as never))).not.toThrow();
  });

  it("accepts dragSnapToOrigin, which springs the element home on the engine's spring", () => {
    // It used to be refused as "a policy the host composes". It is the reference's prop, the
    // engine's spring is the right curve for it, and the behaviour is pinned in
    // compat-snap-to-origin.test.tsx.
    expect(() => mount(createElement(motion.div as never, { drag: true, dragSnapToOrigin: true } as never))).not.toThrow();
  });

  it("still refuses dragListener, which this bridge replaces with its own pipeline", () => {
    expect(() => mount(createElement(motion.div as never, { drag: true, dragListener: false } as never))).toThrow(/not implemented/u);
  });

  it("accepts dragTransition physics for the momentum throw", () => {
    expect(() =>
      mount(createElement(motion.div, {
        drag: true,
        dragMomentum: true,
        dragTransition: { power: 0.5, timeConstant: 200, bounceStiffness: 500, bounceDamping: 15 },
      })),
    ).not.toThrow();
  });
});

describe("onDirectionLock", () => {
  it("fires once with the axis the first decisive travel picks", () => {
    const seen: string[] = [];
    const mounted = mount(
      createElement(motion.div, {
        drag: true,
        dragDirectionLock: true,
        onDirectionLock: (direction: "x" | "y") => seen.push(direction),
      }),
    );
    const element = mounted.querySelector("div");
    expect(element).not.toBeNull();
    if (element === null) return;

    dragThrough(element, [
      { x: 70, y: 52 },
      { x: 95, y: 56 },
      { x: 120, y: 60 },
    ]);
    // Mostly-horizontal travel locks x; later moves cannot re-pick the axis.
    expect(seen).toEqual(["x"]);
  });

  it("picks y when the decisive travel is vertical", () => {
    const seen: string[] = [];
    const mounted = mount(
      createElement(motion.div, {
        drag: true,
        dragDirectionLock: true,
        onDirectionLock: (direction: "x" | "y") => seen.push(direction),
      }),
    );
    const element = mounted.querySelector("div");
    expect(element).not.toBeNull();
    if (element === null) return;

    dragThrough(element, [
      { x: 52, y: 70 },
      { x: 56, y: 95 },
      { x: 60, y: 120 },
    ]);
    expect(seen).toEqual(["y"]);
  });

  it("stays silent without dragDirectionLock", () => {
    const seen: string[] = [];
    const mounted = mount(
      createElement(motion.div, {
        drag: true,
        onDirectionLock: (direction: "x" | "y") => seen.push(direction),
      }),
    );
    const element = mounted.querySelector("div");
    expect(element).not.toBeNull();
    if (element === null) return;

    dragThrough(element, [
      { x: 70, y: 52 },
      { x: 95, y: 56 },
    ]);
    expect(seen).toEqual([]);
  });
});

describe("dragElastic", () => {
  it("mixes overshoot: a pinned drag follows at the elastic fraction of pointer travel", () => {
    const mounted = mount(
      createElement(motion.div, {
        drag: true,
        dragConstraints: { left: 0, right: 0, top: 0, bottom: 0 },
        dragElastic: 0.2,
      }),
    );
    const element = mounted.querySelector("div");
    expect(element).not.toBeNull();
    if (element === null) return;

    act(() => {
      element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    // First move activates the press; the second carries the 100 px delta.
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 50, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 150, clientY: 50, timeStamp: 1020 }));
    });
    // Every bound is zero, so the whole 100 px is overshoot: 0.2 of it lands,
    // the reference's rubber band rather than a hard clamp.
    expect((element as HTMLElement).style.transform).toBe("translate3d(20px, 0px, 0px)");
  });

  it("elastic 0 clamps overshoot dead", () => {
    const mounted = mount(
      createElement(motion.div, {
        drag: true,
        dragConstraints: { left: 0, right: 0, top: 0, bottom: 0 },
        dragElastic: 0,
      }),
    );
    const element = mounted.querySelector("div");
    expect(element).not.toBeNull();
    if (element === null) return;

    act(() => {
      element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 50, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 150, clientY: 50, timeStamp: 1020 }));
    });
    expect((element as HTMLElement).style.transform).toBe("translate3d(0px, 0px, 0px)");
  });
});
