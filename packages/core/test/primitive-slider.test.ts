import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sliderPrimitive } from "../src/primitives/slider";

afterEach(() => {
  document.body.innerHTML = "";
});

const BOX = { left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20, x: 0, y: 0 };

/** A real element tree with the test adapter's input translation attached. */
function mount(instance: ReturnType<typeof sliderPrimitive>): {
  root: HTMLElement;
  track: HTMLElement;
} {
  const root = document.createElement("div");
  root.setAttribute("role", "slider");
  const track = document.createElement("span");
  track.setAttribute("data-part", "track");
  root.append(track);
  document.body.append(root);
  root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;

  const rtl = (): boolean => root.matches(":dir(rtl)");
  const input = (event: PointerEvent) => {
    const rect = root.getBoundingClientRect();
    return {
      clientX: event.clientX,
      clientY: event.clientY,
      pointerId: event.pointerId,
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
      rtl: rtl(),
    };
  };
  root.addEventListener("keydown", (event) => {
    if (instance.api.keyDown({ key: event.key, rtl: rtl() })) {
      event.preventDefault();
    }
  });
  root.addEventListener("pointerdown", (event) => {
    const effects = instance.api.pointerDown(input(event));
    if (effects.preventDefault) event.preventDefault();
    if (effects.focus) root.focus();
    if (effects.capturePointer) root.setPointerCapture?.(event.pointerId);
  });
  root.addEventListener("pointermove", (event) => {
    instance.api.pointerMove(input(event));
  });
  root.addEventListener("pointerup", (event) => {
    const effects = instance.api.pointerUp(input(event));
    if (effects.releasePointer) root.releasePointerCapture?.(event.pointerId);
  });
  return { root, track };
}

function key(target: Element, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function pointer(
  target: Element,
  type: string,
  at: { clientX: number; clientY?: number },
): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientY: 5,
    pointerId: 1,
    ...at,
  });
  target.dispatchEvent(event);
  return event;
}

describe("slider primitive: structure", () => {
  it("renders the root's role, range and state hooks", () => {
    const instance = sliderPrimitive({ defaultValue: 30, label: "Volume", step: 10 });
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("slider");
    expect(root?.attrs["data-slot"]).toBe("slider");
    expect(root?.attrs["aria-valuemin"]).toBe(0);
    expect(root?.attrs["aria-valuemax"]).toBe(100);
    expect(root?.attrs["aria-valuenow"]).toBe(30);
    expect(root?.attrs["aria-label"]).toBe("Volume");
    expect(root?.attrs["aria-orientation"]).toBe("horizontal");
    expect(root?.attrs["tabindex"]).toBe(0);
    expect(root?.attrs["data-state"]).toBe("idle");
    expect(root?.attrs["data-value"]).toBe(30);
    expect(root?.attrs["data-percent"]).toBe(30);
  });

  it("clamps and snaps the value at read time", () => {
    const snapped = sliderPrimitive({ defaultValue: 27, step: 10 });
    expect(snapped.part("root")?.attrs["aria-valuenow"]).toBe(30);
    const over = sliderPrimitive({ value: 150, max: 100 });
    expect(over.part("root")?.attrs["aria-valuenow"]).toBe(100);
    expect(over.part("root")?.attrs["data-value"]).toBe(100);
  });

  it("removes the tab stop and says why when disabled", () => {
    const instance = sliderPrimitive({ disabled: true, invalid: true });
    const root = instance.part("root");
    expect(root?.attrs["tabindex"]).toBeUndefined();
    expect(root?.attrs["aria-disabled"]).toBe("true");
  });

  it("paints the track, fill and thumb as decorative parts", () => {
    const instance = sliderPrimitive({ defaultValue: 25 });
    expect(instance.part("track")?.attrs).toMatchObject({
      "data-part": "track",
      "data-slot": "slider-track",
      "aria-hidden": "true",
    });
    const fill = instance.part("fill");
    expect(fill?.attrs["data-part"]).toBe("fill");
    expect(fill?.attrs["data-slot"]).toBe("slider-indicator");
    expect(fill?.attrs["data-percent"]).toBe(25);
    expect(fill?.attrs["style"]).toBe("width: 25%;");
    const thumb = instance.part("thumb");
    expect(thumb?.attrs["data-part"]).toBe("thumb");
    expect(thumb?.attrs["data-percent"]).toBe(25);
    expect(thumb?.attrs["style"]).toContain("--slider-thumb-position: 25%;");
  });

  it("paints the vertical fill and thumb on the bottom edge", () => {
    const instance = sliderPrimitive({ defaultValue: 40, orientation: "vertical" });
    expect(instance.part("root")?.attrs["aria-orientation"]).toBe("vertical");
    expect(instance.part("fill")?.attrs["style"]).toBe("height: 40%;");
    expect(instance.part("thumb")?.attrs["style"]).toContain("bottom: 40%;");
  });

  it("exposes the value as a text part", () => {
    const instance = sliderPrimitive({ defaultValue: 64 });
    expect(instance.part("value")?.attrs["data-slot"]).toBe("slider-value");
    expect(instance.part("value")?.state).toMatchObject({ value: 64, percent: 64 });
  });
});

describe("slider primitive: keyboard", () => {
  it("steps by the step and reports each settled value", () => {
    const onChange = vi.fn();
    const instance = sliderPrimitive({ defaultValue: 10, step: 5, onChange });
    const { root } = mount(instance);
    const event = key(root, "ArrowRight");
    expect(event.defaultPrevented).toBe(true);
    expect(instance.api.value).toBe(15);
    expect(onChange).toHaveBeenLastCalledWith(15);
    key(root, "ArrowLeft");
    expect(instance.api.value).toBe(10);
  });

  it("pages by ten steps and jumps to the ends", () => {
    const instance = sliderPrimitive({ defaultValue: 50, step: 2 });
    const { root } = mount(instance);
    key(root, "PageUp");
    expect(instance.api.value).toBe(70);
    key(root, "PageDown");
    expect(instance.api.value).toBe(50);
    key(root, "Home");
    expect(instance.api.value).toBe(0);
    key(root, "End");
    expect(instance.api.value).toBe(100);
  });

  it("ignores keys it does not own", () => {
    const instance = sliderPrimitive({ defaultValue: 50 });
    const { root } = mount(instance);
    const event = key(root, "a");
    expect(event.defaultPrevented).toBe(false);
    expect(instance.api.value).toBe(50);
  });

  it("reports a controlled step without writing the host's value", () => {
    const onChange = vi.fn();
    const instance = sliderPrimitive({ value: 50, onChange });
    const { root } = mount(instance);
    key(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(51);
    expect(instance.api.value).toBe(50);
    expect(instance.part("root")?.attrs["aria-valuenow"]).toBe(50);
  });

  it("refuses every change while readOnly", () => {
    const onChange = vi.fn();
    const instance = sliderPrimitive({ defaultValue: 50, readOnly: true, onChange });
    const { root } = mount(instance);
    key(root, "ArrowRight");
    expect(instance.api.value).toBe(50);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("swaps horizontal arrows when the element reads right-to-left", () => {
    const instance = sliderPrimitive({ defaultValue: 50 });
    const { root } = mount(instance);
    root.matches = (selector: string) => selector === ":dir(rtl)";
    key(root, "ArrowRight");
    expect(instance.api.value).toBe(49);
  });
});

describe("slider primitive: pointer", () => {
  it("drags from the pressed point and settles on release", () => {
    const onChange = vi.fn();
    const instance = sliderPrimitive({ defaultValue: 50, onChange });
    const { root, track } = mount(instance);
    pointer(track, "pointerdown", { clientX: 25 });
    expect(instance.api.dragging).toBe(true);
    expect(instance.part("root")?.attrs["data-state"]).toBe("dragging");
    expect(instance.api.value).toBe(25);
    pointer(root, "pointermove", { clientX: 70 });
    expect(instance.api.value).toBe(70);
    pointer(root, "pointerup", { clientX: 70 });
    expect(instance.api.dragging).toBe(false);
    expect(instance.part("root")?.attrs["data-state"]).toBe("idle");
    expect(onChange).toHaveBeenLastCalledWith(70);
  });

  it("ignores a move that is not part of a drag", () => {
    const instance = sliderPrimitive({ defaultValue: 50 });
    const { root } = mount(instance);
    pointer(root, "pointermove", { clientX: 90 });
    expect(instance.api.value).toBe(50);
  });

  it("enters the dragging state but moves nothing while readOnly", () => {
    const instance = sliderPrimitive({ defaultValue: 50, readOnly: true });
    const { track } = mount(instance);
    pointer(track, "pointerdown", { clientX: 25 });
    expect(instance.api.dragging).toBe(true);
    expect(instance.api.value).toBe(50);
  });

  it("refuses the drag while disabled", () => {
    const instance = sliderPrimitive({ defaultValue: 50, disabled: true });
    const { track } = mount(instance);
    pointer(track, "pointerdown", { clientX: 25 });
    expect(instance.api.dragging).toBe(false);
    expect(instance.api.value).toBe(50);
  });

  it("leaves a vertical slider's value to the vertical axis", () => {
    const instance = sliderPrimitive({ defaultValue: 0, orientation: "vertical" });
    const { root } = mount(instance);
    root.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 20, height: 100, right: 20, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    pointer(root, "pointerdown", { clientX: 0, clientY: 75 });
    expect(instance.api.value).toBe(25);
  });
});

describe("slider primitive: form carrier", () => {
  it("renders a hidden input with the settled value when named", () => {
    const instance = sliderPrimitive({ name: "volume", defaultValue: 30 });
    const input = instance.part("input");
    expect(input?.tag).toBe("input");
    expect(input?.attrs).toMatchObject({
      type: "hidden",
      name: "volume",
      value: "30",
      "data-part": "input",
      "data-slot": "slider-input",
    });
    instance.api.setValue(60);
    expect(instance.part("input")?.attrs["value"]).toBe("60");
  });

  it("renders no carrier when unnamed", () => {
    expect(sliderPrimitive({ defaultValue: 30 }).part("input")).toBeUndefined();
  });
});
