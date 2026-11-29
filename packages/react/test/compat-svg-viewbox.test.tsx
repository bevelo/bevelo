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

function stubRect(element: Element, width: number, height: number): void {
  const box = {
    x: 0, y: 0, width, height, top: 0, left: 0,
    right: width, bottom: height, toJSON: () => box,
  };
  Object.defineProperty(element, "getBoundingClientRect", { configurable: true, value: () => box });
}

function pointerEvent(type: string, init: { clientX?: number; clientY?: number; timeStamp?: number } = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true, cancelable: true, button: 0,
    clientX: init.clientX ?? 0, clientY: init.clientY ?? 0,
  });
  Object.defineProperty(event, "pointerId", { configurable: true, value: 1 });
  Object.defineProperty(event, "isPrimary", { configurable: true, value: true });
  Object.defineProperty(event, "pointerType", { configurable: true, value: "mouse" });
  Object.defineProperty(event, "timeStamp", { configurable: true, value: init.timeStamp ?? 1000 });
  return event as unknown as PointerEvent;
}

function translateXY(el: Element): { x: number; y: number } {
  const css = /translate3d\(\s*([-\d.]+)px,\s*([-\d.]+)px/.exec((el as HTMLElement).style.transform);
  if (css !== null) return { x: Number(css[1]), y: Number(css[2]) };
  const svg = /translate\(\s*([-\d.]+)(?:px)?(?:,|\s)\s*([-\d.]+)(?:px)?\s*\)/.exec(el.getAttribute("transform") ?? "");
  return svg === null ? { x: 0, y: 0 } : { x: Number(svg[1]), y: Number(svg[2]) };
}

/** Press, activate past the deadzone, one frame, then carry the travel. */
async function dragBy(element: Element, dx: number, dy: number): Promise<void> {
  act(() => {
    element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
  });
  act(() => {
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 50 + dx / 2, clientY: 50 + dy / 2, timeStamp: 1010 }));
  });
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  });
  act(() => {
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 50 + dx, clientY: 50 + dy, timeStamp: 1030 }));
  });
  act(() => {
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 50 + dx, clientY: 50 + dy, timeStamp: 1040 }));
  });
}

describe("drag inside an SVG viewBox", () => {
  it("scales pointer travel into viewBox units", async () => {
    const host = mount(
      createElement(
        "svg",
        { viewBox: "0 0 100 100" },
        createElement(motion.circle, { drag: true, cx: 10, cy: 10, r: 5 }),
      ),
    );
    const circle = host.querySelector("circle") as Element;
    stubRect(circle, 20, 20);
    // jsdom has no layout: stand in for the viewBox→screen mapping the
    // browser would give — 100 units drawn across 200px, so 0.5 units per px.
    const fakeSvg = {
      viewBox: { baseVal: { x: 0, y: 0, width: 100, height: 100 } },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200 }),
    };
    Object.defineProperty(circle, "ownerSVGElement", { value: fakeSvg });

    await dragBy(circle, 100, 50);

    // 100px of pointer travel is 50 viewBox units on screen — the transform
    // carries local units, not the raw px delta. pointerup may settle with a
    // transition write of the same resting value, so read what is there.
    const at = translateXY(circle);
    expect(at.x).toBeCloseTo(50, 5);
    expect(at.y).toBeCloseTo(25, 5);
    expect(circle.getAttribute("cx")).toBe("10");
    expect(circle.getAttribute("cy")).toBe("10");
  });

  it("leaves HTML drags unscaled", async () => {
    const host = mount(createElement(motion.div, { drag: true }));
    const el = host.firstElementChild as HTMLElement;
    stubRect(el, 100, 100);
    await dragBy(el, 100, 50);
    const at = translateXY(el);
    expect(at.x).toBeCloseTo(100, 5);
    expect(at.y).toBeCloseTo(50, 5);
  });
});
