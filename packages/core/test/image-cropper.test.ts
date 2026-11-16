import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  clampOffset,
  clampZoom,
  computeCrop,
  imageCropper,
  maxOffset,
} from "../src/components/image-cropper";
import { flush } from "../src/signal";

type Options = Parameters<typeof imageCropper>[0];
type Instance = ReturnType<typeof imageCropper>;

const settle = () => flush();

let instances: Instance[] = [];

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

/**
 * jsdom has no layout, so the viewport has to be told its size. The instance is
 * created first (its own first measurement sees zeros, which is honest), then
 * the box is stubbed and the props are re-applied so every measurement-driven
 * effect runs against the stub.
 */
function mount(options: Options = {}, size = { width: 200, height: 200 }): Instance {
  const instance = imageCropper(options);
  document.body.append(instance.element);
  instances.push(instance);
  const viewport = instance.element.querySelector<HTMLElement>("[data-viewport]");
  if (!viewport) {
    throw new Error("no viewport");
  }
  viewport.getBoundingClientRect = () => rect(0, 0, size.width, size.height);
  instance.update(options);
  settle();
  return instance;
}

function viewport(instance: Instance): HTMLElement {
  const found = instance.element.querySelector<HTMLElement>("[data-viewport]");
  if (!found) {
    throw new Error("no viewport");
  }
  return found;
}

function image(instance: Instance): HTMLElement {
  const found = instance.element.querySelector<HTMLElement>("[data-image]");
  if (!found) {
    throw new Error("no image");
  }
  return found;
}

function cropArea(instance: Instance): HTMLElement {
  const found = instance.element.querySelector<HTMLElement>("[data-crop]");
  if (!found) {
    throw new Error("no crop area");
  }
  return found;
}

function zoomByButton(instance: Instance, direction: "in" | "out"): void {
  const button = instance.element.querySelector<HTMLElement>(`[data-zoom="${direction}"]`);
  if (!button) {
    throw new Error("no zoom button");
  }
  button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  settle();
}

function pointer(element: Element, type: string, x: number, y: number): void {
  element.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      clientX: x,
      clientY: y,
      button: 0,
    }),
  );
}

function drag(instance: Instance, from: { x: number; y: number }, to: { x: number; y: number }): void {
  const target = viewport(instance);
  pointer(target, "pointerdown", from.x, from.y);
  // The sensor activates on the first move and starts measuring from the point
  // that activated it, so that move is at the origin and the next one is the
  // displacement being tested.
  pointer(target, "pointermove", from.x, from.y);
  pointer(target, "pointermove", to.x, to.y);
  pointer(target, "pointerup", to.x, to.y);
  settle();
}

function key(element: Element, name: string, shift = false): void {
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, shiftKey: shift, bubbles: true, cancelable: true }),
  );
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("crop geometry", () => {
  it("clamps zoom into the allowed range", () => {
    expect(clampZoom(2, 1, 4)).toBe(2);
    expect(clampZoom(0.5, 1, 4)).toBe(1);
    expect(clampZoom(9, 1, 4)).toBe(4);
    expect(clampZoom(Number.NaN, 1, 4)).toBe(1);
  });

  it("allows panning by half the overflow", () => {
    expect(maxOffset({ width: 200, height: 100 }, 1)).toEqual({ x: 0, y: 0 });
    expect(maxOffset({ width: 200, height: 100 }, 2)).toEqual({ x: 100, y: 50 });
    expect(clampOffset({ x: 500, y: -500 }, { width: 200, height: 100 }, 2)).toEqual({
      x: 100,
      y: -50,
    });
  });

  it("crops the whole viewport when no aspect is given", () => {
    expect(computeCrop({ viewport: { width: 200, height: 100 } })).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 100,
    });
  });

  it("centres the largest rectangle of the requested aspect", () => {
    expect(computeCrop({ viewport: { width: 200, height: 100 }, aspect: 1 })).toEqual({
      x: 50,
      y: 0,
      width: 100,
      height: 100,
    });
    expect(computeCrop({ viewport: { width: 100, height: 200 }, aspect: 2 })).toEqual({
      x: 0,
      y: 75,
      width: 100,
      height: 50,
    });
  });
});

describe("image-cropper rendering", () => {
  it("gives the image role=img and the label, not the box around it", () => {
    const instance = mount({ src: "/photo.png", label: "Profile photo" });
    const region = viewport(instance);
    // The viewport holds the crop slider, and a role whose children are
    // presentational cannot contain a focusable control.
    expect(region.hasAttribute("role")).toBe(false);
    expect(region.hasAttribute("aria-label")).toBe(false);
    expect(region.style.overflow).toBe("hidden");
    expect(region.style.position).toBe("relative");
    const picture = image(instance);
    expect(picture.getAttribute("role")).toBe("img");
    expect(picture.getAttribute("aria-label")).toBe("Profile photo");
    expect(picture.getAttribute("src")).toBe("/photo.png");
    expect(picture.getAttribute("alt")).toBe("");
    expect(picture.style.transform).toBe("translate(0px, 0px) scale(1)");
  });

  it("names the crop area after the image, without repeating it", () => {
    const instance = mount({ label: "Profile photo" });
    expect(image(instance).getAttribute("aria-label")).toBe("Profile photo");
    expect(cropArea(instance).getAttribute("aria-label")).toBe("Profile photo area");
    expect(cropArea(instance).getAttribute("aria-roledescription")).toBe("crop area");
  });

  it("names the image and the crop area when no label is given", () => {
    const instance = mount();
    expect(image(instance).getAttribute("aria-label")).toBe("Image crop");
    expect(cropArea(instance).getAttribute("aria-label")).toBe("Image crop area");
  });

  it("sizes the crop rectangle to the aspect", () => {
    const instance = mount({ aspect: 1 }, { width: 200, height: 100 });
    const box = cropArea(instance);
    expect(box.style.left).toBe("50px");
    expect(box.style.top).toBe("0px");
    expect(box.style.width).toBe("100px");
    expect(box.style.height).toBe("100px");
  });

  it("renders the zoom range on the crop area and the zoom slider", () => {
    const instance = mount({ minZoom: 1, maxZoom: 3, zoom: 2 });
    const box = cropArea(instance);
    expect(box.getAttribute("role")).toBe("slider");
    expect(box.getAttribute("aria-valuemin")).toBe("1");
    expect(box.getAttribute("aria-valuemax")).toBe("3");
    expect(box.getAttribute("aria-valuenow")).toBe("2");
    expect(box.getAttribute("aria-valuetext")).toBe("Zoom 2x");
    expect(image(instance).style.transform).toBe("translate(0px, 0px) scale(2)");
    const slider = instance.element.querySelector<HTMLInputElement>("[data-zoom-slider]");
    expect(slider?.getAttribute("aria-label")).toBe("Zoom");
    expect(slider?.getAttribute("max")).toBe("3");
  });

  it("puts the controlled offset into the transform", () => {
    const instance = mount({ zoom: 2, offsetX: 20, offsetY: -10 });
    expect(image(instance).style.transform).toBe("translate(20px, -10px) scale(2)");
  });
});

describe("image-cropper zoom", () => {
  it("zooms with the buttons and reports the crop", () => {
    const onCropChange = vi.fn();
    const instance = mount({ onCropChange });
    zoomByButton(instance, "in");
    expect(instance.api.zoom()).toBe(1.25);
    expect(instance.element.getAttribute("data-zoom")).toBe("1.25");
    expect(image(instance).style.transform).toBe("translate(0px, 0px) scale(1.25)");
    zoomByButton(instance, "out");
    expect(instance.api.zoom()).toBe(1);
    expect(onCropChange).toHaveBeenCalled();
    const last = onCropChange.mock.calls.at(-1)?.[0];
    expect(last).toMatchObject({ zoom: 1, offsetX: 0, offsetY: 0 });
    expect(last.crop).toEqual({ x: 0, y: 0, width: 200, height: 200 });
  });

  it("clamps at maxZoom and disables the button there", () => {
    const instance = mount({ minZoom: 1, maxZoom: 4, zoom: 3.8 });
    zoomByButton(instance, "in");
    zoomByButton(instance, "in");
    expect(instance.api.zoom()).toBe(4);
    const inButton = instance.element.querySelector<HTMLElement>('[data-zoom="in"]');
    expect(inButton?.hasAttribute("disabled")).toBe(true);
  });

  it("zooms from the range input", () => {
    const instance = mount({ minZoom: 1, maxZoom: 4 });
    const slider = instance.element.querySelector<HTMLInputElement>("[data-zoom-slider]");
    if (!slider) {
      throw new Error("no slider");
    }
    slider.value = "2.5";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    settle();
    expect(instance.api.zoom()).toBe(2.5);
    expect(cropArea(instance).getAttribute("aria-valuenow")).toBe("2.5");
  });

  it("zooms from the wheel", () => {
    const instance = mount({ minZoom: 1, maxZoom: 4 });
    viewport(instance).dispatchEvent(
      new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true }),
    );
    settle();
    expect(instance.api.zoom()).toBe(1.25);
    viewport(instance).dispatchEvent(
      new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true }),
    );
    settle();
    expect(instance.api.zoom()).toBe(1);
  });

  it("zooms about the pointer, so the pixel under it stays put", () => {
    const instance = mount({ minZoom: 1, maxZoom: 4 }, { width: 200, height: 200 });
    // A wheel on the right edge of a 200x200 viewport: the pivot is 100px right
    // of the centre, so 1x -> 1.25x moves the image 25px left. The pivot is
    // foundation/direct-manipulation’s transformAbout, and the cover clamp
    // happens to allow exactly that much travel, so both numbers are exact.
    viewport(instance).dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: -100,
        clientX: 200,
        clientY: 100,
        bubbles: true,
        cancelable: true,
      }),
    );
    settle();
    expect(instance.api.zoom()).toBe(1.25);
    expect(instance.api.offset()).toEqual({ x: -25, y: 0 });
  });

  it("zooms from the crop area's keyboard, including Shift and the ends", () => {
    const instance = mount({ minZoom: 1, maxZoom: 4 });
    key(cropArea(instance), "ArrowRight");
    settle();
    expect(instance.api.zoom()).toBe(1.25);
    key(cropArea(instance), "ArrowRight", true);
    settle();
    expect(instance.api.zoom()).toBe(2.25);
    key(cropArea(instance), "End");
    settle();
    expect(instance.api.zoom()).toBe(4);
    key(cropArea(instance), "Home");
    settle();
    expect(instance.api.zoom()).toBe(1);
  });
});

describe("image-cropper dragging", () => {
  it("pans the image with a pointer drag", () => {
    const instance = mount({ zoom: 2 });
    drag(instance, { x: 100, y: 100 }, { x: 130, y: 90 });
    expect(instance.api.offset()).toEqual({ x: 30, y: -10 });
    expect(instance.element.getAttribute("data-offset-x")).toBe("30");
    expect(image(instance).style.transform).toBe("translate(30px, -10px) scale(2)");
  });

  it("clamps the pan so the image always covers the viewport", () => {
    const instance = mount({ zoom: 2 });
    drag(instance, { x: 50, y: 50 }, { x: 550, y: 450 });
    expect(instance.api.offset()).toEqual({ x: 100, y: 100 });
    drag(instance, { x: 550, y: 450 }, { x: 50, y: 50 });
    expect(instance.api.offset()).toEqual({ x: -100, y: -100 });
  });

  it("re-clamps the pan when the zoom drops", () => {
    const instance = mount({ zoom: 2 });
    drag(instance, { x: 50, y: 50 }, { x: 550, y: 50 });
    expect(instance.api.offset()).toEqual({ x: 100, y: 0 });
    instance.api.zoomTo(1);
    settle();
    expect(instance.api.offset()).toEqual({ x: 0, y: 0 });
  });

  it("reports the crop after a drag", () => {
    const onCropChange = vi.fn();
    const instance = mount({ zoom: 2, onCropChange });
    drag(instance, { x: 10, y: 10 }, { x: 40, y: 10 });
    const last = onCropChange.mock.calls.at(-1)?.[0];
    expect(last).toMatchObject({ zoom: 2, offsetX: 30, offsetY: 0 });
    expect(last.crop).toEqual({ x: 0, y: 0, width: 200, height: 200 });
  });
});

describe("image-cropper disabled and disposal", () => {
  it("refuses gestures and disables the controls when disabled", () => {
    const instance = mount({ disabled: true, zoom: 2 });
    // The disabled state lives on the control, not on the picture: the crop
    // slider is what a keyboard user reaches, and it says it cannot be used.
    expect(cropArea(instance).getAttribute("aria-disabled")).toBe("true");
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    expect(cropArea(instance).hasAttribute("tabindex")).toBe(false);
    const buttons = [...instance.element.querySelectorAll("[data-zoom]")];
    expect(buttons.every((button) => button.hasAttribute("disabled"))).toBe(true);
    const slider = instance.element.querySelector<HTMLInputElement>("[data-zoom-slider]");
    expect(slider?.hasAttribute("disabled")).toBe(true);

    drag(instance, { x: 100, y: 100 }, { x: 150, y: 150 });
    expect(instance.api.offset()).toEqual({ x: 0, y: 0 });
    viewport(instance).dispatchEvent(
      new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true }),
    );
    settle();
    expect(instance.api.zoom()).toBe(2);
    key(cropArea(instance), "End");
    settle();
    expect(instance.api.zoom()).toBe(2);
  });

  it("stops responding after dispose", () => {
    const instance = mount({ minZoom: 1, maxZoom: 4 });
    instance.dispose();
    zoomByButton(instance, "in");
    expect(instance.api.zoom()).toBe(1);
    expect(instance.element.getAttribute("data-zoom")).toBe("1");
  });
});
