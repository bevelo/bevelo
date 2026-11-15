import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { passwordInput } from "../src/components/password-input";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof passwordInput>[0] = {}) {
  const instance = passwordInput(options);
  document.body.append(instance.element);
  return instance;
}

type Instance = ReturnType<typeof passwordInput>;

const inputOf = (instance: Instance): HTMLInputElement =>
  instance.element.querySelector("input") as HTMLInputElement;

const buttonOf = (instance: Instance): HTMLButtonElement =>
  instance.element.querySelector("button") as HTMLButtonElement;

function typeInto(control: HTMLInputElement, value: string): void {
  control.value = value;
  control.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("password-input", () => {
  it("renders a masked input and a named reveal button", () => {
    const instance = mount();
    const control = inputOf(instance);
    expect(instance.element.tagName).toBe("DIV");
    expect(control.getAttribute("type")).toBe("password");
    expect(buttonOf(instance).getAttribute("aria-label")).toBe("Show password");
    expect(buttonOf(instance).getAttribute("aria-pressed")).toBe("false");
    expect(buttonOf(instance).getAttribute("type")).toBe("button");
  });

  it("takes its accessible name from label", () => {
    const instance = mount({ label: "Account password" });
    expect(inputOf(instance).getAttribute("aria-label")).toBe("Account password");
  });

  it("describes the input with a live hint and keeps the relationship on toggle", () => {
    const instance = mount();
    const control = inputOf(instance);
    const describedBy = control.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    const hint = instance.element.querySelector(`#${describedBy}`);
    expect(hint).not.toBeNull();
    expect(hint?.getAttribute("aria-live")).toBe("polite");
    expect(hint?.textContent).toContain("hidden");
    buttonOf(instance).click();
    settle();
    expect(inputOf(instance).getAttribute("aria-describedby")).toBe(describedBy);
    expect(instance.element.querySelector(`#${describedBy}`)?.textContent).toContain("visible");
  });

  it("starts revealed when visible is true", () => {
    const instance = mount({ visible: true, defaultValue: "hunter2" });
    expect(inputOf(instance).getAttribute("type")).toBe("text");
    expect(buttonOf(instance).getAttribute("aria-label")).toBe("Hide password");
    expect(buttonOf(instance).getAttribute("aria-pressed")).toBe("true");
    expect(instance.element.getAttribute("data-revealed")).toBe("");
  });

  it("toggles to text and back on the button, flipping label and aria-pressed", () => {
    const instance = mount({ defaultValue: "secret" });
    const control = inputOf(instance);
    const button = buttonOf(instance);
    button.click();
    settle();
    expect(control.getAttribute("type")).toBe("text");
    expect(button.getAttribute("aria-label")).toBe("Hide password");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(inputOf(instance).value).toBe("secret");
    buttonOf(instance).click();
    settle();
    expect(inputOf(instance).getAttribute("type")).toBe("password");
    expect(buttonOf(instance).getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps focus and the caret position across a toggle", () => {
    const instance = mount({ defaultValue: "secure" });
    const control = inputOf(instance);
    control.focus();
    control.setSelectionRange(2, 4);
    expect(document.activeElement).toBe(control);
    buttonOf(instance).click();
    settle();
    expect(document.activeElement).toBe(control);
    expect(control.getAttribute("type")).toBe("text");
    expect(control.selectionStart).toBe(2);
    expect(control.selectionEnd).toBe(4);
  });

  it("exposes reveal, hide and toggleReveal through its api", () => {
    const instance = mount({ defaultValue: "abc" });
    instance.api.reveal();
    settle();
    expect(instance.api.revealed).toBe(true);
    expect(inputOf(instance).getAttribute("type")).toBe("text");
    instance.api.reveal();
    settle();
    expect(instance.api.revealed).toBe(true);
    instance.api.hide();
    settle();
    expect(instance.api.revealed).toBe(false);
    expect(inputOf(instance).getAttribute("type")).toBe("password");
    instance.api.toggleReveal();
    settle();
    expect(instance.api.revealed).toBe(true);
    expect(instance.api.value()).toBe("abc");
  });

  it("reports typing and writes it back to the input", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const control = inputOf(instance);
    typeInto(control, "s3cret");
    settle();
    expect(onValueChange).toHaveBeenCalledWith("s3cret");
    expect(control.value).toBe("s3cret");
    expect(instance.api.value()).toBe("s3cret");
    expect(instance.element.getAttribute("data-state")).toBe("filled");
  });

  it("lets a controlled host reject a keystroke", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: "fixed", onValueChange });
    const control = inputOf(instance);
    typeInto(control, "fixed!");
    settle();
    expect(onValueChange).toHaveBeenCalledWith("fixed!");
    expect(control.value).toBe("fixed");
    expect(instance.api.value()).toBe("fixed");
  });

  it("follows a controlled value update", () => {
    const instance = mount({ value: "one" });
    instance.update({ value: "two" });
    settle();
    expect(inputOf(instance).value).toBe("two");
  });

  it("starts with defaultValue and reflects the empty state", () => {
    const filled = mount({ defaultValue: "abc" });
    expect(inputOf(filled).value).toBe("abc");
    expect(filled.element.getAttribute("data-state")).toBe("filled");
    const empty = mount();
    expect(inputOf(empty).value).toBe("");
    expect(empty.element.getAttribute("data-state")).toBe("empty");
  });

  it("refuses to reveal while disabled", () => {
    const instance = mount({ disabled: true, defaultValue: "abc" });
    const control = inputOf(instance);
    expect(control.disabled).toBe(true);
    expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(buttonOf(instance).disabled).toBe(true);
    expect(buttonOf(instance).getAttribute("tabindex")).toBe("-1");
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    buttonOf(instance).click();
    instance.api.toggleReveal();
    settle();
    expect(control.getAttribute("type")).toBe("password");
    expect(instance.api.revealed).toBe(false);
  });

  it("re-renders label and disabled when props change", () => {
    const instance = mount();
    instance.update({ label: "New label", disabled: true });
    settle();
    expect(inputOf(instance).getAttribute("aria-label")).toBe("New label");
    expect(inputOf(instance).disabled).toBe(true);
  });

  it("treats visible as the starting state only", () => {
    const instance = mount();
    instance.update({ visible: true });
    settle();
    expect(instance.api.revealed).toBe(false);
    expect(inputOf(instance).getAttribute("type")).toBe("password");
  });

  it("keeps each instance's hint id to itself", () => {
    const first = mount();
    const second = mount();
    const firstId = inputOf(first).getAttribute("aria-describedby");
    const secondId = inputOf(second).getAttribute("aria-describedby");
    expect(firstId).toBeTruthy();
    expect(firstId).not.toBe(secondId);
  });

  it("stays inert after dispose", () => {
    const instance = mount({ defaultValue: "before" });
    const control = inputOf(instance);
    instance.dispose();
    instance.update({ defaultValue: "after", disabled: true });
    settle();
    expect(control.value).toBe("before");
    expect(control.disabled).toBe(false);
    buttonOf(instance).click();
    settle();
    expect(control.getAttribute("type")).toBe("password");
  });
});
describe("password-input ids", () => {
  it("derives the hint id from the id prop, identically on two instances", () => {
    const a = mount({ id: "pw" });
    const b = mount({ id: "pw" });
    for (const instance of [a, b]) {
      expect(inputOf(instance).getAttribute("aria-describedby")).toBe("pw-hint");
      const hint = instance.element.querySelector("#pw-hint");
      expect(hint?.getAttribute("aria-live")).toBe("polite");
      expect(hint?.hasAttribute("data-hint")).toBe(true);
      // The hint is the only element the component gives an id.
      expect(instance.element.querySelectorAll("[id]")).toHaveLength(1);
    }
  });

  it("gives each instance its own hint id when none is passed", () => {
    const a = mount();
    const b = mount();
    const first = inputOf(a).getAttribute("aria-describedby");
    const second = inputOf(b).getAttribute("aria-describedby");
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
    expect(a.element.querySelector("#" + first)).not.toBeNull();
    expect(b.element.querySelector("#" + second)).not.toBeNull();
  });
});
