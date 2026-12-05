// What the Solid colour picker offers beyond the primitive's options: the
// composed parts and the controller.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  ColorPicker,
  ColorPickerAlphaThumb,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerChannelInput,
  ColorPickerSlider,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
  createColorPickerController,
} from "../src/index";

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

describe("Solid ColorPicker capabilities", () => {
  it("capability(color-picker.parts) renders host-placed parts inline and commits through them", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <ColorPicker defaultValue="#ff0000" presets={["#0000ff"]} label="Accent" onChange={onChange}>
        <ColorPickerArea class="pad">
          <ColorPickerAreaThumb />
        </ColorPickerArea>
        <ColorPickerSlider channel="alpha">
          <ColorPickerAlphaThumb />
        </ColorPickerSlider>
        <ColorPickerSwatches>
          <ColorPickerSwatchItem value="#0000ff" />
        </ColorPickerSwatches>
        <ColorPickerChannelInput channel="green" />
      </ColorPicker>
    ));
    const root = view.querySelector('[data-slot="color-picker"]') as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Accent");
    expect(view.querySelector("[data-trigger]")).toBeNull();
    expect(view.querySelector('[data-part="area"]')?.classList.contains("pad")).toBe(true);
    expect(view.querySelector('[data-part="area"] [data-part="area-thumb"]')).not.toBeNull();
    expect(view.querySelector('[data-part="alpha-slider"] [data-part="alpha-slider-thumb"]')).not.toBeNull();

    (view.querySelector('[data-part="swatch-item"]') as HTMLElement).click();
    expect(onChange).toHaveBeenLastCalledWith("#0000ff", expect.objectContaining({ reason: "item-press" }));

    const green = view.querySelector('[data-part="channel-input"]') as HTMLInputElement;
    green.value = "255";
    green.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onChange).toHaveBeenLastCalledWith("#00ffff", expect.objectContaining({ reason: "channel-input" }));
    expect(root.getAttribute("data-color")).toBe("#00ffff");
  });

  it("capability(color-picker.controller) opens, sets a colour by text and focuses through the controller", () => {
    const onChange = vi.fn();
    const controller = createColorPickerController();
    renderView(() => <ColorPicker label="Accent" controller={controller} onChange={onChange} />);
    const trigger = document.querySelector("[data-trigger]") as HTMLElement;

    controller.open();
    expect(controller.isOpen()).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    controller.close();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    controller.setValue("rgb(0, 128, 255)");
    expect(onChange).toHaveBeenLastCalledWith("#0080ff", expect.objectContaining({ reason: "imperative" }));
    expect(controller.value()).toBe("#0080ff");
    controller.setValue("not a colour");
    expect(controller.value()).toBe("#0080ff");
    expect(onChange).toHaveBeenCalledTimes(1);

    controller.focus();
    expect(document.activeElement).toBe(trigger);

    dispose?.();
    dispose = undefined;
    expect(() => controller.value()).toThrow(/not mounted/u);
  });
});
