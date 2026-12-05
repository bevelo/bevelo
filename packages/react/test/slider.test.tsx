// The slider on React: a group around thumbs that each hold a native range
// input, driven by the primitive's value, keys and drag.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Field, FieldLabel } from "../src/field";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
  createSliderController,
} from "../src/slider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const inputs = (host: HTMLElement) => [...host.querySelectorAll<HTMLInputElement>('input[type="range"]')];

function key(target: Element, name: string, type: "keydown" | "keyup" = "keydown") {
  act(() => {
    target.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }));
  });
}

function pointer(target: EventTarget, type: string, clientX: number) {
  act(() => {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 5, pointerId: 1, button: 0 }));
  });
}

describe("Slider", () => {
  it("renders a group, the control, the track, the fill and one thumb per value", () => {
    const { container } = render(<Slider defaultValue={[20, 80]} name="price" />);
    const root = container.querySelector('[data-slot="slider"]');
    expect(root?.getAttribute("role")).toBe("group");
    expect(root?.querySelector('[data-slot="slider-control"] [data-slot="slider-track"] [data-slot="slider-indicator"]')).not.toBeNull();
    expect(inputs(container).map((input) => input.value)).toEqual(["20", "80"]);
    expect(container.querySelector<HTMLInputElement>('input[type="hidden"]')?.value).toBe("20/80");
  });

  it("steps a thumb with its keys and commits when the key comes up", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const { container } = render(<Slider defaultValue={50} onChange={onChange} onCommit={onCommit} />);
    const [input] = inputs(container);
    key(input!, "ArrowRight");
    key(input!, "ArrowRight");
    expect(input!.value).toBe("52");
    expect(onChange).toHaveBeenLastCalledWith(52, expect.objectContaining({ reason: "step-key", thumb: 0 }));
    expect(onCommit).not.toHaveBeenCalled();
    key(input!, "ArrowRight", "keyup");
    expect(onCommit).toHaveBeenCalledWith(52, expect.objectContaining({ reason: "step-key" }));
  });

  it("moves the nearest thumb to a press on the track and drags it", () => {
    const onCommit = vi.fn();
    const { container } = render(<Slider defaultValue={[20, 80]} onCommit={onCommit} />);
    const track = container.querySelector<HTMLElement>('[data-slot="slider-track"]')!;
    track.getBoundingClientRect = () => BOX as DOMRect;
    pointer(track, "pointerdown", 70);
    expect(inputs(container)[1]?.value).toBe("70");
    expect(document.activeElement).toBe(inputs(container)[1]);
    pointer(window, "pointermove", 60);
    pointer(window, "pointerup", 60);
    expect(inputs(container)[1]?.value).toBe("60");
    expect(onCommit).toHaveBeenCalledWith([20, 60], expect.objectContaining({ reason: "drag", thumb: 1 }));
  });

  it("follows a controlled value and reports the next one", () => {
    const onChange = vi.fn();
    const view = render(<Slider value={30} onChange={onChange} />);
    key(inputs(view.container)[0]!, "ArrowUp");
    expect(onChange).toHaveBeenCalledWith(31, expect.anything());
    expect(inputs(view.container)[0]?.value).toBe("30");
    view.rerender(<Slider value={31} onChange={onChange} />);
    expect(inputs(view.container)[0]?.value).toBe("31");
  });

  it("composes the parts the host places, with state-driven content and class names", () => {
    const { container } = render(
      <Slider defaultValue={40}>
        <SliderValue className="value">{(state) => `Brightness ${state.text}`}</SliderValue>
        <SliderControl>
          <SliderTrack>
            <SliderIndicator className={(state) => (state.dragging ? "dragging" : "idle")} />
            <SliderThumb aria-label="Brightness" render={<span />}>
              {(state) => <b>{state.thumbValue}</b>}
            </SliderThumb>
          </SliderTrack>
        </SliderControl>
      </Slider>,
    );
    expect(container.querySelector(".value")?.textContent).toBe("Brightness 40");
    expect(container.querySelector('[data-slot="slider-indicator"]')?.className).toBe("idle");
    const input = inputs(container)[0]!;
    expect(input.getAttribute("aria-label")).toBe("Brightness");
    expect(input.parentElement?.tagName).toBe("SPAN");
    key(input, "End");
    expect(container.querySelector("b")?.textContent).toBe("100");
  });

  it("gives its first thumb the field's id and name", () => {
    const { container } = render(
      <Field>
        <FieldLabel>Volume</FieldLabel>
        <Slider defaultValue={75} />
      </Field>,
    );
    const label = container.querySelector("label")!;
    const input = inputs(container)[0]!;
    expect(input.id).toBe(label.getAttribute("for"));
    expect(input.getAttribute("aria-labelledby")).toBe(label.id);
  });

  it("returns to its default on a form reset", async () => {
    const { container } = render(
      <form>
        <Slider defaultValue={50} name="volume" />
      </form>,
    );
    const input = inputs(container)[0]!;
    key(input, "End");
    expect(input.value).toBe("100");
    await act(async () => {
      container.querySelector("form")!.reset();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(input.value).toBe("50");
  });

  it("moves and focuses through a controller", () => {
    const controller = createSliderController<number[]>();
    const { container } = render(<Slider defaultValue={[20, 80]} controller={controller} />);
    act(() => {
      controller.setValue([10, 90]);
    });
    expect(inputs(container).map((input) => input.value)).toEqual(["10", "90"]);
    act(() => controller.focus(1));
    expect(document.activeElement).toBe(inputs(container)[1]);
  });
});
