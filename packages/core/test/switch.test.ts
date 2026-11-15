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

  it("carries no dead name/value on the button it does not submit", () => {
    const instance = mount({ name: "wifi", value: "on" });
    expect(instance.element.hasAttribute("name")).toBe(false);
    expect(instance.element.hasAttribute("value")).toBe(false);
    expect(instance.element.getAttribute("role")).toBe("switch");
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

const formValueOf = (root: Element): HTMLInputElement | null =>
  root.querySelector<HTMLInputElement>("input[data-form-value]");

describe("switch form association", () => {
  it("submits its value through a hidden checkbox when checked", () => {
    const instance = mount({ name: "wifi", value: "on" });
    const input = formValueOf(instance.element);
    expect(input).not.toBeNull();
    expect(input?.type).toBe("checkbox");
    expect(input?.name).toBe("wifi");
    expect(input?.value).toBe("on");
    expect(input?.checked).toBe(false);
    // The companion is not a second control: it is hidden from both the tab path
    // and the accessibility tree.
    expect(input?.hidden).toBe(true);
    expect(input?.getAttribute("aria-hidden")).toBe("true");
    expect(input?.getAttribute("tabindex")).toBe("-1");

    instance.element.click();
    settle();
    expect(checkedOf(instance.element)).toBe("true");
    expect(formValueOf(instance.element)?.checked).toBe(true);
  });

  it("puts the value into a real form submission while checked", () => {
    const form = document.createElement("form");
    document.body.append(form);
    const instance = switchControl({ name: "wifi", value: "on" });
    form.append(instance.element);

    // Unchecked, a checkbox contributes no entry at all.
    expect(new FormData(form).has("wifi")).toBe(false);
    instance.element.click();
    settle();
    // Checked, the form reads the switch's name and value, not a dead button prop.
    expect(new FormData(form).get("wifi")).toBe("on");
  });

  it("submits nothing after a second press unchecks it", () => {
    const instance = mount({ name: "wifi", value: "on" });
    instance.element.click();
    settle();
    instance.element.click();
    settle();
    expect(checkedOf(instance.element)).toBe("false");
    expect(formValueOf(instance.element)?.checked).toBe(false);
  });

  it("takes the checked state from a controlled host", () => {
    const instance = mount({ name: "wifi", value: "on", checked: true });
    expect(formValueOf(instance.element)?.checked).toBe(true);
    instance.update({ name: "wifi", value: "on", checked: false });
    settle();
    expect(formValueOf(instance.element)?.checked).toBe(false);
  });

  it("leaves the value to the HTML default when the host gives none", () => {
    const instance = mount({ name: "wifi" });
    const input = formValueOf(instance.element);
    expect(input?.hasAttribute("value")).toBe(false);
    // A checkbox with no value attribute submits "on", not "".
    expect(input?.value).toBe("on");
  });

  it("renders no hidden input when the switch is unnamed", () => {
    const unnamed = mount({ label: "Wifi", value: "on" });
    expect(formValueOf(unnamed.element)).toBeNull();
    expect(unnamed.element.querySelector("input")).toBeNull();
    expect(unnamed.element.getAttribute("role")).toBe("switch");
  });

  it("takes its form value out of the submission when disabled", () => {
    const instance = mount({ name: "wifi", value: "on", checked: true, disabled: true });
    const input = formValueOf(instance.element);
    expect(input?.checked).toBe(true);
    expect(input?.disabled).toBe(true);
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

const STAR = { tag: "span", attrs: { "data-star": "" }, children: ["\u2605"] };

describe("switch custom indicator", () => {
  it("replaces the thumb with the host's content in the indicator hook", () => {
    const instance = mount({ label: "Favourites", indicator: [STAR] });
    const indicator = instance.element.querySelector("[data-indicator]");
    expect(indicator).not.toBeNull();
    expect(indicator?.getAttribute("aria-hidden")).toBe("true");
    expect(indicator?.getAttribute("data-state")).toBe("off");
    expect(indicator?.querySelector("[data-star]")).not.toBeNull();
    // The built-in moving part is replaced, not duplicated.
    expect(instance.element.querySelector("[data-thumb]")).toBeNull();
  });

  it("keeps the built-in thumb when no indicator is given", () => {
    const instance = mount({ label: "Wifi" });
    expect(instance.element.querySelector("[data-thumb]")).not.toBeNull();
    expect(instance.element.querySelector("[data-indicator]")).toBeNull();
  });

  it("keeps its accessible name while the mark is hidden", () => {
    const labelled = mount({ label: "Wifi", indicator: [STAR] });
    expect(labelled.element.querySelector("[data-indicator]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(labelled.element.querySelector("[data-label]")?.textContent).toBe("Wifi");

    const named = mount({ ariaLabel: "Wi-Fi", indicator: [STAR] });
    expect(named.element.getAttribute("aria-label")).toBe("Wi-Fi");
  });

  it("still toggles on Space and click with a custom mark", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ label: "Wifi", indicator: [STAR], onCheckedChange });
    expect(key(instance.element, " ")).toBe(true);
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(instance.element.querySelector("[data-indicator]")?.getAttribute("data-state")).toBe(
      "on",
    );

    instance.element.click();
    settle();
    expect(checkedOf(instance.element)).toBe("false");
    expect(instance.element.querySelector("[data-indicator]")?.getAttribute("data-state")).toBe(
      "off",
    );
  });

  it("follows a controlled update", () => {
    const instance = mount({ checked: false, indicator: [STAR] });
    instance.update({ checked: true, indicator: [STAR] });
    settle();
    expect(checkedOf(instance.element)).toBe("true");
    expect(instance.element.querySelector("[data-indicator] [data-star]")).not.toBeNull();
  });

  it("keeps its form value companion while the mark is custom", () => {
    const instance = mount({ name: "favourites", value: "on", indicator: [STAR] });
    expect(formValueOf(instance.element)).not.toBeNull();
    expect(instance.element.querySelector("[data-indicator] [data-star]")).not.toBeNull();
  });
});
