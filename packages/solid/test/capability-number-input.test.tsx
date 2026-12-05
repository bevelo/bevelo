// What NumberInput offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { NumberInput, NumberInputScrubArea, createNumberInputController } from "../src/number-input";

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

function drag(area: Element, from: number, to: number): void {
  const make = (type: string, clientX: number): Event => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 });
    Object.defineProperty(event, "pointerId", { value: 1 });
    return event;
  };
  area.dispatchEvent(make("pointerdown", from));
  area.dispatchEvent(make("pointermove", to));
  area.dispatchEvent(make("pointerup", to));
}

describe("capability parity: Solid NumberInput", () => {
  it("capability(number-input.controller) steps, sets, reads and focuses through the controller", () => {
    const onChange = vi.fn();
    const controller = createNumberInputController();
    const view = renderView(() => (
      <NumberInput defaultValue={10} step={1} largeStep={5} label="Qty" onChange={onChange} controller={controller} />
    ));
    const api = () => controller;

    api().increment();
    
    expect(onChange).toHaveBeenLastCalledWith(11, expect.anything());
    api().increment({ large: true });
    
    expect(onChange).toHaveBeenLastCalledWith(16, expect.anything());
    api().decrement(2);
    
    expect(onChange).toHaveBeenLastCalledWith(14, expect.anything());
    api().setValue(3);
    
    expect(api().getValue()).toBe(3);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input:not([type='hidden'])"));

  });

  it("capability(number-input.form) joins the hidden carrier to a form elsewhere", () => {
    const view = renderView(() => <NumberInput name="qty" form="order" defaultValue={2} label="Qty" />);
    const carrier = view.querySelector("input[type='hidden']") as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("order");
    expect(carrier.name).toBe("qty");
  });

  it("capability(number-input.scrub) steps the value as a scrub area is dragged", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <NumberInput defaultValue={10} label="Qty" onChange={onChange}>
        <NumberInputScrubArea pixelsPerStep={8}>Qty</NumberInputScrubArea>
      </NumberInput>
    ));

    const area = view.querySelector("[data-slot='number-input-scrub-area'], [slot='scrub-area']") as HTMLElement;
    drag(area, 100, 124);
    
    expect(onChange).toHaveBeenLastCalledWith(13, expect.anything());

  });
});
