// The slider's drag runtime in svelte, exercised end to end: the pointer
// gestures live in the slot binding, so this suite fails the moment the
// template stops attaching it.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Slider from "../src/slider.svelte";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}
if (typeof Element !== "undefined" && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
}

const BOX = { left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20, x: 0, y: 0 };

const apps: unknown[] = [];

function host(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

afterEach(() => {
  while (apps.length > 0) {
    unmount(apps.pop() as never);
  }
  document.body.innerHTML = "";
});

const rootOf = (hostElement: HTMLElement): HTMLElement => {
  const element = hostElement.querySelector<HTMLElement>('[role="slider"]');
  if (element === null) throw new Error("no slider");
  return element;
};

const pointer = (target: Element, type: string, clientX: number): void => {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 5, pointerId: 1 }),
  );
};

describe("svelte slider binding", () => {
  it("renders the contract", () => {
    const root = host();
    apps.push(mount(Slider, { target: root, props: { label: "Volume", defaultValue: 40 } }) as never);
    flushSync();
    const slider = rootOf(root);
    expect(slider.getAttribute("aria-valuemin")).toBe("0");
    expect(slider.getAttribute("aria-valuemax")).toBe("100");
    expect(slider.getAttribute("aria-valuenow")).toBe("40");
  });

  it("drags from the pressed point and settles on release", () => {
    const root = host();
    apps.push(mount(Slider, { target: root, props: { label: "Volume", defaultValue: 50 } }) as never);
    flushSync();
    const slider = rootOf(root);
    slider.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    const thumb = slider.querySelector("[data-part=thumb]") ?? slider;
    pointer(thumb, "pointerdown", 75);
    flushSync();
    expect(slider.getAttribute("aria-valuenow")).toBe("75");
    pointer(slider, "pointermove", 20);
    flushSync();
    expect(slider.getAttribute("aria-valuenow")).toBe("20");
    pointer(slider, "pointerup", 20);
    flushSync();
    expect(slider.getAttribute("aria-valuenow")).toBe("20");
  });

  it("steps with the keyboard", () => {
    const root = host();
    apps.push(mount(Slider, { target: root, props: { defaultValue: 10, step: 5 } }) as never);
    flushSync();
    const slider = rootOf(root);
    slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    flushSync();
    expect(slider.getAttribute("aria-valuenow")).toBe("15");
  });
});
