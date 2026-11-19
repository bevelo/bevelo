import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  colorPicker,
  formatColor,
  hexToHsv,
  hsvToHex,
  hueFromPoint,
  parseColor,
  saturationValueFromPoint,
} from "../src/components/color-picker";
import { flush } from "../src/signal";

type Options = Parameters<typeof colorPicker>[0];
type Instance = ReturnType<typeof colorPicker>;

const settle = () => flush();

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = colorPicker(options);
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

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

function trigger(instance: Instance): HTMLElement {
  const button = instance.element.querySelector<HTMLElement>("[data-trigger]");
  if (!button) {
    throw new Error("no trigger");
  }
  return button;
}

/** The formatted value: its own element beside the trigger, not the trigger's
 * text, because the reference clamps the trigger to the swatch. */
function valueOf(instance: Instance): HTMLElement {
  const value = instance.element.querySelector<HTMLElement>('[data-slot="color-picker-value"]');
  if (!value) {
    throw new Error("no value element");
  }
  return value;
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

function open(instance: Instance): void {
  trigger(instance).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  settle();
}

function click(element: Element): void {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function key(element: Element, name: string, shift = false): void {
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, shiftKey: shift, bubbles: true, cancelable: true }),
  );
}

function pointer(element: Element, type: string, at: { clientX: number; clientY: number }): void {
  element.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, ...at }),
  );
}

function part(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`no ${selector}`);
  }
  return found;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  // The layer root is cached per document and reused, so clearing body alone
  // would leave a previous test's panel child in the next test's document.
  for (const root of document.querySelectorAll("[data-ui-kit-layer-root]")) {
    root.replaceChildren();
  }
  document.body.innerHTML = "";
  window.innerWidth = 1024;
  window.innerHeight = 768;
});

describe("colour maths", () => {
  it("converts hex to hsv", () => {
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1, a: 1 });
    const green = hexToHsv("#00ff00");
    expect(green.h).toBe(120);
    expect(green.s).toBe(1);
    expect(green.v).toBe(1);
  });

  it("converts hsv back to hex, alpha included only when translucent", () => {
    expect(hsvToHex({ h: 120, s: 1, v: 1, a: 1 })).toBe("#00ff00");
    expect(hsvToHex({ h: 0, s: 1, v: 1, a: 0.5 })).toBe("#ff000080");
    expect(hsvToHex({ h: 360, s: 1, v: 1, a: 1 })).toBe("#ff0000");
  });

  it("formats a colour as hex, rgb and hsl", () => {
    expect(formatColor("#ff0000", "hex")).toBe("#ff0000");
    expect(formatColor("#ff0000", "rgb")).toBe("rgb(255, 0, 0)");
    expect(formatColor("#ff0000", "hsl")).toBe("hsl(0, 100%, 50%)");
    expect(formatColor("rgba(255, 0, 0, 0.5)", "rgb")).toBe("rgba(255, 0, 0, 0.5)");
    expect(formatColor("#00ff0080", "hsl")).toBe("hsla(120, 100%, 50%, 0.5)");
  });

  it("parses hex, rgb and hsl, and rejects what is not a colour", () => {
    expect(parseColor("#abc")).toBe("#aabbcc");
    expect(parseColor("FF0000")).toBe("#ff0000");
    expect(parseColor("#ff000080")).toBe("#ff000080");
    expect(parseColor("rgb(255, 0, 0)")).toBe("#ff0000");
    expect(parseColor("hsl(120, 100%, 50%)")).toBe("#00ff00");
    expect(parseColor("rgb(1, 2)")).toBeUndefined();
    expect(parseColor("not-a-colour")).toBeUndefined();
    expect(parseColor("")).toBeUndefined();
  });

  it("reads a saturation/brightness square and a hue strip from a point", () => {
    const square = { left: 0, top: 0, width: 100, height: 100 };
    expect(saturationValueFromPoint({ clientX: 50, clientY: 50 }, square)).toEqual({ s: 0.5, v: 0.5 });
    expect(saturationValueFromPoint({ clientX: 0, clientY: 0 }, square)).toEqual({ s: 0, v: 1 });
    expect(hueFromPoint({ clientX: 50 }, { left: 0, width: 100 })).toBe(180);
    expect(hueFromPoint({ clientX: 0 }, { left: 0, width: 0 })).toBe(0);
  });
});

describe("color-picker rendering", () => {
  it("renders a closed trigger with the swatch and the formatted value", () => {
    const instance = mount({ defaultValue: "#ff0000", label: "Accent" });
    const button = trigger(instance);
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Accent");
    expect(button.querySelector("[data-swatch]")).not.toBeNull();
    expect(valueOf(instance).textContent).toBe("#ff0000");
    expect(instance.element.getAttribute("data-color")).toBe("#ff0000");
    expect(instance.api.value()).toBe("#ff0000");
  });

  it("writes the value in the requested format", () => {
    const instance = mount({ defaultValue: "#ff0000", format: "rgb" });
    expect(valueOf(instance).textContent).toBe("rgb(255, 0, 0)");
    instance.update({ format: "hsl" });
    settle();
    expect(valueOf(instance).textContent).toBe("hsl(0, 100%, 50%)");
  });

  it("renders a hidden dialog panel under the layer root", () => {
    mount({ label: "Accent" });
    const dialog = panel();
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute("aria-label")).toBe("Accent picker");
    expect(dialog?.hasAttribute("hidden")).toBe(true);
    // The panel slot is the only child while closed; the chrome appears on open.
    expect(dialog?.children).toHaveLength(1);
    expect(dialog?.firstElementChild?.getAttribute("data-slot")).toBe("panel-content");
    expect(dialog?.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
  });

  it("names the trigger and the panel from the label", () => {
    const instance = mount();
    expect(trigger(instance).getAttribute("aria-label")).toBe("Color");
    expect(panel()?.getAttribute("aria-label")).toBe("Color picker");
  });

  it("opens on a click and shows the square, the sliders, the hex field, presets and a preview", () => {
    const instance = mount({ defaultValue: "#ff0000", presets: ["#0000ff", "#00ff00"] });
    open(instance);
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
    const dialog = panel();
    expect(dialog?.hasAttribute("hidden")).toBe(false);
    expect(dialog?.getAttribute("data-state")).toBe("open");
    expect(part('[data-square]').getAttribute("aria-valuetext")).toBe(
      "Saturation 100%, brightness 100%",
    );
    expect(part('[data-hue]').getAttribute("aria-valuemax")).toBe("360");
    expect(part("[data-hex]")).toBeInstanceOf(HTMLInputElement);
    expect(document.querySelectorAll("[data-preset]")).toHaveLength(2);
    expect(part("[data-preview]")).not.toBeNull();
  });

  it("closes on a second click", () => {
    const instance = mount();
    open(instance);
    click(trigger(instance));
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("false");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });

  it("positions the panel under the trigger", () => {
    const instance = mount({ defaultValue: "#ff0000" });
    trigger(instance).getBoundingClientRect = () => rect(40, 40, 100, 24);
    open(instance);
    const dialog = panel();
    expect(dialog?.getAttribute("data-placement")).toBe("bottom-start");
    expect(dialog?.style.transform).toBe("translate(40px, 72px)");
    expect(dialog?.style.position).toBe("fixed");
  });

  it("paints the swatch and the preview", () => {
    const instance = mount({ defaultValue: "#ff0000" });
    open(instance);
    const swatch = part("[data-swatch]");
    expect(swatch.style.backgroundColor).toMatch(/255/);
    expect(part("[data-preview]").style.backgroundColor).toMatch(/255/);
  });
});

describe("color-picker interaction", () => {
  it("commits a preset and reports it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: "#ff0000", presets: ["#0000ff"], onValueChange });
    open(instance);
    click(part("[data-preset]"));
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith("#0000ff");
    expect(valueOf(instance).textContent).toBe("#0000ff");
  });

  it("adjusts hue by one, by ten with Shift, and to the ends with Home/End", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: "#ff0000", onValueChange });
    open(instance);
    const hue = part("[data-hue]");
    key(hue, "ArrowRight");
    settle();
    expect(part("[data-hue]").getAttribute("aria-valuenow")).toBe("1");
    key(part("[data-hue]"), "ArrowRight", true);
    settle();
    expect(part("[data-hue]").getAttribute("aria-valuenow")).toBe("11");
    key(part("[data-hue]"), "Home");
    settle();
    expect(part("[data-hue]").getAttribute("aria-valuenow")).toBe("0");
    key(part("[data-hue]"), "End");
    settle();
    expect(part("[data-hue]").getAttribute("aria-valuenow")).toBe("360");
    // End lands on the far end of the slider, which is the same colour as 0:
    // the number changes but the colour does, so no extra report.
    expect(onValueChange).toHaveBeenCalledTimes(3);
  });

  it("adjusts saturation with Left/Right and brightness with Up/Down", () => {
    const instance = mount({ defaultValue: "#ff0000" });
    open(instance);
    key(part("[data-square]"), "ArrowLeft");
    settle();
    expect(part("[data-square]").getAttribute("aria-valuetext")).toBe(
      "Saturation 99%, brightness 100%",
    );
    key(part("[data-square]"), "ArrowDown", true);
    settle();
    expect(part("[data-square]").getAttribute("aria-valuetext")).toBe(
      "Saturation 99%, brightness 90%",
    );
    // Clamped at the ends rather than wrapping.
    for (let index = 0; index < 12; index += 1) {
      key(part("[data-square]"), "ArrowUp", true);
    }
    settle();
    expect(part("[data-square]").getAttribute("aria-valuetext")).toBe(
      "Saturation 99%, brightness 100%",
    );
  });

  it("accepts a hex typed into the field and ignores a broken one", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: "#ff0000", onValueChange });
    open(instance);
    const field = part("[data-hex]") as HTMLInputElement;
    field.value = "#00ff00";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith("#00ff00");
    expect(valueOf(instance).textContent).toBe("#00ff00");
    field.value = "#12";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(instance.api.value()).toBe("#00ff00");
  });

  it("follows a controlled value", () => {
    const instance = mount({ value: "#ff0000" });
    expect(instance.api.value()).toBe("#ff0000");
    instance.update({ value: "#00ff00" });
    settle();
    expect(instance.api.value()).toBe("#00ff00");
    expect(instance.element.getAttribute("data-color")).toBe("#00ff00");
    expect(valueOf(instance).textContent).toBe("#00ff00");
  });

  it("closes on Escape and on a press outside", () => {
    const instance = mount();
    open(instance);
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("false");

    open(instance);
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }),
    );
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps the panel open when the press is on the trigger", () => {
    const instance = mount();
    open(instance);
    pointer(trigger(instance), "pointerdown", { clientX: 10, clientY: 10 });
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
  });

  it("opens from the keyboard with ArrowDown on the trigger", () => {
    const instance = mount();
    key(trigger(instance), "ArrowDown");
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
  });

  it("refuses to open or change while disabled", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      defaultValue: "#ff0000",
      disabled: true,
      presets: ["#0000ff"],
      onValueChange,
    });
    expect(trigger(instance).hasAttribute("disabled")).toBe(true);
    click(trigger(instance));
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("false");
    expect(instance.api.isOpen()).toBe(false);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("closes an open panel when it becomes disabled", () => {
    const instance = mount();
    open(instance);
    instance.update({ disabled: true });
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("false");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("stops responding after dispose", () => {
    const instance = mount();
    open(instance);
    instance.dispose();
    click(trigger(instance));
    settle();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
    expect(instance.api.isOpen()).toBe(true);
    // The portalled panel goes with the instance rather than lingering hidden.
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
// The composed trigger shape: the reference's [data-slot="popover-trigger"]
// holds the swatch and nothing else, because its stylesheet clamps it to the
// swatch's square. The formatted value is the separate color-picker-value
// element, which a composing host can render itself.
describe("color-picker trigger shape", () => {
  it("keeps the trigger to the swatch alone", () => {
    const instance = mount({ defaultValue: "#ff0000" });
    const button = trigger(instance);
    expect(button.getAttribute("data-slot")).toBe("popover-trigger");
    expect(button.childElementCount).toBe(1);
    const swatch = button.firstElementChild;
    expect(swatch?.getAttribute("data-slot")).toBe("color-picker-swatch");
    expect(swatch?.getAttribute("aria-hidden")).toBe("true");
    // No text at all: the accessible name is the label, not the colour.
    expect(button.textContent).toBe("");
    expect(button.querySelector("[data-value]")).toBeNull();
  });

  it("renders the value as a separate color-picker-value element beside the trigger", () => {
    const instance = mount({ defaultValue: "#ff0000", label: "Accent" });
    const value = valueOf(instance);
    expect(value.getAttribute("data-value")).toBe("#ff0000");
    expect(value.textContent).toBe("#ff0000");
    expect(value.tagName).toBe("SPAN");
    expect(trigger(instance).contains(value)).toBe(false);
    // Both sit in the reference's row slot, so the convenience form still reads
    // as one line: swatch, then the value.
    const row = trigger(instance).parentElement;
    expect(row?.getAttribute("data-slot")).toBe("row");
    expect(value.parentElement).toBe(row);
  });

  it("lets a composing host render the value itself without touching the trigger", () => {
    const instance = mount({ defaultValue: "#00ff00" });
    document.body.append(instance.element);
    const own = document.createElement("span");
    own.setAttribute("data-slot", "color-picker-value");
    own.textContent = instance.api.value();
    trigger(instance).parentElement?.append(own);
    expect(own.textContent).toBe("#00ff00");
    // The trigger still opens the panel and the panel keeps its wiring.
    open(instance);
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
    expect(panel()?.getAttribute("role")).toBe("dialog");
  });

  it("keeps the value current as the colour changes", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: "#ff0000", presets: ["#0000ff"], onValueChange });
    open(instance);
    click(part("[data-preset]"));
    settle();
    expect(valueOf(instance).textContent).toBe("#0000ff");
    expect(valueOf(instance).getAttribute("data-value")).toBe("#0000ff");
  });
});

// The composed form: the parts are the interface, so the instance renders the
// reference's inline chrome - with no trigger and no panel - and each part takes
// one of those elements over. The markers and the behaviour are what the React
// part components read, so they are asserted here rather than only through them.
describe("color-picker composed parts", () => {
  const composed = (options: Options = {}) => mount({ parts: true, ...options });

  it("renders the inline parts with no trigger and no panel", () => {
    const instance = composed({ defaultValue: "#ff0000", presets: ["#0000ff"] });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.querySelector("[data-trigger]")).toBeNull();
    expect(panel()).toBeNull();
    for (const name of [
      "area",
      "area-thumb",
      "area-canvas",
      "slider",
      "slider-thumb",
      "input",
      "swatch",
      "swatches",
      "swatch-item",
      "channel-input",
    ]) {
      expect(root.querySelector('[data-part="' + name + '"]'), name).not.toBeNull();
    }
    expect(root.querySelectorAll('[data-part="channel-input"]')).toHaveLength(3);
  });

  it("commits a press on the area and keeps the geometry on the element", () => {
    const onValueChange = vi.fn();
    const instance = composed({ defaultValue: "#ff0000", onValueChange });
    const area = part('[data-part="area"]');
    area.getBoundingClientRect = () => rect(0, 0, 100, 100);
    pointer(area, "pointerdown", { clientX: 50, clientY: 25 });
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(part('[data-part="area"]').getAttribute("aria-valuetext")).toBe(
      "Saturation 50%, brightness 75%",
    );
    expect(part('[data-part="area-thumb"]').getAttribute("data-saturation")).toBe("50");
  });

  it("writes a channel input into the colour", () => {
    const onValueChange = vi.fn();
    const instance = composed({ defaultValue: "#000000", onValueChange });
    const red = part('[data-channel="red"]') as HTMLInputElement;
    expect(red.value).toBe("0");
    red.value = "255";
    red.dispatchEvent(new Event("input", { bubbles: true }));
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith("#ff0000");
  });

  it("keeps the whole component's trigger and panel when not composed", () => {
    const instance = mount({ label: "Accent" });
    expect(instance.element.querySelector("[data-trigger]")).not.toBeNull();
    expect(instance.element.querySelector('[data-part="area"]')).toBeNull();
    expect(panel()).not.toBeNull();
  });
});

describe("color-picker presets list", () => {
  it("lays the presets out where they were, with the list box-less", () => {
    const instance = mount({ defaultValue: "#ff0000", presets: ["#0000ff", "#00ff00"] });
    open(instance);
    const list = part('[data-part="swatches"]');
    // The part is a real element (a host can place it) that owns no box, so the
    // panel's grid still lays the buttons out as its own children.
    expect(list.getAttribute("style")).toBe("display: contents");
    expect(list.getAttribute("role")).toBe("group");
    expect(list.children).toHaveLength(2);
    expect((list.children[0] as HTMLElement).hasAttribute("data-preset")).toBe(true);
  });
});

describe("color-picker pointer drags", () => {
  it("drags the saturation square live, then the hue strip", () => {
    const instance = mount({ defaultValue: "#000000" });
    open(instance);
    const square = part("[data-square]");
    const strip = part("[data-hue]");
    // jsdom reports zero rects; the pad measures, so the test answers.
    square.getBoundingClientRect = () => rect(0, 0, 100, 100);
    strip.getBoundingClientRect = () => rect(0, 0, 360, 10);

    pointer(square, "pointerdown", { clientX: 50, clientY: 50 });
    expect(square.getAttribute("data-area-dragging")).toBe("");
    // s=0.5 v=0.5 at h=0 commits on the press itself.
    expect(instance.api.value()).not.toBe("#000000");
    settle();
    expect(square.getAttribute("aria-valuenow")).toBe("50");

    // The drag follows the finger frame by frame and releases cleanly:
    // the top-left corner is zero saturation at full value — white.
    pointer(document.body, "pointermove", { clientX: 0, clientY: 0 });
    expect(instance.api.value()).toBe("#ffffff");
    pointer(document.body, "pointerup", { clientX: 0, clientY: 0 });
    expect(square.hasAttribute("data-area-dragging")).toBe(false);

    // Saturate again so the hue has something to act on, then run the same
    // gesture on the 1-D strip: only x means anything.
    pointer(square, "pointerdown", { clientX: 100, clientY: 50 });
    pointer(document.body, "pointerup", { clientX: 100, clientY: 50 });
    pointer(strip, "pointerdown", { clientX: 180, clientY: 5 });
    pointer(document.body, "pointermove", { clientX: 90, clientY: 5 });
    pointer(document.body, "pointerup", { clientX: 90, clientY: 5 });
    settle();
    expect(strip.getAttribute("aria-valuenow")).toBe("90");
    expect(instance.api.value()).toBe(hsvToHex({ h: 90, s: 1, v: 0.5, a: 1 }));
  });

  it("a cancelled drag keeps the last committed colour", () => {
    const instance = mount({ defaultValue: "#000000" });
    open(instance);
    const square = part("[data-square]");
    square.getBoundingClientRect = () => rect(0, 0, 100, 100);

    pointer(square, "pointerdown", { clientX: 50, clientY: 50 });
    const mid = instance.api.value();
    pointer(document.body, "pointermove", { clientX: 80, clientY: 50 });
    pointer(document.body, "pointercancel", { clientX: 80, clientY: 50 });
    // Cancel ends the session; the last position already committed stands.
    expect(square.hasAttribute("data-area-dragging")).toBe(false);
    expect(instance.api.value()).not.toBe(mid);
  });
});
