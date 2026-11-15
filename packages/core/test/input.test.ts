import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { input } from "../src/components/input";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof input>[0] = {}) {
  const instance = input(options);
  document.body.append(instance.element);
  return instance;
}

/** The control itself: always the input inside the wrapper root. */
function controlOf(instance: ReturnType<typeof input>): HTMLInputElement {
  const element = instance.element.querySelector("input");
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("missing input control");
  }
  return element;
}

function type(control: HTMLInputElement, value: string): void {
  control.value = value;
  control.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(control: Element, name: string): boolean {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  control.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("input", () => {
  it("renders the input inside a wrapper root", () => {
    const instance = mount({ type: "email", placeholder: "you@example.com", name: "email", id: "email" });
    // The root is a stable wrapper even when clearable is off, so the root tag
    // never has to change when the prop is toggled.
    expect(instance.element.tagName).toBe("DIV");
    expect(instance.element.getAttribute("data-part")).toBe("input-wrapper");
    expect(instance.element.querySelectorAll("input")).toHaveLength(1);
    const control = controlOf(instance);
    expect(control.getAttribute("type")).toBe("email");
    expect(control.getAttribute("placeholder")).toBe("you@example.com");
    expect(control.getAttribute("name")).toBe("email");
    expect(control.id).toBe("email");
  });

  it("mirrors autocomplete and inputmode", () => {
    const instance = mount({ autocomplete: "email", inputMode: "email" });
    const control = controlOf(instance);
    expect(control.getAttribute("autocomplete")).toBe("email");
    expect(control.getAttribute("inputmode")).toBe("email");
  });

  it("takes its accessible name from label and its description from describedBy", () => {
    const instance = mount({ label: "Email", describedBy: "email-hint" });
    const control = controlOf(instance);
    expect(control.getAttribute("aria-label")).toBe("Email");
    expect(control.getAttribute("aria-describedby")).toBe("email-hint");
    expect(control.hasAttribute("aria-label")).toBe(true);
  });

  it("starts empty with data-state=empty and fills in as it is typed into", () => {
    const instance = mount({ defaultValue: "hi" });
    const control = controlOf(instance);
    expect(control.value).toBe("hi");
    expect(control.getAttribute("data-state")).toBe("filled");
    type(control, "");
    settle();
    expect(control.getAttribute("data-state")).toBe("empty");
  });

  it("reveals invalid, required, readOnly and disabled through attributes", () => {
    const instance = mount({ invalid: true, required: true, readOnly: true, disabled: true });
    const control = controlOf(instance);
    expect(control.getAttribute("aria-invalid")).toBe("true");
    expect(control.hasAttribute("required")).toBe(true);
    expect(control.hasAttribute("readonly")).toBe(true);
    expect(control.hasAttribute("disabled")).toBe(true);
    expect(control.getAttribute("data-invalid")).toBe("");
    expect(control.getAttribute("data-disabled")).toBe("");
    expect(control.getAttribute("data-readonly")).toBe("");
  });

  it("reports typing without moving the caret", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const control = controlOf(instance);
    control.focus();
    control.value = "aXc";
    control.setSelectionRange(1, 1);
    control.dispatchEvent(new Event("input", { bubbles: true }));
    settle();
    expect(onValueChange).toHaveBeenCalledWith("aXc");
    expect(control.value).toBe("aXc");
    expect(control.selectionStart).toBe(1);
    expect(instance.api.value()).toBe("aXc");
  });

  it("lets a controlled host reject a keystroke: the value prop wins", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: "fixed", onValueChange });
    const control = controlOf(instance);
    type(control, "fixed1");
    settle();
    expect(onValueChange).toHaveBeenCalledWith("fixed1");
    expect(control.value).toBe("fixed");
    expect(instance.api.value()).toBe("fixed");
  });

  it("follows a controlled value update", () => {
    const instance = mount({ value: "one" });
    instance.update({ value: "two" });
    settle();
    expect(controlOf(instance).value).toBe("two");
  });

  it("promotes an uncontrolled input to controlled when a value arrives", () => {
    const instance = mount({ defaultValue: "own" });
    const control = controlOf(instance);
    type(control, "typed");
    settle();
    expect(control.value).toBe("typed");
    instance.update({ value: "host" });
    settle();
    expect(control.value).toBe("host");
  });

  it("reports Enter with the current value and leaves the event alone", () => {
    const onEnter = vi.fn();
    const instance = mount({ defaultValue: "query", onEnter });
    expect(key(controlOf(instance), "Enter")).toBe(false);
    expect(onEnter).toHaveBeenCalledWith("query");
  });

  it("clears on Escape when clearable, reporting the clear", () => {
    const onClear = vi.fn();
    const onValueChange = vi.fn();
    const instance = mount({ clearable: true, defaultValue: "hi", onClear, onValueChange });
    expect(key(controlOf(instance), "Escape")).toBe(true);
    settle();
    expect(instance.api.value()).toBe("");
    expect(controlOf(instance).value).toBe("");
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith("");
  });

  it("ignores Escape when it is not clearable or readOnly", () => {
    const plain = mount({ defaultValue: "hi" });
    key(controlOf(plain), "Escape");
    settle();
    expect(controlOf(plain).value).toBe("hi");

    const readonly = mount({ clearable: true, readOnly: true, defaultValue: "hi" });
    key(controlOf(readonly), "Escape");
    settle();
    expect(controlOf(readonly).value).toBe("hi");
  });

  it("shows a labelled clear button only while it has a value", () => {
    const instance = mount({ clearable: true });
    expect(instance.element.tagName).toBe("DIV");
    expect(instance.element.getAttribute("data-clearable")).toBe("");
    expect(instance.element.querySelector('button[aria-label="Clear"]')).toBeNull();

    type(controlOf(instance), "hi");
    settle();
    expect(instance.element.querySelector('button[aria-label="Clear"]')).not.toBeNull();
  });

  it("turns clearable on and off after mount", () => {
    const onClear = vi.fn();
    const instance = mount({ defaultValue: "hi", onClear });
    const root = instance.element;

    // Off: no button, no clearable state, and Escape is left to the host.
    expect(root.hasAttribute("data-clearable")).toBe(false);
    expect(root.querySelector('button[aria-label="Clear"]')).toBeNull();
    expect(key(controlOf(instance), "Escape")).toBe(false);
    settle();
    expect(controlOf(instance).value).toBe("hi");

    // On, after creation: the button appears and Escape starts clearing.
    instance.update({ defaultValue: "hi", clearable: true, onClear });
    settle();
    expect(root.getAttribute("data-clearable")).toBe("");
    expect(root.querySelector('button[aria-label="Clear"]')).not.toBeNull();
    expect(key(controlOf(instance), "Escape")).toBe(true);
    settle();
    expect(instance.api.value()).toBe("");
    expect(controlOf(instance).value).toBe("");
    expect(onClear).toHaveBeenCalledTimes(1);

    // Off again: the button leaves and Escape is no longer claimed.
    type(controlOf(instance), "again");
    settle();
    instance.update({ onClear });
    settle();
    expect(root.hasAttribute("data-clearable")).toBe(false);
    expect(root.querySelector('button[aria-label="Clear"]')).toBeNull();
    expect(key(controlOf(instance), "Escape")).toBe(false);
    settle();
    expect(controlOf(instance).value).toBe("again");
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("clears and refocuses the control when the clear button is pressed", () => {
    const onClear = vi.fn();
    const instance = mount({ clearable: true, defaultValue: "hi", onClear });
    const control = controlOf(instance);
    const button = instance.element.querySelector('button[aria-label="Clear"]') as HTMLButtonElement;
    button.click();
    settle();
    expect(control.value).toBe("");
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(control);
    expect(instance.element.querySelector('button[aria-label="Clear"]')).toBeNull();
  });

  it("renders its clear button disabled and refuses to clear while disabled", () => {
    const onClear = vi.fn();
    const instance = mount({ clearable: true, defaultValue: "hi", disabled: true, onClear });
    const button = instance.element.querySelector('button[aria-label="Clear"]') as HTMLButtonElement;
    expect(button.hasAttribute("disabled")).toBe(true);
    button.click();
    key(controlOf(instance), "Escape");
    settle();
    expect(controlOf(instance).value).toBe("hi");
    expect(onClear).not.toHaveBeenCalled();
  });

  it("re-renders mirror attributes when props change", () => {
    const instance = mount({ placeholder: "old" });
    instance.update({ placeholder: "new", invalid: true, required: true, disabled: true });
    settle();
    const control = controlOf(instance);
    expect(control.getAttribute("placeholder")).toBe("new");
    expect(control.getAttribute("aria-invalid")).toBe("true");
    expect(control.hasAttribute("required")).toBe(true);
    expect(control.hasAttribute("disabled")).toBe(true);
  });

  it("stays inert after dispose", () => {
    const instance = mount({ defaultValue: "before" });
    const control = controlOf(instance);
    instance.dispose();
    instance.update({ placeholder: "after", disabled: true });
    settle();
    expect(control.getAttribute("placeholder")).toBeNull();
    expect(control.hasAttribute("disabled")).toBe(false);
  });
});
