import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { clamp, slider, snap, valueFromPointer } from "../src/components/slider";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof slider>[0] = {}) {
  const instance = slider(options);
  document.body.append(instance.element);
  instance.element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 100, height: 10 }) as DOMRect;
  return instance;
}

const key = (element: Element, name: string) =>
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );

const pointer = (element: Element, type: string, at: { clientX: number; clientY: number }) =>
  element.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, ...at, pointerId: 1 }),
  );

describe("geometry", () => {
  it("snaps to the step in the step's own precision", () => {
    expect(snap(0.30000000000000004, 0, 0.1)).toBe(0.3);
    expect(snap(27, 0, 10)).toBe(30);
    expect(snap(5, 0, 0)).toBe(5);
  });

  it("clamps to the range", () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(50, 0, 10)).toBe(10);
  });

  it("reads a horizontal position", () => {
    const rect = { left: 0, top: 0, width: 100, height: 10 };
    expect(valueFromPointer({ clientX: 25, clientY: 5 }, rect, {
      min: 0,
      max: 100,
      orientation: "horizontal",
      rtl: false,
    })).toBe(25);
  });

  it("reads an RTL position from the right", () => {
    const rect = { left: 0, top: 0, width: 100, height: 10 };
    expect(valueFromPointer({ clientX: 25, clientY: 5 }, rect, {
      min: 0,
      max: 100,
      orientation: "horizontal",
      rtl: true,
    })).toBe(75);
  });

  it("reads a vertical position from the bottom", () => {
    const rect = { left: 0, top: 0, width: 10, height: 100 };
    expect(valueFromPointer({ clientX: 5, clientY: 25 }, rect, {
      min: 0,
      max: 100,
      orientation: "vertical",
      rtl: false,
    })).toBe(75);
  });
});

describe("slider", () => {
  it("renders a slider with its range and value", () => {
    const instance = mount({ defaultValue: 40 });
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("slider");
    expect(element.getAttribute("aria-valuemin")).toBe("0");
    expect(element.getAttribute("aria-valuemax")).toBe("100");
    expect(element.getAttribute("aria-valuenow")).toBe("40");
    expect(element.getAttribute("data-percent")).toBe("40");
    expect(element.getAttribute("tabindex")).toBe("0");
  });

  it("steps from the keyboard and clamps at the ends", () => {
    const instance = mount({ defaultValue: 0, step: 5 });
    const element = instance.element;
    key(element, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(5);
    key(element, "PageUp");
    settle();
    expect(instance.api.value).toBe(55);
    key(element, "End");
    settle();
    expect(instance.api.value).toBe(100);
    key(element, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(100);
    key(element, "Home");
    settle();
    expect(instance.api.value).toBe(0);
    expect(element.getAttribute("aria-valuenow")).toBe("0");
  });

  it("follows the reading direction in RTL", () => {
    const instance = slider({ defaultValue: 50 });
    instance.element.setAttribute("dir", "rtl");
    document.body.append(instance.element);
    key(instance.element, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(49);
    key(instance.element, "ArrowLeft");
    settle();
    expect(instance.api.value).toBe(50);
  });

  it("is vertical when asked", () => {
    const instance = mount({ defaultValue: 50, orientation: "vertical" });
    expect(instance.element.getAttribute("aria-orientation")).toBe("vertical");
    key(instance.element, "ArrowUp");
    settle();
    expect(instance.api.value).toBe(51);
    key(instance.element, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(51);
  });

  it("drags: pointer down, move, up", () => {
    const instance = mount({ step: 10 });
    const element = instance.element;
    pointer(element, "pointerdown", { clientX: 27, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(30);
    expect(element.getAttribute("data-state")).toBe("dragging");

    pointer(element, "pointermove", { clientX: 64, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(60);

    pointer(element, "pointerup", { clientX: 92, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(90);
    expect(element.getAttribute("data-state")).toBe("idle");
  });

  it("ignores a move when not dragging", () => {
    const instance = mount({ defaultValue: 10 });
    pointer(instance.element, "pointermove", { clientX: 90, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(10);
  });

  it("does nothing while disabled", () => {
    const instance = mount({ defaultValue: 20, disabled: true });
    const element = instance.element;
    expect(element.hasAttribute("tabindex")).toBe(false);
    expect(element.getAttribute("aria-disabled")).toBe("true");
    key(element, "ArrowRight");
    pointer(element, "pointerdown", { clientX: 90, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(20);
  });

  it("re-renders when the range changes", () => {
    const instance = mount({ defaultValue: 50 });
    instance.update({ min: 0, max: 200, step: 1, defaultValue: 50 });
    settle();
    expect(instance.element.getAttribute("aria-valuemax")).toBe("200");
    expect(instance.element.getAttribute("data-percent")).toBe("25");
  });
});

describe("slider controlled value", () => {
  it("renders the controlled value and clamps it to the range", () => {
    const instance = mount({ value: 40 });
    expect(instance.element.getAttribute("aria-valuenow")).toBe("40");
    expect(instance.element.getAttribute("data-percent")).toBe("40");

    instance.update({ value: 150 });
    settle();
    expect(instance.element.getAttribute("aria-valuenow")).toBe("100");
    expect(instance.element.getAttribute("data-percent")).toBe("100");

    instance.update({ value: -20 });
    settle();
    expect(instance.element.getAttribute("aria-valuenow")).toBe("0");
    expect(instance.element.getAttribute("data-percent")).toBe("0");
  });

  it("reports a drag without writing the value the host has not accepted", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 20, step: 10, onValueChange });
    pointer(instance.element, "pointerdown", { clientX: 64, clientY: 5 });
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith(60);
    expect(instance.api.value).toBe(20);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("20");

    instance.update({ value: 60, step: 10, onValueChange });
    settle();
    expect(instance.element.getAttribute("aria-valuenow")).toBe("60");
  });

  it("reports arrow keys without writing the value the host has not accepted", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 20, step: 5, onValueChange });
    key(instance.element, "ArrowRight");
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith(25);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("20");
    expect(instance.api.value).toBe(20);

    instance.update({ value: 25, step: 5, onValueChange });
    settle();
    expect(instance.element.getAttribute("aria-valuenow")).toBe("25");
  });

  it("reports an api setValue on the host's channel", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 30, onValueChange });
    instance.api.setValue(80);
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith(80);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("30");
  });

  it("still writes its own state when uncontrolled", () => {
    const instance = mount({ defaultValue: 20 });
    key(instance.element, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(21);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("21");
  });
});

describe("slider parts", () => {
  it("renders the track, its fill and the thumb as children of the root", () => {
    const instance = mount({ defaultValue: 40 });
    const element = instance.element;
    const track = element.querySelector<HTMLElement>('[data-part="track"]');
    const fill = element.querySelector<HTMLElement>('[data-part="fill"]');
    const thumb = element.querySelector<HTMLElement>('[data-part="thumb"]');
    expect(track).not.toBeNull();
    expect(fill).not.toBeNull();
    expect(thumb).not.toBeNull();
    expect(track?.tagName).toBe("SPAN");
    expect(fill?.tagName).toBe("SPAN");
    expect(thumb?.tagName).toBe("SPAN");
    expect(fill?.parentElement).toBe(track);
    expect(track?.parentElement).toBe(element);
    expect(thumb?.parentElement).toBe(element);
    // The parts paint the value, so each carries the number CSS reads; the
    // track does not take one. The root keeps the one it always had.
    expect(element.getAttribute("data-percent")).toBe("40");
    expect(fill?.getAttribute("data-percent")).toBe("40");
    expect(thumb?.getAttribute("data-percent")).toBe("40");
    expect(track?.hasAttribute("data-percent")).toBe(false);
    for (const part of [track, fill, thumb]) {
      expect(part?.hasAttribute("role")).toBe(false);
      expect(part?.getAttribute("aria-hidden")).toBe("true");
    }
    // The root is still the role=slider element and still carries no marker.
    expect(element.getAttribute("role")).toBe("slider");
    expect(element.hasAttribute("data-part")).toBe(false);
  });

  it("moves the parts with the value", () => {
    const instance = mount({ defaultValue: 10, step: 10 });
    const element = instance.element;
    key(element, "ArrowRight");
    settle();
    expect(element.querySelector('[data-part="fill"]')?.getAttribute("data-percent")).toBe("20");
    expect(element.querySelector('[data-part="thumb"]')?.getAttribute("data-percent")).toBe("20");
  });

  it("drags when the pointer lands on a painted part", () => {
    const instance = mount({ step: 10 });
    const thumb = instance.element.querySelector('[data-part="thumb"]');
    const track = instance.element.querySelector('[data-part="track"]');
    expect(thumb).not.toBeNull();
    expect(track).not.toBeNull();
    // The gesture belongs to the root, so a pointer that starts on the paint
    // still drags: the parts are decoration, not hit targets of their own.
    pointer(thumb as Element, "pointerdown", { clientX: 27, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(30);
    pointer(track as Element, "pointermove", { clientX: 64, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(60);
    pointer(thumb as Element, "pointerup", { clientX: 92, clientY: 5 });
    settle();
    expect(instance.api.value).toBe(90);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });
});

describe("slider naming", () => {
  it("takes its accessible name from label", () => {
    const instance = mount({ label: "Volume" });
    expect(instance.element.getAttribute("aria-label")).toBe("Volume");
    expect(instance.element.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("points at a host element through labelledBy", () => {
    const instance = mount({ label: "Volume", labelledBy: "volume-heading" });
    expect(instance.element.getAttribute("aria-labelledby")).toBe("volume-heading");
    expect(instance.element.getAttribute("aria-label")).toBe("Volume");
  });

  it("has no name attributes when neither prop is given", () => {
    const instance = mount({});
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
    expect(instance.element.hasAttribute("aria-labelledby")).toBe(false);
  });
});

describe("form participation", () => {
  it("submits its value through a hidden input when named", () => {
    const instance = mount({ name: "volume", defaultValue: 30 });
    const carrier = instance.element.querySelector<HTMLInputElement>(
      "input[data-form-value]",
    );
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("volume");
    expect(carrier?.value).toBe("30");
    expect(carrier?.getAttribute("data-slot")).toBe("slider-input");
  });

  it("renders no carrier when unnamed", () => {
    const instance = mount({ defaultValue: 30 });
    expect(instance.element.querySelector("input[data-form-value]")).toBeNull();
  });
});
