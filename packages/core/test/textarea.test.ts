import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { textarea } from "../src/components/textarea";
import { flush } from "../src/signal";

const settle = () => flush();

let restoreHeight: (() => void) | undefined;

afterEach(() => {
  restoreHeight?.();
  restoreHeight = undefined;
  document.body.innerHTML = "";
});

/** jsdom has no layout, so a measured height is injected for the test. */
function stubScrollHeight(initial: number): { value: number } {
  const height = { value: initial };
  const own = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "scrollHeight");
  Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
    configurable: true,
    get: () => height.value,
  });
  restoreHeight = () => {
    if (own) {
      Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", own);
    } else {
      delete (HTMLTextAreaElement.prototype as { scrollHeight?: unknown }).scrollHeight;
    }
  };
  return height;
}

function mount(options: Parameters<typeof textarea>[0] = {}) {
  const instance = textarea(options);
  document.body.append(instance.element);
  return instance;
}

function controlOf(instance: ReturnType<typeof textarea>): HTMLTextAreaElement {
  const element = instance.element;
  return element instanceof HTMLTextAreaElement
    ? element
    : (element.querySelector("textarea") as HTMLTextAreaElement);
}

function type(control: HTMLTextAreaElement, value: string): void {
  control.value = value;
  control.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(control: Element, name: string): boolean {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  control.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("textarea", () => {
  it("renders its control inside a stable wrapper", () => {
    const instance = mount({ rows: 4 });
    // The root is the wrapper for every textarea, so a later `clearable` or
    // `showCount` can add a child instead of changing the root tag.
    expect(instance.element.tagName).toBe("DIV");
    expect(instance.element.getAttribute("data-part")).toBe("textarea-wrapper");
    const control = controlOf(instance);
    expect(control.tagName).toBe("TEXTAREA");
    expect(control.getAttribute("rows")).toBe("4");
    expect(control.hasAttribute("cols")).toBe(false);
  });

  it("mirrors cols and maxLength when given", () => {
    const instance = mount({ cols: 30, maxLength: 10 });
    const control = controlOf(instance);
    expect(control.getAttribute("cols")).toBe("30");
    expect(control.getAttribute("maxlength")).toBe("10");
  });

  it("sets its resize handle and exposes it for styling", () => {
    const instance = mount({ resize: "none" });
    const control = controlOf(instance);
    expect(control.getAttribute("data-resize")).toBe("none");
    expect(control.style.resize).toBe("none");
    instance.update({ resize: "both" });
    settle();
    expect(control.getAttribute("data-resize")).toBe("both");
    expect(control.style.resize).toBe("both");
  });

  it("starts from defaultValue and reports typing", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: "line one", onValueChange });
    const control = controlOf(instance);
    expect(control.value).toBe("line one");
    type(control, "line one\nline two");
    settle();
    expect(onValueChange).toHaveBeenCalledWith("line one\nline two");
    expect(instance.api.value()).toBe("line one\nline two");
  });

  it("lets a controlled host reject a keystroke", () => {
    const instance = mount({ value: "fixed" });
    const control = controlOf(instance);
    type(control, "fixed!");
    settle();
    expect(control.value).toBe("fixed");
    instance.update({ value: "next" });
    settle();
    expect(control.value).toBe("next");
  });

  it("wraps itself and shows a live character count when asked", () => {
    const instance = mount({ showCount: true, maxLength: 10 });
    expect(instance.element.tagName).toBe("DIV");
    const counter = instance.element.querySelector("[data-count]");
    expect(counter?.getAttribute("aria-live")).toBe("polite");
    expect(counter?.textContent).toBe("0 / 10");

    type(controlOf(instance), "abc");
    settle();
    expect(instance.element.querySelector("[data-count]")?.textContent).toBe("3 / 10");
  });

  it("counts without a limit and flags a value over the limit", () => {
    const plain = mount({ showCount: true });
    type(controlOf(plain), "abc");
    settle();
    expect(plain.element.querySelector("[data-count]")?.textContent).toBe("3");
    expect(plain.element.querySelector("[data-count]")?.hasAttribute("data-over")).toBe(false);

    const limited = mount({ showCount: true, value: "abcdef", maxLength: 4 });
    expect(limited.element.querySelector("[data-count]")?.getAttribute("data-over")).toBe("");
  });

  it("has no counter when showCount is off", () => {
    const instance = mount({ maxLength: 10 });
    expect(instance.element.querySelector("[data-count]")).toBeNull();
  });

  it("grows a clear button when clearable is turned on after creation", () => {
    const instance = mount({ defaultValue: "hi" });
    expect(instance.element.querySelector("[data-clear]")).toBeNull();

    instance.update({ clearable: true });
    settle();
    const control = controlOf(instance);
    expect(instance.element.querySelector("[data-clear]")).not.toBeNull();
    expect(key(control, "Escape")).toBe(true);
    settle();
    expect(control.value).toBe("");

    instance.update({ clearable: false });
    settle();
    expect(instance.element.querySelector("[data-clear]")).toBeNull();
    expect(key(controlOf(instance), "Escape")).toBe(false);
  });

  it("grows to its content on mount and on input when autoResize is on", () => {
    const height = stubScrollHeight(120);
    const instance = mount({ autoResize: true, defaultValue: "one" });
    const control = controlOf(instance);
    expect(control.style.height).toBe("120px");

    height.value = 180;
    type(control, "one\ntwo");
    settle();
    expect(control.style.height).toBe("180px");
  });

  it("leaves the height alone when autoResize is off", () => {
    stubScrollHeight(120);
    const instance = mount({ defaultValue: "one" });
    expect(controlOf(instance).style.height).toBe("");
  });

  it("clears on Escape and through its clear button, refocusing the control", () => {
    const onClear = vi.fn();
    const instance = mount({ clearable: true, defaultValue: "hi", onClear });
    const control = controlOf(instance);
    expect(key(control, "Escape")).toBe(true);
    settle();
    expect(control.value).toBe("");
    expect(onClear).toHaveBeenCalledTimes(1);

    type(control, "more");
    settle();
    const button = instance.element.querySelector('button[aria-label="Clear"]') as HTMLButtonElement;
    button.click();
    settle();
    expect(control.value).toBe("");
    expect(document.activeElement).toBe(control);
  });

  it("ignores Escape when not clearable, and its clear button while disabled", () => {
    const plain = mount({ defaultValue: "hi" });
    key(controlOf(plain), "Escape");
    settle();
    expect(controlOf(plain).value).toBe("hi");

    const disabled = mount({ clearable: true, defaultValue: "hi", disabled: true });
    const button = disabled.element.querySelector('button[aria-label="Clear"]') as HTMLButtonElement;
    expect(button.hasAttribute("disabled")).toBe(true);
    button.click();
    settle();
    expect(controlOf(disabled).value).toBe("hi");
  });

  it("reports Enter without swallowing the newline", () => {
    const onEnter = vi.fn();
    const instance = mount({ defaultValue: "hi", onEnter });
    expect(key(controlOf(instance), "Enter")).toBe(false);
    expect(onEnter).toHaveBeenCalledWith("hi");
  });

  it("wires id, label and description like the input does", () => {
    const instance = mount({ id: "notes", label: "Notes", describedBy: "notes-hint" });
    const control = controlOf(instance);
    expect(control.id).toBe("notes");
    expect(control.getAttribute("aria-label")).toBe("Notes");
    expect(control.getAttribute("aria-describedby")).toBe("notes-hint");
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

  it("names the clear button from clearLabel", () => {
    const instance = mount({
      clearable: true,
      defaultValue: "hi",
      clearLabel: "Empty the note",
    });
    const control = controlOf(instance);
    const button = instance.element.querySelector(
      'button[aria-label="Empty the note"]',
    ) as HTMLButtonElement;
    expect(button).not.toBeNull();
    button.click();
    settle();
    expect(control.value).toBe("");
    expect(document.activeElement).toBe(control);
  });
});
