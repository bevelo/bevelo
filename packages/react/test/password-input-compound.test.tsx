// The compound PasswordInput: a control and a reveal toggle the host composes.
// Typing reports the value, the toggle flips the control between password and
// text, Caps Lock shows on the root, the field joins a form, and the
// controller reveals, hides and sets the value.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
  createPasswordInputController,
} from "../src/password-input";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

function type(target: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function Field(props: Record<string, unknown>) {
  return (
    <PasswordInput {...props}>
      <PasswordInputControl aria-label="Password" />
      <PasswordInputToggle>{({ visible }) => (visible ? "Hide" : "Show")}</PasswordInputToggle>
    </PasswordInput>
  );
}

const control = (root: ParentNode) => root.querySelector<HTMLInputElement>('[data-part="input"]') as HTMLInputElement;
const toggle = (root: ParentNode) => root.querySelector<HTMLButtonElement>('[data-part="toggle"]') as HTMLButtonElement;

describe("compound PasswordInput", () => {
  it("hides the value until the toggle reveals it", () => {
    const onVisibleChange = vi.fn();
    const view = render(<Field defaultValue="hunter2" onVisibleChange={onVisibleChange} />);
    expect(control(view.container).type).toBe("password");
    expect(control(view.container).value).toBe("hunter2");
    expect(toggle(view.container).textContent).toBe("Show");
    click(toggle(view.container));
    expect(onVisibleChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "toggle-press" }));
    expect(control(view.container).type).toBe("text");
    expect(toggle(view.container).textContent).toBe("Hide");
    click(toggle(view.container));
    expect(control(view.container).type).toBe("password");
  });

  it("starts revealed with defaultVisible and follows a controlled visible prop", () => {
    const onVisibleChange = vi.fn();
    const view = render(<Field defaultVisible />);
    expect(control(view.container).type).toBe("text");
    view.rerender(<Field visible={false} onVisibleChange={onVisibleChange} />);
    click(toggle(view.container));
    expect(onVisibleChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "toggle-press" }));
    expect(control(view.container).type).toBe("password");
  });

  it("reports typing and keeps a controlled value", () => {
    const onChange = vi.fn();
    const view = render(<Field onChange={onChange} />);
    type(control(view.container), "abc");
    expect(onChange).toHaveBeenLastCalledWith("abc");
    expect(control(view.container).value).toBe("abc");
    view.rerender(<Field value="fixed" onChange={onChange} />);
    type(control(view.container), "fixedx");
    expect(onChange).toHaveBeenLastCalledWith("fixedx");
    expect(control(view.container).value).toBe("fixed");
  });

  it("marks Caps Lock on the root while it is on", () => {
    const view = render(<Field />);
    const root = view.container.querySelector('[data-slot="password-input"]') as HTMLElement;
    act(() => {
      control(view.container).dispatchEvent(
        new KeyboardEvent("keydown", { key: "A", bubbles: true, modifierCapsLock: true } as KeyboardEventInit),
      );
    });
    expect(root.hasAttribute("data-capslock")).toBe(true);
    act(() => {
      control(view.container).dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    });
    expect(root.hasAttribute("data-capslock")).toBe(false);
  });

  it("passes the native field attributes and joins a form", () => {
    const view = render(
      <form>
        <Field name="pw" required readOnly invalid autoComplete="new-password" defaultValue="s3cret" disabled={false} />
      </form>,
    );
    const input = control(view.container);
    expect(input.name).toBe("pw");
    expect(input.required).toBe(true);
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("autocomplete")).toBe("new-password");
    expect(new FormData(view.container.querySelector("form") as HTMLFormElement).get("pw")).toBe("s3cret");
  });

  it("disables the control", () => {
    const view = render(<Field disabled />);
    expect(control(view.container).disabled).toBe(true);
  });

  it("renders the toggle through a render function", () => {
    const view = render(
      <PasswordInput>
        {({ visible }) => (
          <>
            <PasswordInputControl />
            <PasswordInputToggle render={(props, state) => <button {...props}>{state.visible ? "hide" : "peek"}</button>} />
            <span data-testid="shown">{String(visible)}</span>
          </>
        )}
      </PasswordInput>,
    );
    expect(toggle(view.container).textContent).toBe("peek");
    click(toggle(view.container));
    expect(toggle(view.container).textContent).toBe("hide");
    expect(view.container.querySelector('[data-testid="shown"]')?.textContent).toBe("true");
  });

  it("reveals, hides, sets and clears through its controller", () => {
    const controller = createPasswordInputController();
    const onChange = vi.fn();
    const view = render(<Field controller={controller} onChange={onChange} />);
    act(() => controller.reveal());
    expect(controller.isVisible()).toBe(true);
    expect(controller.revealed()).toBe(true);
    act(() => controller.hide());
    expect(control(view.container).type).toBe("password");
    act(() => controller.toggleVisible());
    act(() => controller.setVisible(false));
    act(() => controller.toggleReveal());
    expect(control(view.container).type).toBe("text");
    act(() => controller.setValue("pass"));
    expect(controller.getValue()).toBe("pass");
    expect(controller.value()).toBe("pass");
    act(() => controller.clear());
    expect(onChange).toHaveBeenLastCalledWith("");
    act(() => controller.setCapsLock(true));
    expect(controller.capsLock()).toBe(true);
    act(() => controller.focus());
    expect(document.activeElement).toBe(control(view.container));
  });
});

describe("PasswordInput data path controller", () => {
  it("reveals and sets the value through its controller", () => {
    const controller = createPasswordInputController();
    const onChange = vi.fn();
    const view = render(<PasswordInput controller={controller} onChange={onChange} />);
    const input = view.container.querySelector("input") as HTMLInputElement;
    expect(input.type).toBe("password");
    act(() => controller.setVisible(true));
    expect(controller.isVisible()).toBe(true);
    expect(input.type).toBe("text");
    act(() => controller.toggleVisible());
    expect(controller.revealed()).toBe(false);
    act(() => controller.setValue("Abcdef12!"));
    expect(onChange).toHaveBeenLastCalledWith("Abcdef12!");
    expect(controller.getValue()).toBe("Abcdef12!");
    act(() => controller.setCapsLock(true));
    expect(controller.capsLock()).toBe(true);
    act(() => controller.clear());
    expect(controller.value()).toBe("");
    act(() => controller.focus());
    expect(document.activeElement).toBe(input);
  });
});
