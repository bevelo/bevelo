import { afterEach, describe, expect, it } from "vite-plus/test";
import { createArea } from "../src/interactions";
import { restoringAttrs } from "../src/attaching";
import { areaPoint } from "../src/foundation/direct-manipulation/area";

afterEach(() => {
  document.body.innerHTML = "";
});

const RECT = { left: 10, top: 20, width: 100, height: 50 };

function pad(width = 100, height = 50): HTMLElement {
  const element = document.createElement("div");
  element.setAttribute("data-area", "");
  element.getBoundingClientRect = () =>
    ({
      left: RECT.left,
      top: RECT.top,
      width,
      height,
      right: RECT.left + width,
      bottom: RECT.top + height,
      x: RECT.left,
      y: RECT.top,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.append(element);
  return element;
}

function pointer(
  target: Element | Document,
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

describe("areaPoint", () => {
  it("normalizes inside the box and clamps outside it", () => {
    expect(areaPoint(60, 45, RECT)).toEqual({ x: 0.5, y: 0.5 });
    expect(areaPoint(0, 0, RECT)).toEqual({ x: 0, y: 0 });
    expect(areaPoint(1000, -50, RECT)).toEqual({ x: 1, y: 0 });
  });

  it("a zero-size box maps to the origin", () => {
    expect(areaPoint(50, 50, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe("createArea press", () => {
  it("emits the press position, marks dragging, and follows moves", () => {
    const element = pad();
    const seen: { x: number; y: number }[] = [];
    const area = createArea({
      map: (point) => point,
      change: (point) => seen.push(point),
    });

    const claimed = area.press(pointer(element, "pointerdown", { clientX: 60, clientY: 45 }), element);
    expect(claimed).toBe(true);
    expect(area.dragging()).toBe(true);
    expect(element.getAttribute("data-area-dragging")).toBe("");
    expect(seen).toEqual([{ x: 0.5, y: 0.5 }]);

    pointer(document.body, "pointermove", { clientX: 110, clientY: 70 });
    expect(seen.at(-1)).toEqual({ x: 1, y: 1 });

    pointer(document.body, "pointerup", { clientX: 110, clientY: 70 });
    expect(area.dragging()).toBe(false);
    expect(element.hasAttribute("data-area-dragging")).toBe(false);
    area.dispose();
  });

  it("cancel ends the session without another emit", () => {
    const element = pad();
    const seen: unknown[] = [];
    const area = createArea({ map: (p) => p, change: (v) => seen.push(v) });

    area.press(pointer(element, "pointerdown", { clientX: 60, clientY: 45 }), element);
    pointer(document.body, "pointermove", { clientX: 70, clientY: 45 });
    const count = seen.length;
    pointer(document.body, "pointercancel");
    expect(seen).toHaveLength(count);
    expect(area.dragging()).toBe(false);
    expect(element.hasAttribute("data-area-dragging")).toBe(false);
    area.dispose();
  });

  it("refuses disabled, non-primary and non-left presses", () => {
    const element = pad();
    let disabled = false;
    const seen: unknown[] = [];
    const area = createArea({
      map: (p) => p,
      change: (v) => seen.push(v),
      disabled: () => disabled,
    });

    disabled = true;
    expect(area.press(pointer(element, "pointerdown", { clientX: 60, clientY: 45 }), element)).toBe(false);
    disabled = false;
    expect(
      area.press(pointer(element, "pointerdown", { clientX: 60, clientY: 45, isPrimary: false }), element),
    ).toBe(false);
    expect(
      area.press(
        pointer(element, "pointerdown", { clientX: 60, clientY: 45, pointerType: "mouse", button: 2 }),
        element,
      ),
    ).toBe(false);
    expect(seen).toEqual([]);
    expect(area.dragging()).toBe(false);
    area.dispose();
  });

  it("a second press while dragging is ignored", () => {
    const element = pad();
    const seen: unknown[] = [];
    const area = createArea({ map: (p) => p, change: (v) => seen.push(v) });

    area.press(pointer(element, "pointerdown", { clientX: 60, clientY: 45, pointerId: 1 }), element);
    expect(
      area.press(pointer(element, "pointerdown", { clientX: 20, clientY: 20, pointerId: 2, isPrimary: false }), element),
    ).toBe(false);
    expect(seen).toHaveLength(1);
    pointer(document.body, "pointerup", { clientX: 60, clientY: 45, pointerId: 1 });
    area.dispose();
  });

  it("dispose mid-drag ends the session and its marker", () => {
    const element = pad();
    const area = createArea({ map: (p) => p, change: () => {} });
    area.press(pointer(element, "pointerdown", { clientX: 60, clientY: 45 }), element);
    area.dispose();
    expect(area.dragging()).toBe(false);
    expect(element.hasAttribute("data-area-dragging")).toBe(false);
  });
});

describe("createArea bind", () => {
  it("delegates: resolves the pad lazily per gesture under the scope", () => {
    const scope = document.createElement("div");
    document.body.append(scope);
    const first = document.createElement("div");
    first.setAttribute("data-area", "");
    scope.append(first);
    const seen: { x: number; y: number }[] = [];
    const area = createArea({ map: (p) => p, change: (v) => seen.push(v) });
    const unbind = area.bind(scope, { pad: "[data-area]" });

    // A pad added after bind is picked up on the next gesture.
    const late = document.createElement("span");
    late.setAttribute("data-area", "");
    late.getBoundingClientRect = first.getBoundingClientRect;
    scope.append(late);

    pointer(late, "pointerdown", { clientX: 60, clientY: 45 });
    expect(seen).toHaveLength(1);
    expect(late.getAttribute("data-area-dragging")).toBe("");
    pointer(document.body, "pointerup", { clientX: 60, clientY: 45 });
    expect(seen).toHaveLength(2); // press and release each emit once

    // Outside the scope's pads nothing claims the press.
    pointer(document.body, "pointerdown", { clientX: 60, clientY: 45 });
    expect(seen).toHaveLength(2);
    unbind();
    area.dispose();
  });

  it("restores host attributes through the restoring sink", () => {
    const scope = document.createElement("div");
    document.body.append(scope);
    const element = document.createElement("div");
    element.setAttribute("data-area", "");
    element.setAttribute("data-area-dragging", "host-value");
    scope.append(element);

    const area = createArea({ map: (p) => p, change: () => {} });
    const unbind = area.bind(scope, { pad: "[data-area]", attrs: restoringAttrs() });
    pointer(element, "pointerdown", { clientX: 10, clientY: 10 });
    pointer(document.body, "pointerup", { clientX: 10, clientY: 10 });
    // While bound the marker is the behaviour's; after unbind the host's
    // original value comes back.
    unbind();
    expect(element.getAttribute("data-area-dragging")).toBe("host-value");
    area.dispose();
  });
});
