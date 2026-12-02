// The number input's scrub area: drag distance to whole steps.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { bindNumberScrub, scrubSteps } from "../src/bindings/number-scrub";

afterEach(() => {
  document.body.innerHTML = "";
});

function pointer(type: string, init: { clientX?: number; clientY?: number; button?: number }): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init }) as unknown as PointerEvent;
  Object.defineProperty(event, "pointerId", { value: 1 });
  return event;
}

describe("scrubSteps", () => {
  it.each([
    [0, 8, 0, 0],
    [7, 8, 0, 7],
    [8, 8, 1, 0],
    [17, 8, 2, 1],
    [-17, 8, -2, -1],
    [5, 0, 5, 0],
    [5, -3, 5, 0],
  ])("%d px at %d px per step is %d steps, %d left", (distance, perStep, steps, rest) => {
    expect(scrubSteps(distance, perStep)).toEqual({ steps, rest });
  });
});

describe("bindNumberScrub", () => {
  it("steps by the dragged distance, carries the remainder and reports the scrub", () => {
    const area = document.createElement("div");
    document.body.append(area);
    const step = vi.fn();
    const onScrub = vi.fn();
    const detach = bindNumberScrub(area, { step, blocked: () => false, pixelsPerStep: 10, onScrub });
    area.dispatchEvent(pointer("pointerdown", { clientX: 100, button: 0 }));
    expect(area.hasAttribute("data-scrubbing")).toBe(true);
    area.dispatchEvent(pointer("pointermove", { clientX: 106 }));
    expect(step).not.toHaveBeenCalled();
    area.dispatchEvent(pointer("pointermove", { clientX: 125 }));
    expect(step).toHaveBeenLastCalledWith(2);
    area.dispatchEvent(pointer("pointermove", { clientX: 110 }));
    expect(step).toHaveBeenLastCalledWith(-1);
    area.dispatchEvent(pointer("pointerup", { clientX: 110 }));
    expect(area.hasAttribute("data-scrubbing")).toBe(false);
    expect(onScrub).toHaveBeenLastCalledWith({ scrubbing: false, x: 110, y: 0 });
    area.dispatchEvent(pointer("pointermove", { clientX: 200 }));
    expect(step).toHaveBeenCalledTimes(2);
    detach();
  });

  it("steps up as a vertical drag goes up, and ignores a blocked input", () => {
    const area = document.createElement("div");
    const step = vi.fn();
    let blocked = true;
    bindNumberScrub(area, { step, blocked: () => blocked, direction: "vertical", pixelsPerStep: 5 });
    area.dispatchEvent(pointer("pointerdown", { clientY: 50, button: 0 }));
    area.dispatchEvent(pointer("pointermove", { clientY: 40 }));
    expect(step).not.toHaveBeenCalled();
    blocked = false;
    area.dispatchEvent(pointer("pointerdown", { clientY: 50, button: 0 }));
    area.dispatchEvent(pointer("pointermove", { clientY: 40 }));
    expect(step).toHaveBeenLastCalledWith(2);
  });
});
