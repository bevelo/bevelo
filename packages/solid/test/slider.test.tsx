// The slider on Solid's headless path, whole and composed.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Slider,
  SliderControl,
  SliderFill,
  SliderRoot,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "../src/slider";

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

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const rootOf = (host: HTMLElement): HTMLElement => {
  const element = host.querySelector<HTMLElement>('[role="slider"]');
  if (element === null) {
    throw new Error("no slider");
  }
  return element;
};

const pointer = (target: Element, type: string, clientX: number): void => {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY: 5,
      pointerId: 1,
    }),
  );
};

const key = (target: Element, name: string): void => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );
};

describe("Solid Slider", () => {
  it("renders the root's contract and its own track, fill and thumb", () => {
    const view = renderView(() => <Slider label="Volume" defaultValue={40} />);
    const root = rootOf(view);
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("100");
    expect(root.getAttribute("aria-valuenow")).toBe("40");
    expect(root.getAttribute("aria-label")).toBe("Volume");
    expect(root.querySelector("[data-part=fill]")?.getAttribute("data-percent")).toBe("40");
    expect(root.querySelector("[data-part=thumb]")?.getAttribute("data-percent")).toBe("40");
  });

  it("steps with the keyboard and reports each value", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Slider defaultValue={10} step={5} onChange={onChange} />);
    const root = rootOf(view);
    key(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(15);
    expect(root.getAttribute("aria-valuenow")).toBe("15");
    key(root, "Home");
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    key(root, "End");
    expect(root.getAttribute("aria-valuenow")).toBe("100");
  });

  it("drags from the pressed point and settles on release", () => {
    const view = renderView(() => <Slider label="Volume" defaultValue={50} />);
    const root = rootOf(view);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    const thumb = root.querySelector("[data-part=thumb]")!;
    pointer(thumb, "pointerdown", 75);
    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(root.getAttribute("aria-valuenow")).toBe("75");
    pointer(root, "pointermove", 20);
    expect(root.getAttribute("aria-valuenow")).toBe("20");
    pointer(root, "pointerup", 20);
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.getAttribute("aria-valuenow")).toBe("20");
  });

  it("focuses the root and captures the pointer through the adapter", () => {
    const view = renderView(() => <Slider label="Volume" defaultValue={50} />);
    const root = rootOf(view);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    const capture = vi.fn();
    const release = vi.fn();
    root.setPointerCapture = capture;
    root.releasePointerCapture = release;

    pointer(root, "pointerdown", 75);
    expect(document.activeElement).toBe(root);
    expect(capture).toHaveBeenCalledWith(1);
    pointer(root, "pointerup", 75);
    expect(release).toHaveBeenCalledWith(1);
  });

  it("keeps a controlled value while reporting the gesture", () => {
    const [value, setValue] = createSignal(50);
    const onChange = vi.fn();
    const view = renderView(() => (
      <Slider label="Volume" value={value()} onChange={onChange} />
    ));
    const root = rootOf(view);
    key(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(51);
    expect(root.getAttribute("aria-valuenow")).toBe("50");
    setValue(60);
    expect(root.getAttribute("aria-valuenow")).toBe("60");
  });

  it("keeps the hidden form carrier in step with the value", () => {
    const view = renderView(() => <Slider label="Volume" name="volume" defaultValue={30} />);
    const input = view.querySelector<HTMLInputElement>("input");
    expect(input?.type).toBe("hidden");
    expect(input?.name).toBe("volume");
    expect(input?.value).toBe("30");
    key(rootOf(view), "ArrowRight");
    expect(view.querySelector<HTMLInputElement>("input")?.value).toBe("31");
  });

  it("honours the render escape hatch on the root", () => {
    const view = renderView(() => (
      <Slider
        label="Volume"
        defaultValue={20}
        render={(part) => <section {...part} data-own="root" />}
      />
    ));
    const root = rootOf(view);
    expect(root.tagName).toBe("SECTION");
    expect(root.getAttribute("data-own")).toBe("root");
    expect(root.getAttribute("aria-valuenow")).toBe("20");
  });

  it("composes the reference's surface and keeps the root contract", () => {
    const view = renderView(() => (
      <Slider label="Volume" defaultValue={64}>
        <SliderValue />
        <SliderControl>
          <SliderTrack>
            <SliderFill />
            <SliderThumb />
          </SliderTrack>
        </SliderControl>
      </Slider>
    ));
    const root = rootOf(view);
    expect(root.getAttribute("aria-valuenow")).toBe("64");
    expect(view.querySelector("[data-part=fill]")).not.toBeNull();
    expect(view.querySelector("[data-part=thumb]")).not.toBeNull();
    const value = view.querySelector<HTMLElement>("[data-slot=slider-value]");
    expect(value?.textContent).toBe("64");
    key(root, "ArrowRight");
    expect(value?.textContent).toBe("65");
  });

  it("composes through SliderRoot too", () => {
    const view = renderView(() => (
      <SliderRoot label="Volume" defaultValue={25}>
        <SliderControl>
          <SliderTrack>
            <SliderThumb />
          </SliderTrack>
        </SliderControl>
      </SliderRoot>
    ));
    expect(rootOf(view).getAttribute("aria-valuenow")).toBe("25");
  });

  it("says how to wire a part used outside its slider", () => {
    expect(() => renderView(() => <SliderThumb />)).toThrow(/must be rendered inside <Slider>/u);
  });

  it("merges a host class onto a part and keeps the kit's attributes", () => {
    const view = renderView(() => (
      <Slider label="Volume" defaultValue={10}>
        <SliderControl class="own-control">
          <SliderTrack class="own-track" data-testid="track">
            <SliderThumb />
          </SliderTrack>
        </SliderControl>
      </Slider>
    ));
    const root = rootOf(view);
    expect(root.classList.contains("own-control")).toBe(true);
    expect(root.getAttribute("aria-valuenow")).toBe("10");
    expect(view.querySelector("[data-testid=track]")?.classList.contains("own-track")).toBe(true);
    expect(view.querySelector("[data-testid=track]")?.getAttribute("data-part")).toBe("track");
  });
});
