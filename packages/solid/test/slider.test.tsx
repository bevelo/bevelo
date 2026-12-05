// The slider on Solid: a group around thumbs that each hold a native range
// input, driven by the primitive's value, keys and drag.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderRoot,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "../src/slider";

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

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const inputs = (host: HTMLElement) => [...host.querySelectorAll<HTMLInputElement>('input[type="range"]')];

function key(target: Element, name: string, type: "keydown" | "keyup" = "keydown") {
  target.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }));
}

function pointer(target: EventTarget, type: string, clientX: number) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 5, pointerId: 1, button: 0 }));
}

describe("Solid Slider", () => {
  it("renders a group, the control, the track, the fill and one thumb per value", () => {
    const view = renderView(() => <Slider defaultValue={[20, 80]} name="price" />);
    const root = view.querySelector('[data-slot="slider"]');
    expect(root?.getAttribute("role")).toBe("group");
    expect(root?.querySelector('[data-slot="slider-control"] [data-slot="slider-track"] [data-slot="slider-indicator"]')).not.toBeNull();
    expect(inputs(view).map((input) => input.value)).toEqual(["20", "80"]);
    expect(view.querySelector<HTMLInputElement>('input[type="hidden"]')?.value).toBe("20/80");
  });

  it("steps a thumb with its keys and commits when the key comes up", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const view = renderView(() => <Slider defaultValue={50} onChange={onChange} onCommit={onCommit} />);
    const input = inputs(view)[0]!;
    key(input, "ArrowRight");
    key(input, "ArrowRight");
    expect(input.value).toBe("52");
    expect(onChange).toHaveBeenLastCalledWith(52, expect.objectContaining({ reason: "step-key", thumb: 0 }));
    key(input, "ArrowRight", "keyup");
    expect(onCommit).toHaveBeenCalledWith(52, expect.objectContaining({ reason: "step-key" }));
  });

  it("moves the nearest thumb to a press on the track and drags it", () => {
    const onCommit = vi.fn();
    const view = renderView(() => <Slider defaultValue={[20, 80]} onCommit={onCommit} />);
    const track = view.querySelector<HTMLElement>('[data-slot="slider-track"]')!;
    track.getBoundingClientRect = () => BOX as DOMRect;
    pointer(track, "pointerdown", 70);
    expect(inputs(view)[1]?.value).toBe("70");
    expect(document.activeElement).toBe(inputs(view)[1]);
    pointer(window, "pointermove", 60);
    pointer(window, "pointerup", 60);
    expect(inputs(view)[1]?.value).toBe("60");
    expect(onCommit).toHaveBeenCalledWith([20, 60], expect.objectContaining({ reason: "drag", thumb: 1 }));
  });

  it("follows a controlled value and reports the next one", () => {
    const [value, setValue] = createSignal(30);
    const onChange = vi.fn();
    const view = renderView(() => <Slider value={value()} onChange={onChange} />);
    key(inputs(view)[0]!, "ArrowUp");
    expect(onChange).toHaveBeenCalledWith(31, expect.anything());
    expect(inputs(view)[0]?.value).toBe("30");
    setValue(31);
    expect(inputs(view)[0]?.value).toBe("31");
  });

  it("composes the parts the host places, through Slider or SliderRoot", () => {
    for (const Root of [Slider, SliderRoot]) {
      const view = renderView(() => (
        <Root defaultValue={40}>
          <SliderValue class="value">{(state: Record<string, unknown>) => `Brightness ${String(state["text"])}`}</SliderValue>
          <SliderControl>
            <SliderTrack>
              <SliderIndicator class="fill" />
              <SliderThumb aria-label="Brightness">
                {(state: Record<string, unknown>) => <b>{String(state["thumbValue"])}</b>}
              </SliderThumb>
            </SliderTrack>
          </SliderControl>
        </Root>
      ));
      expect(view.querySelector(".value")?.textContent).toBe("Brightness 40");
      expect(view.querySelector(".fill")?.getAttribute("data-slot")).toBe("slider-indicator");
      const input = inputs(view)[0]!;
      expect(input.getAttribute("aria-label")).toBe("Brightness");
      key(input, "End");
      expect(view.querySelector("b")?.textContent).toBe("100");
      dispose?.();
      document.body.innerHTML = "";
    }
  });

  it("says how to wire a part used outside its slider", () => {
    expect(() => renderView(() => <SliderTrack />)).toThrow(/inside <Slider>/);
  });
});
