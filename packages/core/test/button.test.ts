import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { button } from "../src/components/button";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof button>[0] = {}) {
  const instance = button(options);
  document.body.append(instance.element);
  return instance;
}

describe("button", () => {
  it("renders the content slot a host fills", () => {
    const instance = mount({ label: "Save" });
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(slot).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.content).toBe(slot);
  });

  it("renders a native button with its type and label", () => {
    const instance = mount({ label: "Save", type: "submit" });
    const element = instance.element as HTMLButtonElement;
    expect(element.tagName).toBe("BUTTON");
    expect(element.getAttribute("type")).toBe("submit");
    expect(element.textContent).toBe("Save");
    expect(element.getAttribute("data-state")).toBe("idle");
    expect(element.getAttribute("aria-busy")).toBeNull();
  });

  it("renders content nodes when given children", () => {
    const instance = mount({
      label: "ignored",
      children: [{ tag: "span", attrs: { "data-icon": "save" }, children: ["Save it"] }],
    });
    expect(instance.element.textContent).toBe("Save it");
    expect(instance.element.querySelector("[data-icon=save]")).not.toBeNull();
  });

  it("reports a press with its source", () => {
    const onPress = vi.fn();
    const instance = mount({ onPress, label: "Go" });
    instance.element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0]?.[1]).toEqual({
      event: expect.anything(),
      source: "mouse",
    });

    instance.api.press();
    expect(onPress.mock.calls[1]?.[1]).toEqual({ event: undefined, source: "programmatic" });
  });

  it("activates from the keyboard and prevents the native repeat", () => {
    const onPress = vi.fn();
    const instance = mount({ onPress, label: "Go" });
    let prevented = false;
    instance.element.addEventListener("keydown", (event) => {
      prevented = event.defaultPrevented;
    });
    instance.element.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0]?.[1]?.source).toBe("keyboard");
    expect(prevented).toBe(true);
  });
});

describe("button form submission", () => {
  it("lets a native submit button take the Enter path itself", () => {
    const form = document.createElement("form");
    document.body.append(form);
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener("submit", onSubmit);

    const onPress = vi.fn();
    const instance = mount({ type: "submit", label: "Submit", onPress });
    form.append(instance.element);

    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    instance.element.dispatchEvent(event);
    // The component must not claim the key: the browser turns Enter on a
    // submit button into a click that submits the form.
    expect(event.defaultPrevented).toBe(false);
    expect(onPress).not.toHaveBeenCalled();

    // Dispatching the click the browser synthesises both presses the button
    // and runs the form's submit path.
    instance.element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("leaves Enter and Space alone on a reset button", () => {
    const onPress = vi.fn();
    const instance = mount({ type: "reset", label: "Reset", onPress });
    for (const name of ["Enter", " "]) {
      const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
      instance.element.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(onPress).not.toHaveBeenCalled();
  });

  it("still synthesises exactly one activation for a plain button", () => {
    const onPress = vi.fn();
    const instance = mount({ type: "button", label: "Go", onPress });

    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    instance.element.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(onPress).toHaveBeenCalledTimes(1);

    const space = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    instance.element.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(onPress.mock.calls[1]?.[1]?.source).toBe("keyboard");
  });
});

describe("button disabled", () => {
  it("uses the native attribute so the button leaves the tab order", () => {
    const instance = mount({ disabled: true, label: "Go" });
    const element = instance.element;
    expect(element.hasAttribute("disabled")).toBe(true);
    expect(element.getAttribute("aria-disabled")).toBe("true");
    expect(element.getAttribute("data-disabled")).toBe("");
  });

  it("stays focusable when asked, with aria-disabled only", () => {
    const instance = mount({ disabled: true, focusableWhenDisabled: true, label: "Go" });
    const element = instance.element;
    expect(element.hasAttribute("disabled")).toBe(false);
    expect(element.getAttribute("aria-disabled")).toBe("true");
  });

  it("does not press, pend or report an error", () => {
    const onPress = vi.fn();
    const instance = mount({ disabled: true, onPress, label: "Go" });
    instance.element.click();
    instance.api.press();
    settle();
    expect(onPress).not.toHaveBeenCalled();
    expect(instance.api.pending).toBe(false);
    expect(instance.api.error).toBeUndefined();
    expect(instance.element.getAttribute("data-state")).toBe("disabled");
  });
});

describe("button pending", () => {
  it("is pending until the promise settles, then idle", async () => {
    let resolve!: () => void;
    const instance = mount({
      label: "Save",
      onPress: () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    });
    instance.element.click();
    settle();
    expect(instance.api.pending).toBe(true);
    expect(instance.element.getAttribute("aria-busy")).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("pending");
    expect(instance.element.getAttribute("data-pending")).toBe("");

    resolve();
    await Promise.resolve();
    await Promise.resolve();
    settle();
    expect(instance.api.pending).toBe(false);
    expect(instance.element.hasAttribute("aria-busy")).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("refuses a second press while pending", () => {
    let resolve!: () => void;
    const onPress = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const instance = mount({ onPress, label: "Save" });
    instance.element.click();
    instance.element.click();
    instance.api.press();
    expect(onPress).toHaveBeenCalledTimes(1);
    resolve();
  });

  it("keeps a rejection and clears it on the next press", async () => {
    const failure = new Error("nope");
    let failing = true;
    const onPress = vi.fn(() =>
      failing ? Promise.reject(failure) : Promise.resolve(),
    );
    const instance = mount({ onPress, label: "Save" });
    instance.element.click();
    await Promise.resolve();
    await Promise.resolve();
    settle();
    expect(instance.api.pending).toBe(false);
    expect(instance.api.error).toBe(failure);
    expect(instance.element.getAttribute("data-state")).toBe("idle");

    failing = false;
    instance.element.click();
    settle();
    expect(instance.api.error).toBeUndefined();
  });

  it("keeps a synchronous throw without becoming pending", () => {
    const failure = new Error("thrown");
    const instance = mount({
      label: "Save",
      onPress: () => {
        throw failure;
      },
    });
    instance.element.click();
    settle();
    expect(instance.api.error).toBe(failure);
    expect(instance.api.pending).toBe(false);
  });

  it("treats a synchronous return as a completed press", () => {
    const onPress = vi.fn(() => 42);
    const instance = mount({ onPress, label: "Save" });
    instance.element.click();
    settle();
    expect(instance.api.pending).toBe(false);
    expect(instance.api.error).toBeUndefined();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });
});

describe("button props", () => {
  it("re-renders when disabled changes", () => {
    const onPress = vi.fn();
    const instance = mount({ onPress, label: "Go" });
    instance.update({ disabled: true, onPress: undefined, label: "Go" });
    settle();
    expect(instance.element.hasAttribute("disabled")).toBe(true);
    instance.element.click();
    expect(onPress).not.toHaveBeenCalled();
  });

  it("stops after dispose", () => {
    const instance = mount({ label: "Go" });
    const element = instance.element;
    instance.dispose();
    instance.update({ label: "Changed" });
    settle();
    expect(element.textContent).toBe("Go");
  });
});
