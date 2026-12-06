// The color picker's anchored panel in svelte: opening can render through part
// props, but placement, outside dismissal, and trigger ownership all live in
// the trigger/panel bindings. This suite fails if those actions fall off.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import ColorPicker from "../src/color-picker.svelte";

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

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function mountPicker(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(ColorPicker, { target, props }) as never);
  flushSync();
  return target;
}

const panel = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');
const trigger = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>("[data-trigger]");
  if (found === null) throw new Error("no trigger");
  return found;
};
const part = (selector: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`no ${selector}`);
  return found;
};
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flushSync();
};
const type = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
};

describe("svelte color picker", () => {
  it("renders a closed trigger with the swatch and formatted value", () => {
    mountPicker({ defaultValue: "#ff0000", label: "Accent" });
    const button = trigger();
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Accent");
    expect(button.querySelector("[data-swatch]")).not.toBeNull();
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("#ff0000");
    expect(part('[data-slot="color-picker"]').getAttribute("data-color")).toBe("#ff0000");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });

  it("opens on click and shows the area, tracks, field, presets, and preview", () => {
    mountPicker({ defaultValue: "#ff0000", presets: ["#0000ff", "#00ff00"] });
    click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    expect(part("[data-square]").getAttribute("aria-valuetext")).toBe(
      "Saturation 100%, Brightness 100%",
    );
    expect(part("[data-hue]").getAttribute("aria-valuemax")).toBe("360");
    expect(part("[data-square]").querySelector('[data-part="area-thumb"]')).not.toBeNull();
    expect(part("[data-hue]").querySelector('[data-part="slider-thumb"]')).not.toBeNull();
    expect(part("[data-hex]")).toBeInstanceOf(HTMLInputElement);
    expect(document.querySelectorAll("[data-preset]")).toHaveLength(2);
    expect(part("[data-preview]")).not.toBeNull();
  });

  it("positions the panel under the trigger", () => {
    mountPicker({ defaultValue: "#ff0000" });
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
    }) as DOMRect;
    click(trigger());
    expect(panel()?.getAttribute("data-placement")).toBe("bottom-start");
    expect(panel()?.style.position).toBe("fixed");
  });

  it("commits a preset and reports it through the value channel", () => {
    const onChange = vi.fn();
    mountPicker({ defaultValue: "#ff0000", presets: ["#0000ff"], onChange });
    click(trigger());
    click(part("[data-preset]"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("#0000ff", expect.objectContaining({ reason: "item-press" }));
    expect(part('[data-slot="color-picker-value"]').textContent).toBe("#0000ff");
  });

  it("adjusts the hue with arrow keys and reports the new colour", () => {
    const onChange = vi.fn();
    mountPicker({ defaultValue: "#ff0000", onChange });
    click(trigger());
    key(part("[data-hue]"), "ArrowRight");
    expect(part("[data-hue]").getAttribute("aria-valuenow")).toBe("1");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("accepts a typed hex value and ignores a broken one", () => {
    const onChange = vi.fn();
    mountPicker({ defaultValue: "#ff0000", onChange });
    click(trigger());
    const field = part("[data-hex]") as HTMLInputElement;
    type(field, "#00ff00");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onChange).toHaveBeenLastCalledWith("#00ff00", expect.objectContaining({ reason: "input-commit" }));
    type(field, "#12");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape and outside press, but not on a press on the trigger", () => {
    mountPicker({});
    click(trigger());
    trigger().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
    flushSync();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");

    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    flushSync();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");

    click(trigger());
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, cancelable: true }),
    );
    flushSync();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("refuses to open while disabled", () => {
    mountPicker({ disabled: true, presets: ["#0000ff"] });
    expect(trigger().hasAttribute("disabled")).toBe(true);
    click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });
});
