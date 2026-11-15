import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { toggle } from "../src/components/toggle";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof toggle>[0] = {}) {
  const instance = toggle(options);
  document.body.append(instance.element);
  return instance;
}

describe("toggle rendering", () => {
  it("renders an unpressed button by default", () => {
    const instance = mount({ label: "Bold" });
    const element = instance.element as HTMLButtonElement;
    expect(element.tagName).toBe("BUTTON");
    expect(element.getAttribute("type")).toBe("button");
    expect(element.getAttribute("aria-pressed")).toBe("false");
    expect(element.getAttribute("data-state")).toBe("off");
    expect(element.textContent).toBe("Bold");
    expect(element.hasAttribute("disabled")).toBe(false);
  });

  it("renders pressed when defaultPressed is set", () => {
    const instance = mount({ defaultPressed: true, label: "Bold" });
    expect(instance.element.getAttribute("aria-pressed")).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("on");
  });

  it("renders the icon decoratively when a label names the button", () => {
    const instance = mount({
      label: "Bold",
      icon: [{ tag: "span", attrs: { "data-glyph": "b" }, children: ["B"] }],
    });
    const icon = instance.element.querySelector("[data-icon]");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.textContent).toBe("B");
    expect(instance.element.textContent).toBe("BBold");
  });

  it("lets an icon-only toggle carry the name", () => {
    const instance = mount({
      icon: [{ tag: "span", attrs: { "data-glyph": "b" }, children: ["B"] }],
    });
    const icon = instance.element.querySelector("[data-icon]");
    expect(icon?.hasAttribute("aria-hidden")).toBe(false);
    expect(instance.element.textContent).toBe("B");
  });
});

describe("toggle interaction", () => {
  it("toggles on click and reports each value once", () => {
    const onPressedChange = vi.fn();
    const instance = mount({ onPressedChange, label: "Bold" });
    instance.element.click();
    settle();
    expect(instance.element.getAttribute("aria-pressed")).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("on");
    expect(onPressedChange).toHaveBeenCalledTimes(1);
    expect(onPressedChange).toHaveBeenLastCalledWith(true);

    instance.element.click();
    settle();
    expect(instance.element.getAttribute("aria-pressed")).toBe("false");
    expect(instance.element.getAttribute("data-state")).toBe("off");
    expect(onPressedChange).toHaveBeenCalledTimes(2);
    expect(onPressedChange).toHaveBeenLastCalledWith(false);
  });

  it("leaves Enter and Space to the native button", () => {
    // The contract is "do not handle these keys": the browser turns them into
    // the click above, and a keydown handler would toggle a second time.
    const onPressedChange = vi.fn();
    const instance = mount({ onPressedChange, label: "Bold" });
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    instance.element.dispatchEvent(event);
    settle();
    expect(event.defaultPrevented).toBe(false);
    expect(onPressedChange).not.toHaveBeenCalled();
    expect(instance.element.getAttribute("aria-pressed")).toBe("false");
  });

  it("is reachable and pressable through the api", () => {
    const onPressedChange = vi.fn();
    const instance = mount({ onPressedChange, label: "Bold" });
    instance.api.press();
    settle();
    expect(instance.api.pressed).toBe(true);
    expect(onPressedChange).toHaveBeenCalledWith(true);
    instance.api.setPressed(false);
    settle();
    expect(instance.api.pressed).toBe(false);
    expect(instance.element.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("toggle controlled", () => {
  it("renders the host value and reports a press without applying it", () => {
    const onPressedChange = vi.fn();
    const instance = mount({ pressed: false, onPressedChange, label: "Bold" });
    instance.element.click();
    settle();
    expect(onPressedChange).toHaveBeenCalledWith(true);
    expect(instance.element.getAttribute("aria-pressed")).toBe("false");
  });

  it("follows the host value through update", () => {
    const onPressedChange = vi.fn();
    const instance = mount({ pressed: false, onPressedChange, label: "Bold" });
    instance.update({ pressed: true, onPressedChange, label: "Bold" });
    settle();
    expect(instance.element.getAttribute("aria-pressed")).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("on");
    instance.update({ pressed: false, onPressedChange, label: "Bold" });
    settle();
    expect(instance.element.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("toggle disabled", () => {
  it("refuses every activation path and says so in attributes", () => {
    const onPressedChange = vi.fn();
    const instance = mount({ disabled: true, onPressedChange, label: "Bold" });
    const element = instance.element;
    expect(element.hasAttribute("disabled")).toBe(true);
    expect(element.getAttribute("aria-disabled")).toBe("true");
    expect(element.getAttribute("data-disabled")).toBe("");
    expect(element.getAttribute("data-state")).toBe("off");

    element.click();
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    instance.api.press();
    settle();
    expect(onPressedChange).not.toHaveBeenCalled();
    expect(instance.api.pressed).toBe(false);
  });
});

describe("toggle props", () => {
  it("re-renders the label and icon when props change", () => {
    const instance = mount({ label: "Bold" });
    instance.update({ label: "Italic" });
    settle();
    expect(instance.element.textContent).toBe("Italic");
  });

  it("stops rendering after dispose", () => {
    const instance = mount({ label: "Bold" });
    const element = instance.element;
    instance.dispose();
    instance.update({ label: "Changed", defaultPressed: true });
    settle();
    expect(element.textContent).toBe("Bold");
    expect(element.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("toggle naming", () => {
  it("names an icon-only toggle from ariaLabel and hides the icon", () => {
    const instance = mount({
      ariaLabel: "Bold",
      icon: [{ tag: "span", attrs: { "data-glyph": "b" }, children: ["B"] }],
    });
    expect(instance.element.getAttribute("aria-label")).toBe("Bold");
    expect(instance.element.querySelector("[data-icon]")?.getAttribute("aria-hidden")).toBe("true");
    expect(instance.element.textContent).toBe("B");
  });

  it("takes its name from labelledBy when the host owns the label", () => {
    const instance = mount({ labelledBy: "bold-label" });
    expect(instance.element.getAttribute("aria-labelledby")).toBe("bold-label");
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("keeps the visible label as text and leaves both naming attributes off", () => {
    const instance = mount({ label: "Bold" });
    expect(instance.element.textContent).toBe("Bold");
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
    expect(instance.element.hasAttribute("aria-labelledby")).toBe(false);
  });
});
