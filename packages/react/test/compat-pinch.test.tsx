import { afterEach, describe, expect, it } from "vite-plus/test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createManualFrameLoop } from "@bevelo/runtime";
import { motion } from "../src/compat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; });

function pointer(target: EventTarget, type: string, id: number, x: number, y: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [name, value] of Object.entries({ pointerId: id, pointerType: "touch", isPrimary: id === 1 })) {
    Object.defineProperty(event, name, { configurable: true, value });
  }
  act(() => { target.dispatchEvent(event); });
}

describe("drag transform ownership", () => {
  it("follows the pointer through the stage without dropping whileTap scale", () => {
    const frames = createManualFrameLoop();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(createElement(motion.div, {
      drag: true,
      dragMomentum: false,
      whileTap: { scale: 0.95 },
      frame: frames,
    })));
    const element = host.firstElementChild as HTMLElement;
    pointer(element, "pointerdown", 1, 0, 0);
    pointer(document, "pointermove", 1, 10, 8);
    pointer(document, "pointermove", 1, 50, 40);
    act(() => frames.advance(16));
    expect(element.style.transform).toContain("translate3d(50px, 40px, 0px)");
    act(() => frames.advance(600));
    expect(Number(/scale\(([-\d.]+)\)/.exec(element.style.transform)?.[1])).toBeCloseTo(0.95, 3);
    expect(element.style.transform).toContain("translate3d(50px, 40px, 0px)");
    pointer(document, "pointerup", 1, 50, 40);
    frames.dispose();
  });
});

describe("pinch", () => {
  it("caps each trackpad wheel delta before applying logarithmic zoom", () => {
    const frames = createManualFrameLoop();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(createElement(motion.div, { pinch: { scale: { min: 1, max: 4 } }, frame: frames })));
    const element = host.firstElementChild as HTMLElement;
    const event = new MouseEvent("wheel", { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      ctrlKey: { value: true },
      deltaY: { value: -300 },
      deltaMode: { value: 0 },
      clientX: { value: 50 },
      clientY: { value: 50 },
    });
    act(() => { element.dispatchEvent(event); });
    act(() => frames.advance(16));
    expect(Number(/scale\(([-\d.]+)\)/.exec(element.style.transform)?.[1])).toBeCloseTo(Math.exp(0.5), 5);
    frames.dispose();
  });

  it("scales and rotates with two pointers, then snaps rotation on release", () => {
    const frames = createManualFrameLoop();
    const events: string[] = [];
    const pinch = {
      scale: { min: 1, max: 4 },
      rotate: { snap: 90 },
      onStart: () => events.push("start"),
      onMove: () => events.push("move"),
      onEnd: () => events.push("end"),
    };
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(createElement(motion.div, { pinch, frame: frames })));
    const element = host.firstElementChild as HTMLElement;

    pointer(element, "pointerdown", 1, 50, 50);
    pointer(element, "pointerdown", 2, 150, 50);
    pointer(document, "pointermove", 2, 0, 200);
    act(() => frames.advance(16));
    expect(element.style.transform).toContain("translate3d(-75px, 75px, 0px)");
    expect(Number(/scale\(([-\d.]+)\)/.exec(element.style.transform)?.[1])).toBeCloseTo(Math.hypot(50, 150) / 100, 6);
    expect(Number(/rotate\(([-\d.]+)deg\)/.exec(element.style.transform)?.[1])).toBeCloseTo(Math.atan2(150, -50) * 180 / Math.PI, 6);
    expect(events).toContain("start");
    expect(events).toContain("move");

    pointer(document, "pointerup", 2, 0, 200);
    pointer(document, "pointerup", 1, 50, 50);
    act(() => frames.advance(1500));
    expect(Number(/rotate\(([-\d.]+)deg\)/.exec(element.style.transform)?.[1])).toBeCloseTo(90, 5);
    expect(events).toContain("end");
    frames.dispose();
  });
});
