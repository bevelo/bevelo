import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { switch as switchControl } from "../src/components/switch";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof switchControl>[0] = {}) {
  const instance = switchControl(options);
  document.body.append(instance.element);
  return instance;
}

function key(element: Element, name: string): boolean {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
}

const checkedOf = (element: Element): string | null => element.getAttribute("aria-checked");

describe("switch", () => {
  it("renders a switch button, off, in the tab order", () => {
    const instance = mount({ label: "Wifi" });
    const element = instance.element;
    expect(element.tagName).toBe("BUTTON");
    expect(element.getAttribute("type")).toBe("button");
    expect(element.getAttribute("role")).toBe("switch");
    expect(checkedOf(element)).toBe("false");
    expect(element.getAttribute("data-state")).toBe("off");
    expect(element.getAttribute("tabindex")).toBe("0");
  });

  it("takes its accessible name from its label", () => {
    const instance = mount({ label: "Wifi" });
    expect(instance.element.textContent).toBe("Wifi");
    expect(instance.element.querySelector("[data-thumb]")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("starts on from the checked prop", () => {
    const instance = mount({ checked: true });
    expect(checkedOf(instance.element)).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("on");
    expect(instance.element.getAttribute("data-checked")).toBeNull();
  });

  it("starts on from defaultChecked when uncontrolled", () => {
    const instance = mount({ defaultChecked: true });
    expect(checkedOf(instance.element)).toBe("true");
    expect(instance.api.checked()).toBe(true);
  });

  it("toggles on click and reports the new state", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ onCheckedChange });
    instance.element.click();
    settle();
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(checkedOf(instance.element)).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("on");
  });

  it("toggles on Space and stops the page scrolling", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ onCheckedChange });
    expect(key(instance.element, " ")).toBe(true);
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(checkedOf(instance.element)).toBe("true");
  });

  it("does not toggle on Enter, as the switch pattern requires", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ onCheckedChange });
    expect(key(instance.element, "Enter")).toBe(true);
    settle();
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(checkedOf(instance.element)).toBe("false");
  });

  it("only toggles once per Space press", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ onCheckedChange });
    key(instance.element, " ");
    settle();
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(checkedOf(instance.element)).toBe("true");
  });

  it("refuses while disabled, leaving the tab order but keeping aria-disabled", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ disabled: true, onCheckedChange });
    expect(instance.element.getAttribute("aria-disabled")).toBe("true");
    expect(instance.element.getAttribute("tabindex")).toBe("-1");
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    instance.element.click();
    key(instance.element, " ");
    settle();
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(checkedOf(instance.element)).toBe("false");
  });

  it("lets a controlled host veto the toggle", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ checked: false, onCheckedChange });
    instance.element.click();
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(checkedOf(instance.element)).toBe("false");
  });

  it("follows a controlled update", () => {
    const instance = mount({ checked: false });
    instance.update({ checked: true });
    settle();
    expect(checkedOf(instance.element)).toBe("true");
  });

  it("carries its form name and value", () => {
    const instance = mount({ name: "wifi", value: "on" });
    expect(instance.element.getAttribute("name")).toBe("wifi");
    expect(instance.element.getAttribute("value")).toBe("on");
  });

  it("toggles from its api", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ onCheckedChange });
    instance.api.toggle();
    settle();
    expect(instance.api.checked()).toBe(true);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("re-renders its label and disabled state", () => {
    const instance = mount({ label: "Before" });
    instance.update({ label: "After", disabled: true });
    settle();
    expect(instance.element.textContent).toBe("After");
    expect(instance.element.getAttribute("aria-disabled")).toBe("true");
    expect(instance.element.getAttribute("tabindex")).toBe("-1");
  });

  it("stays inert after dispose", () => {
    const instance = mount({ label: "Before" });
    instance.dispose();
    instance.update({ label: "After", checked: true });
    settle();
    expect(instance.element.textContent).toBe("Before");
    expect(checkedOf(instance.element)).toBe("false");
  });
});

describe("switch naming", () => {
  it("names an icon-only switch from ariaLabel", () => {
    const instance = mount({ ariaLabel: "Wi-Fi" });
    expect(instance.element.getAttribute("aria-label")).toBe("Wi-Fi");
    expect(instance.element.hasAttribute("aria-labelledby")).toBe(false);
    // The name is for assistive technology only; nothing visible was invented.
    expect(instance.element.textContent).toBe("");
    expect(instance.element.getAttribute("role")).toBe("switch");
  });

  it("takes its name from labelledBy when the host owns the label", () => {
    const owned = document.createElement("span");
    owned.id = "wifi-label";
    owned.textContent = "Wi-Fi";
    document.body.append(owned);
    const instance = mount({ labelledBy: "wifi-label" });
    expect(instance.element.getAttribute("aria-labelledby")).toBe("wifi-label");
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("leaves both naming attributes off when the visible label names it", () => {
    const instance = mount({ label: "Wifi" });
    expect(instance.element.textContent).toBe("Wifi");
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
    expect(instance.element.hasAttribute("aria-labelledby")).toBe(false);
  });
});

