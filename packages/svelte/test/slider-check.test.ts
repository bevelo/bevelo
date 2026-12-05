// The slider on Svelte, end to end: the keys and the drag live in the parts'
// bindings, so this suite fails the moment the template stops attaching them.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Slider from "../src/slider.svelte";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

const BOX = { left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20, x: 0, y: 0, toJSON: () => ({}) };
const apps: unknown[] = [];

function host(props: Record<string, unknown>): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  apps.push(mount(Slider, { target: element, props }) as never);
  flushSync();
  return element;
}

afterEach(() => {
  while (apps.length > 0) {
    unmount(apps.pop() as never);
  }
  document.body.innerHTML = "";
});

const inputs = (root: HTMLElement) => [...root.querySelectorAll<HTMLInputElement>('input[type="range"]')];

const pointer = (target: EventTarget, type: string, clientX: number): void => {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 5, pointerId: 1, button: 0 }));
  flushSync();
};

describe("svelte slider", () => {
  it("renders a group with one range input per value", () => {
    const root = host({ defaultValue: [20, 80], name: "price" });
    expect(root.querySelector('[data-slot="slider"]')?.getAttribute("role")).toBe("group");
    expect(inputs(root).map((input) => input.value)).toEqual(["20", "80"]);
    expect(inputs(root)[0]?.getAttribute("max")).toBe("80");
    expect(root.querySelector<HTMLInputElement>('input[type="hidden"]')?.value).toBe("20/80");
  });

  it("moves the nearest thumb to a press on the track and drags it", () => {
    const onCommit = vi.fn();
    const root = host({ defaultValue: [20, 80], onCommit });
    const track = root.querySelector<HTMLElement>('[data-slot="slider-track"]')!;
    track.getBoundingClientRect = () => BOX as DOMRect;
    pointer(track, "pointerdown", 70);
    expect(inputs(root)[1]?.value).toBe("70");
    pointer(window, "pointermove", 60);
    pointer(window, "pointerup", 60);
    expect(inputs(root)[1]?.value).toBe("60");
    expect(onCommit).toHaveBeenCalledWith([20, 60], expect.objectContaining({ reason: "drag" }));
  });

  it("steps with the keyboard", () => {
    const root = host({ defaultValue: 10, step: 5 });
    inputs(root)[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    flushSync();
    expect(inputs(root)[0]?.value).toBe("15");
  });
});
