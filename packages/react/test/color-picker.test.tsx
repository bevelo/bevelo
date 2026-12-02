// The colour picker on the headless path: the primitive owns the colour, the
// open panel and every part's contract; React owns the elements. These tests pin
// the whole component's markup and the composed twelve-part surface.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom in this environment ships no PointerEvent, and the pads press on one.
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

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

afterEach(() => {
  for (const root of document.querySelectorAll("[data-ui-layer-root]")) {
    root.replaceChildren();
  }
  document.body.innerHTML = "";
});

const panel = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[role="dialog"]');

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
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
};

const key = (element: Element, name: string, shift = false): void => {
  act(() => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, shiftKey: shift, bubbles: true, cancelable: true }),
    );
  });
};

const open = (): void => {
  click(trigger());
};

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

describe("React ColorPicker (whole)", () => {
  it("renders a closed trigger with the swatch and the formatted value", () => {
    render(<ColorPicker defaultValue="#ff0000" label="Accent" />);
    const button = trigger();
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Accent");
    expect(button.querySelector("[data-swatch]")).not.toBeNull();
    // The trigger holds the swatch alone; the value is its own element.
    expect(button.childElementCount).toBe(1);
    const value = part('[data-slot="color-picker-value"]');
    expect(value.textContent).toBe("#ff0000");
    expect(value.getAttribute("data-value")).toBe("#ff0000");
    expect(part('[data-slot="color-picker"]').getAttribute("data-color")).toBe("#ff0000");
    // The panel exists but is hidden and holds only its closing slot.
    const dialog = panel();
    expect(dialog?.hasAttribute("hidden")).toBe(true);
    expect(dialog?.getAttribute("aria-label")).toBe("Accent picker");
    expect(dialog?.children).toHaveLength(1);
    expect(dialog?.firstElementChild?.getAttribute("data-slot")).toBe("panel-content");
  });

  it("opens on a click and shows the square, the tracks, the field, presets and a preview", () => {
    render(<ColorPicker defaultValue="#ff0000" presets={["#0000ff", "#00ff00"]} />);
    open();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    const dialog = panel();
    expect(dialog?.hasAttribute("hidden")).toBe(false);
    expect(dialog?.getAttribute("data-state")).toBe("open");
    expect(part("[data-square]").getAttribute("aria-valuetext")).toBe(
      "Saturation 100%, brightness 100%",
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
    render(<ColorPicker defaultValue="#ff0000" />);
    trigger().getBoundingClientRect = () => rect(40, 40, 100, 24);
    open();
    expect(panel()?.getAttribute("data-placement")).toBe("bottom-start");
    expect(panel()?.style.position).toBe("fixed");
  });

  it("commits a preset and reports it through the older alias", () => {
    const onValueChange = vi.fn();
    render(
      <ColorPicker defaultValue="#ff0000" presets={["#0000ff"]} onValueChange={onValueChange} />,
    );
    open();
    click(part("[data-preset]"));
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith("#0000ff");
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("#0000ff");
  });

  it("calls the canonical name once when a host passes both spellings", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    render(
      <ColorPicker
        defaultValue="#ff0000"
        presets={["#0000ff"]}
        onChange={onChange}
        onValueChange={onValueChange}
      />,
    );
    open();
    click(part("[data-preset]"));
    // The kernel folds the alias onto its canonical name: one gesture, one call.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("#0000ff");
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("adjusts the hue with the arrow keys and reports the new colour", () => {
    const onChange = vi.fn();
    render(<ColorPicker defaultValue="#ff0000" onChange={onChange} />);
    open();
    key(part("[data-hue]"), "ArrowRight");
    expect(part("[data-hue]").getAttribute("aria-valuenow")).toBe("1");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("accepts a hex typed into the field and ignores a broken one", () => {
    const onChange = vi.fn();
    render(<ColorPicker defaultValue="#ff0000" onChange={onChange} />);
    open();
    const field = part("[data-hex]") as HTMLInputElement;
    act(() => {
      field.value = "#00ff00";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith("#00ff00");
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("#00ff00");

    act(() => {
      field.value = "#12";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape and on a press outside, but not on a press on the trigger", () => {
    render(<ColorPicker />);
    open();
    act(() => {
      trigger().dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, cancelable: true }),
      );
    });
    expect(trigger().getAttribute("aria-expanded")).toBe("true");

    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(trigger().getAttribute("aria-expanded")).toBe("false");

    open();
    act(() => {
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, cancelable: true }),
      );
    });
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("follows a controlled value and writes the requested format", () => {
    const view = render(<ColorPicker value="#ff0000" format="rgb" />);
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("rgb(255, 0, 0)");
    view.rerender(<ColorPicker value="#00ff00" format="rgb" />);
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("rgb(0, 255, 0)");
    expect(part('[data-slot="color-picker"]').getAttribute("data-color")).toBe("#00ff00");
  });

  it("refuses to open while disabled", () => {
    render(<ColorPicker disabled presets={["#0000ff"]} />);
    expect(trigger().hasAttribute("disabled")).toBe(true);
    click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });
});

describe("React ColorPicker (composed)", () => {
  const composed = (props: { onChange?: (value: string) => void } = {}): HTMLDivElement => {
    const view = render(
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
      </ColorPicker>,
    );
    return view.container;
  };

  it("renders the twelve parts with no trigger and no panel", () => {
    const container = composed();
    const root = part('[data-slot="color-picker"]');
    expect(root.getAttribute("role")).toBe("group");
    expect(container.querySelector("[data-trigger]")).toBeNull();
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
      expect(container.querySelector('[data-part="' + name + '"]'), name).not.toBeNull();
    }
    expect(container.querySelectorAll('[data-part="channel-input"]')).toHaveLength(3);
  });

  it("commits a preset item and a channel input", () => {
    const onChange = vi.fn();
    const container = composed({ onChange });
    click(container.querySelector('[data-part="swatch-item"]') as Element);
    expect(onChange).toHaveBeenLastCalledWith("#0000ff");

    const red = container.querySelector('[data-part="channel-input"]') as HTMLInputElement;
    act(() => {
      red.value = "0";
      red.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith("#0000ff");
    expect(container.querySelector('[data-slot="color-picker"]')?.getAttribute("data-color")).toBe(
      "#0000ff",
    );
  });

  it("steps the square and the hue track from the keyboard", () => {
    const container = composed();
    key(container.querySelector("[data-square]") as Element, "ArrowLeft");
    expect(container.querySelector("[data-square]")?.getAttribute("aria-valuetext")).toBe(
      "Saturation 99%, brightness 100%",
    );
    key(container.querySelector("[data-hue]") as Element, "ArrowRight");
    expect(container.querySelector("[data-hue]")?.getAttribute("aria-valuenow")).toBe("1");
  });

  it("composes from any children, so parts work inside host components", () => {
    function MyArea() {
      return (
        <ColorPickerArea data-mine="">
          <ColorPickerAreaThumb />
        </ColorPickerArea>
      );
    }
    function MySwatches() {
      return (
        <ColorPickerSwatches>
          <ColorPickerSwatchItem value="#00ff00" />
          <ColorPickerSwatchItem value="#0000ff" />
        </ColorPickerSwatches>
      );
    }
    render(
      <ColorPicker label="Accent" defaultValue="#ff0000" presets={["#00ff00", "#0000ff"]}>
        <MyArea />
        <MySwatches />
      </ColorPicker>,
    );
    expect(document.querySelector("[data-trigger]")).toBeNull();
    expect(document.querySelector('[data-part="area"][data-mine]')).not.toBeNull();
    const items = document.querySelectorAll('[data-part="swatch-item"]');
    expect(items).toHaveLength(2);
    click(items[1] as Element);
    expect(document.querySelector('[data-slot="color-picker"]')?.getAttribute("data-color")).toBe(
      "#0000ff",
    );
  });

  it("throws a named error when a part is outside the composition root", () => {
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<ColorPickerArea />)).toThrow(/must be rendered inside <ColorPicker>/u);
    silence.mockRestore();
  });
});
