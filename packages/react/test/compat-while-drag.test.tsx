import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/compat";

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
    bubbles: type !== "pointerenter" && type !== "pointerleave",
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

describe("whileDrag", () => {
  it("accepts the prop alongside drag", () => {
    expect(() =>
      mount(createElement(motion.div, { drag: true, whileDrag: { scale: 1.1 } })),
    ).not.toThrow();
  });

  it("accepts a variant name for whileDrag", () => {
    expect(() =>
      mount(createElement(motion.div, {
        drag: true,
        variants: { lifted: { opacity: 0.8 } },
        whileDrag: "lifted",
      })),
    ).not.toThrow();
  });

  it("fills a dragControls handle with start, stop and cancel", () => {
    const controls: {
      start?: (event?: { clientX?: number; clientY?: number }) => void;
      stop?: () => void;
      cancel?: (reason?: string) => void;
    } = {};
    expect(() => mount(createElement(motion.div, { drag: true, dragControls: controls }))).not.toThrow();
    // The handle is filled once the controller exists.
    expect(typeof controls.start).toBe("function");
    expect(typeof controls.stop).toBe("function");
    expect(typeof controls.cancel).toBe("function");
  });

  it("start() begins a drag that the real pointer then continues", () => {
    const controls: {
      start?: (event?: { clientX?: number; clientY?: number }) => void;
      stop?: () => void;
      cancel?: (reason?: string) => void;
    } = {};
    const started: string[] = [];
    const ended: string[] = [];
    const mounted = mount(
      createElement(motion.div, {
        drag: true,
        dragControls: controls,
        onDragStart: () => started.push("start"),
        onDragEnd: () => ended.push("end"),
      }),
    );
    const element = mounted.querySelector("div");
    expect(element).not.toBeNull();
    if (element === null) return;
    const box = {
      x: 0, y: 0, width: 100, height: 100,
      top: 0, left: 0, right: 100, bottom: 100,
      toJSON: (): unknown => box,
    };
    Object.defineProperty(element, "getBoundingClientRect", { configurable: true, value: () => box });

    // No event: the press lands on the element's centre.
    act(() => {
      controls.start?.();
    });
    act(() => {
      // The sample that crosses the 2 px activation distance activates the press
      // without emitting a move of its own; the next one carries the delta.
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 60, timeStamp: 1010 }));
    });
    expect(started).toEqual(["start"]);
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 65, timeStamp: 1020 }));
    });
    // The delta counts from where the press began: the 10 px the activating
    // sample crossed belongs to the drag, so 10 + 5 = 15 px under the pointer.
    expect((element as HTMLElement).style.transform).toBe("translate3d(0px, 15px, 0px)");

    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 65, timeStamp: 1030 }));
    });
    expect(ended).toEqual(["end"]);
  });

  it("accepts dragMomentum, sampling the release velocity from the drag itself", () => {
    expect(() => mount(createElement(motion.div, { drag: true, dragMomentum: true }))).not.toThrow();
    expect(() => mount(createElement(motion.div, { drag: true, dragMomentum: 0.3 }))).not.toThrow();
    expect(() => mount(createElement(motion.div, { drag: true, dragMomentum: false }))).not.toThrow();
  });
});
