import { afterEach, describe, expect, it } from "vite-plus/test";
import { label } from "../src/components/label";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof label>[0] = {}) {
  const instance = label(options);
  document.body.append(instance.element);
  return instance;
}

/** A checkbox the label can point at, so "clicking a label" can be observed. */
function control(id: string): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "checkbox";
  input.id = id;
  document.body.append(input);
  return input;
}

const click = (element: Element): boolean =>
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

describe("label", () => {
  it("renders a label element with its text", () => {
    const instance = mount({ label: "Email" });
    expect(instance.element.tagName).toBe("LABEL");
    expect(instance.element.textContent).toBe("Email");
  });

  it("points at the control it names", () => {
    const input = control("email");
    const instance = mount({ label: "Email", for: "email" });
    const element = instance.element as HTMLLabelElement;
    expect(element.getAttribute("for")).toBe("email");
    // The real association, not just the attribute.
    expect(element.control).toBe(input);
  });

  it("omits for when the host has no control id", () => {
    const instance = mount({ label: "Email" });
    expect(instance.element.hasAttribute("for")).toBe(false);
    expect((instance.element as HTMLLabelElement).control).toBeNull();
  });

  it("marks a required label with a marker hidden from the accessible name", () => {
    const instance = mount({ label: "Email", required: true });
    const marker = instance.element.querySelector("[data-required-marker]");
    expect(marker).not.toBeNull();
    expect(marker?.getAttribute("aria-hidden")).toBe("true");
    expect(instance.element.getAttribute("data-required")).toBe("");
    // The asterisk is a visual convention; the label's words stay "Email".
    expect(instance.element.textContent).toBe("Email*");
  });

  it("has no marker or data-required when optional", () => {
    const instance = mount({ label: "Email" });
    expect(instance.element.querySelector("[data-required-marker]")).toBeNull();
    expect(instance.element.hasAttribute("data-required")).toBe(false);
  });

  it("is not marked disabled by default", () => {
    const instance = mount({ label: "Email" });
    expect(instance.element.hasAttribute("data-disabled")).toBe(false);
  });

  it("activates its control when enabled", () => {
    const input = control("agree");
    const instance = mount({ label: "Agree", for: "agree" });
    expect(click(instance.element)).toBe(true);
    expect(input.checked).toBe(true);
  });

  it("does not activate a control while disabled, and says the click was handled", () => {
    const input = control("agree");
    const instance = mount({ label: "Agree", for: "agree", disabled: true });
    expect(click(instance.element)).toBe(false);
    expect(input.checked).toBe(false);
    expect(instance.element.getAttribute("data-disabled")).toBe("");
  });

  it("keeps the association when the id changes", () => {
    const first = control("first");
    const second = control("second");
    const instance = mount({ label: "Field", for: "first" });
    expect((instance.element as HTMLLabelElement).control).toBe(first);
    instance.update({ for: "second", label: "Field" });
    settle();
    expect((instance.element as HTMLLabelElement).control).toBe(second);
  });

  it("re-renders its text and required state", () => {
    const instance = mount({ label: "One", required: false });
    instance.update({ label: "Two", required: true });
    settle();
    expect(instance.element.textContent).toBe("Two*");
    expect(instance.element.getAttribute("data-required")).toBe("");
  });

  it("renders an empty label without a marker when no text is given", () => {
    const instance = mount({});
    expect(instance.element.tagName).toBe("LABEL");
    expect(instance.element.textContent).toBe("");
    expect(instance.element.querySelector("[data-required-marker]")).toBeNull();
  });

  it("does not swallow clicks it does not need to handle", () => {
    const instance = mount({ label: "Email" });
    expect(click(instance.element)).toBe(true);
  });

  it("stays inert after dispose", () => {
    const instance = mount({ label: "Before" });
    const element = instance.element;
    instance.dispose();
    instance.update({ label: "After" });
    settle();
    expect(element.textContent).toBe("Before");
  });
});
