// The colour picker on Solid's headless path, whole and composed.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  ColorPicker,
  ColorPickerAlphaThumb,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerChannelInput,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "../src/color-picker";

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
  for (const root of document.querySelectorAll("[data-ui-layer-root]")) {
    root.replaceChildren();
  }
  document.body.innerHTML = "";
  container = undefined;
});

const panel = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');

const trigger = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>("[data-trigger]");
  if (found === null) {
    throw new Error("no trigger");
  }
  return found;
};

const part = (selector: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`no ${selector}`);
  }
  return found;
};

const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

const key = (element: Element, name: string, shift = false): void => {
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, shiftKey: shift, bubbles: true, cancelable: true }),
  );
};

const input = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("Solid ColorPicker (whole)", () => {
  it("renders a closed trigger with the swatch and the formatted value", () => {
    renderView(() => <ColorPicker defaultValue="#ff0000" label="Accent" />);
    const button = trigger();
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Accent");
    expect(button.querySelector("[data-swatch]")).not.toBeNull();
    expect(button.childElementCount).toBe(1);
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("#ff0000");
    expect(part('[data-slot="color-picker"]').getAttribute("data-color")).toBe("#ff0000");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    expect(panel()?.children).toHaveLength(1);
    expect(panel()?.firstElementChild?.getAttribute("data-slot")).toBe("panel-content");
  });

  it("opens on a click and shows the square, the tracks, the field, presets and a preview", () => {
    renderView(() => <ColorPicker defaultValue="#ff0000" presets={["#0000ff", "#00ff00"]} />);
    click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    expect(part("[data-square]").getAttribute("aria-valuetext")).toBe(
      "Saturation 100%, Brightness 100%",
    );
    expect(part("[data-hue]").getAttribute("aria-valuemax")).toBe("360");
    // The marks live inside their tracks.
    expect(part("[data-square]").querySelector('[data-part="area-thumb"]')).not.toBeNull();
    expect(part("[data-hue]").querySelector('[data-part="slider-thumb"]')).not.toBeNull();
    expect(part("[data-hex]")).toBeInstanceOf(HTMLInputElement);
    expect(document.querySelectorAll("[data-preset]")).toHaveLength(2);
    expect(part("[data-preview]")).not.toBeNull();
  });

  it("positions the panel under the trigger", () => {
    renderView(() => <ColorPicker defaultValue="#ff0000" />);
    trigger().getBoundingClientRect = () => ({
      x: 40,
      y: 40,
      width: 100,
      height: 24,
      top: 40,
      left: 40,
      right: 140,
      bottom: 64,
      toJSON: () => ({}),
    } as DOMRect);
    click(trigger());
    expect(panel()?.getAttribute("data-placement")).toBe("bottom-start");
    expect(panel()?.style.position).toBe("fixed");
  });

  it("commits a preset and reports it", () => {
    const onChange = vi.fn();
    renderView(() => (
      <ColorPicker defaultValue="#ff0000" presets={["#0000ff"]} onChange={onChange} />
    ));
    click(trigger());
    click(part("[data-preset]"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("#0000ff", expect.objectContaining({ reason: "item-press" }));
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("#0000ff");
  });

  it("adjusts the hue with the arrow keys and reports the new colour", () => {
    const onChange = vi.fn();
    renderView(() => <ColorPicker defaultValue="#ff0000" onChange={onChange} />);
    click(trigger());
    key(part("[data-hue]"), "ArrowRight");
    expect(part("[data-hue]").getAttribute("aria-valuenow")).toBe("1");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("accepts a hex typed into the field and ignores a broken one", () => {
    const onChange = vi.fn();
    renderView(() => <ColorPicker defaultValue="#ff0000" onChange={onChange} />);
    click(trigger());
    const field = part("[data-hex]") as HTMLInputElement;
    input(field, "#00ff00");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onChange).toHaveBeenLastCalledWith("#00ff00", expect.objectContaining({ reason: "input-commit" }));
    input(field, "#12");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape and on a press outside, but not on a press on the trigger", () => {
    renderView(() => <ColorPicker />);
    click(trigger());
    trigger().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
    expect(trigger().getAttribute("aria-expanded")).toBe("true");

    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    expect(trigger().getAttribute("aria-expanded")).toBe("false");

    click(trigger());
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, cancelable: true }),
    );
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("follows a controlled value and writes the requested format", () => {
    const [value, setValue] = createSignal("#ff0000");
    renderView(() => <ColorPicker value={value()} format="rgb" />);
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("rgb(255, 0, 0)");
    setValue("#00ff00");
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("rgb(0, 255, 0)");
    expect(part('[data-slot="color-picker"]').getAttribute("data-color")).toBe("#00ff00");
  });

  it("refuses to open while disabled", () => {
    renderView(() => <ColorPicker disabled presets={["#0000ff"]} />);
    expect(trigger().hasAttribute("disabled")).toBe(true);
    click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });
});

describe("Solid ColorPicker (composed)", () => {
  const composed = (props: { onChange?: (value: string) => void } = {}): HTMLDivElement =>
    renderView(() => (
      <ColorPicker defaultValue="#ff0000" presets={["#0000ff"]} {...props}>
        <ColorPickerArea />
        <ColorPickerAreaThumb />
        <ColorPickerAreaCanvas />
        <ColorPickerSlider />
        <ColorPickerSliderThumb />
        <ColorPickerSlider channel="alpha" />
        <ColorPickerAlphaThumb />
        <ColorPickerEyeDropper />
        <ColorPickerInput />
        <ColorPickerSwatch />
        <ColorPickerSwatches>
          <ColorPickerSwatchItem value="#0000ff" />
        </ColorPickerSwatches>
        <ColorPickerChannelInput channel="red" />
        <ColorPickerChannelInput channel="green" />
        <ColorPickerChannelInput channel="blue" />
      </ColorPicker>
    ));

  it("renders the twelve parts with no trigger and no panel", () => {
    const view = composed();
    const root = part('[data-slot="color-picker"]');
    expect(root.getAttribute("role")).toBe("group");
    expect(view.querySelector("[data-trigger]")).toBeNull();
    expect(panel()).toBeNull();
    for (const name of [
      "area",
      "area-thumb",
      "area-canvas",
      "slider",
      "slider-thumb",
      "alpha-slider",
      "alpha-slider-thumb",
      "input",
      "swatch",
      "swatches",
      "swatch-item",
      "channel-input",
      "eye-dropper",
    ]) {
      expect(view.querySelector('[data-part="' + name + '"]'), name).not.toBeNull();
    }
    expect(view.querySelectorAll('[data-part="channel-input"]')).toHaveLength(3);
  });

  it("commits a preset item and a channel input", () => {
    const onChange = vi.fn();
    const view = composed({ onChange });
    click(view.querySelector('[data-part="swatch-item"]') as Element);
    expect(onChange).toHaveBeenLastCalledWith("#0000ff", expect.objectContaining({ reason: "item-press" }));

    const red = view.querySelector('[data-part="channel-input"]') as HTMLInputElement;
    input(red, "255");
    expect(view.querySelector('[data-slot="color-picker"]')?.getAttribute("data-color")).toBe(
      "#ff00ff",
    );
  });

  it("steps the square and the hue track from the keyboard", () => {
    const view = composed();
    key(view.querySelector("[data-square]") as Element, "ArrowLeft");
    expect(view.querySelector("[data-square]")?.getAttribute("aria-valuetext")).toBe(
      "Saturation 99%, Brightness 100%",
    );
    key(view.querySelector("[data-hue]") as Element, "ArrowRight");
    expect(view.querySelector("[data-hue]")?.getAttribute("aria-valuenow")).toBe("1");
  });

  it("keeps the whole component when the host places no children", () => {
    renderView(() => <ColorPicker label="Accent" />);
    expect(document.querySelector("[data-trigger]")).not.toBeNull();
    expect(panel()).not.toBeNull();
    expect(document.querySelector('[data-part="area"]')).toBeNull();
  });

  it("throws a named error when a part is outside the composition root", () => {
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderView(() => <ColorPickerArea />)).toThrow(
      /must be rendered inside <ColorPicker>/u,
    );
    silence.mockRestore();
  });

  it("names the preset list when an item's value is not in it", () => {
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      renderView(() => (
        <ColorPicker presets={["#00ff00"]}>
          <ColorPickerSwatches>
            <ColorPickerSwatchItem value="#0000ff" />
          </ColorPickerSwatches>
        </ColorPicker>
      )),
    ).toThrow(/The presets are: #00ff00/u);
    silence.mockRestore();
  });
});
