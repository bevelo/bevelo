import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { checkbox } from "../src/components/checkbox";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof checkbox>[0] = {}) {
  const instance = checkbox(options);
  document.body.append(instance.element);
  return instance;
}

const boxOf = (instance: ReturnType<typeof checkbox>): HTMLInputElement =>
  instance.element.querySelector("input") as HTMLInputElement;

function key(element: Element, name: string): boolean {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("checkbox (native)", () => {
  it("renders a label wrapping a native checkbox", () => {
    const instance = mount({ label: "Subscribe" });
    const control = boxOf(instance);
    expect(instance.element.tagName).toBe("LABEL");
    expect(control.tagName).toBe("INPUT");
    expect(control.type).toBe("checkbox");
    expect(instance.element.getAttribute("data-state")).toBe("unchecked");
  });

  it("gets its accessible name from the wrapping label", () => {
    const instance = mount({ label: "Subscribe" });
    const control = boxOf(instance);
    expect(control.labels?.length).toBe(1);
    expect(control.labels?.[0]).toBe(instance.element);
    expect(instance.element.textContent).toContain("Subscribe");
  });

  it("starts checked from the checked prop", () => {
    const instance = mount({ checked: true });
    const control = boxOf(instance);
    expect(control.checked).toBe(true);
    expect(control.hasAttribute("checked")).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("checked");
    expect(instance.element.getAttribute("data-checked")).toBe("");
  });

  it("toggles when the checkbox is pressed, and reports it once", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ onCheckedChange });
    const control = boxOf(instance);
    control.click();
    settle();
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(control.checked).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("checked");
  });

  it("toggles from a click anywhere on its label", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ label: "Subscribe", onCheckedChange });
    instance.element.click();
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(boxOf(instance).checked).toBe(true);
  });

  it("toggles back off", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ defaultChecked: true, onCheckedChange });
    boxOf(instance).click();
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(false);
    expect(boxOf(instance).checked).toBe(false);
  });

  it("takes its initial state from defaultChecked when uncontrolled", () => {
    const instance = mount({ defaultChecked: true });
    expect(boxOf(instance).checked).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("checked");
  });

  it("lets a controlled host reject the toggle", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ checked: false, onCheckedChange });
    boxOf(instance).click();
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(boxOf(instance).checked).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("unchecked");
  });

  it("sets indeterminate as a property, not an attribute, and exposes it for styling", () => {
    const instance = mount({ indeterminate: true });
    const control = boxOf(instance);
    expect(control.indeterminate).toBe(true);
    expect(control.hasAttribute("indeterminate")).toBe(false);
    expect(instance.element.getAttribute("data-indeterminate")).toBe("");
    expect(instance.element.getAttribute("data-state")).toBe("indeterminate");
  });

  it("turns a mixed checkbox checked and clears the mixed state on press", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ indeterminate: true, onCheckedChange });
    const control = boxOf(instance);
    control.click();
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(control.checked).toBe(true);
    expect(control.indeterminate).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("checked");
  });

  it("refuses to toggle while disabled", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ disabled: true, label: "Subscribe", onCheckedChange });
    const control = boxOf(instance);
    expect(control.disabled).toBe(true);
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    control.click();
    instance.element.click();
    settle();
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(control.checked).toBe(false);
  });

  it("mirrors required, name and value", () => {
    const instance = mount({ required: true, name: "newsletter", value: "yes" });
    const control = boxOf(instance);
    expect(control.required).toBe(true);
    expect(control.getAttribute("name")).toBe("newsletter");
    expect(control.getAttribute("value")).toBe("yes");
    expect(instance.element.getAttribute("data-required")).toBe("");
  });
});

describe("checkbox (button)", () => {
  it("renders a switch-shaped checkbox button when asked", () => {
    const instance = mount({ renderAsButton: true, label: "Subscribe" });
    expect(instance.element.tagName).toBe("BUTTON");
    expect(instance.element.getAttribute("role")).toBe("checkbox");
    expect(instance.element.getAttribute("aria-checked")).toBe("false");
    expect(instance.element.getAttribute("tabindex")).toBe("0");
    expect(instance.element.textContent).toContain("Subscribe");
  });

  it("toggles with Space and reports it", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ renderAsButton: true, onCheckedChange });
    expect(key(instance.element, " ")).toBe(true);
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(instance.element.getAttribute("aria-checked")).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("checked");
  });

  it("does not toggle on Enter, which a button would otherwise activate", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ renderAsButton: true, onCheckedChange });
    expect(key(instance.element, "Enter")).toBe(true);
    settle();
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(instance.element.getAttribute("aria-checked")).toBe("false");
  });

  it("announces a mixed state as aria-checked=mixed", () => {
    const instance = mount({ renderAsButton: true, indeterminate: true });
    expect(instance.element.getAttribute("aria-checked")).toBe("mixed");
    instance.element.click();
    settle();
    expect(instance.element.getAttribute("aria-checked")).toBe("true");
  });

  it("refuses while disabled and leaves the tab order", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ renderAsButton: true, disabled: true, onCheckedChange });
    expect(instance.element.getAttribute("aria-disabled")).toBe("true");
    expect(instance.element.getAttribute("tabindex")).toBe("-1");
    instance.element.click();
    key(instance.element, " ");
    settle();
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(instance.element.getAttribute("aria-checked")).toBe("false");
  });

  it("keeps the shape it was created with when renderAsButton changes", () => {
    const instance = mount({ renderAsButton: true });
    instance.update({ renderAsButton: false });
    settle();
    expect(instance.element.tagName).toBe("BUTTON");
    expect(instance.element.getAttribute("role")).toBe("checkbox");
  });
});

describe("checkbox api", () => {
  it("toggles and reports through its api", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ onCheckedChange });
    instance.api.toggle();
    settle();
    expect(instance.api.checked()).toBe(true);
    expect(boxOf(instance).checked).toBe(true);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("re-renders its label and disabled state", () => {
    const instance = mount({ label: "Before" });
    instance.update({ label: "After", disabled: true });
    settle();
    expect(instance.element.textContent).toContain("After");
    expect(boxOf(instance).disabled).toBe(true);
  });

  it("stays inert after dispose", () => {
    const instance = mount({ label: "Before" });
    instance.dispose();
    instance.update({ label: "After", checked: true });
    settle();
    expect(instance.element.textContent).toContain("Before");
    expect(boxOf(instance).checked).toBe(false);
  });
});
const STAR = { tag: "span", attrs: { "data-star": "" }, children: ["\u2605"] };

describe("checkbox custom indicator", () => {
  it("renders the host's mark inside the aria-hidden indicator wrapper", () => {
    const instance = mount({ label: "Favourite", indicator: [STAR] });
    const indicator = instance.element.querySelector("[data-indicator]");
    expect(indicator).not.toBeNull();
    expect(indicator?.getAttribute("aria-hidden")).toBe("true");
    expect(indicator?.getAttribute("data-state")).toBe("unchecked");
    expect(indicator?.querySelector("[data-star]")).not.toBeNull();
  });

  it("keeps the state hooks on the custom mark as the box toggles", () => {
    const instance = mount({ label: "Favourite", indicator: [STAR] });
    boxOf(instance).click();
    settle();
    const indicator = instance.element.querySelector("[data-indicator]");
    expect(indicator?.getAttribute("data-state")).toBe("checked");
    expect(boxOf(instance).checked).toBe(true);
  });

  it("keeps its accessible name from the label while the mark is hidden", () => {
    const instance = mount({ label: "Favourite", indicator: [STAR] });
    // The mark is aria-hidden, so the visible label is still the only source of
    // the checkbox's name.
    expect(instance.element.querySelector("[data-indicator]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(boxOf(instance).labels?.[0]).toBe(instance.element);
    expect(instance.element.querySelector("[data-label]")?.textContent).toBe("Favourite");
  });

  it("replaces the drawn mark only when a host asks for it", () => {
    const plain = mount({ label: "Favourite" });
    expect(plain.element.querySelector("[data-indicator]")?.textContent).toBe("");
    expect(plain.element.querySelector("[data-indicator]")?.childElementCount).toBe(0);

    const custom = mount({ label: "Favourite", indicator: [STAR] });
    expect(custom.element.querySelector("[data-indicator]")?.childElementCount).toBe(1);
  });

  it("keeps a button-shaped checkbox working from the keyboard", () => {
    const onCheckedChange = vi.fn();
    const instance = mount({ renderAsButton: true, indicator: [STAR], onCheckedChange });
    expect(instance.element.querySelector("[data-indicator] [data-star]")).not.toBeNull();
    expect(key(instance.element, " ")).toBe(true);
    settle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(instance.element.getAttribute("aria-checked")).toBe("true");
  });

  it("follows an updated indicator", () => {
    const instance = mount({ label: "Favourite", indicator: [STAR] });
    instance.update({
      label: "Favourite",
      indicator: [{ tag: "span", attrs: { "data-heart": "" }, children: ["\u2665"] }],
    });
    settle();
    expect(instance.element.querySelector("[data-indicator] [data-star]")).toBeNull();
    expect(instance.element.querySelector("[data-indicator] [data-heart]")).not.toBeNull();
  });
});
