// What PasswordInput offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PasswordInput, createPasswordInputController } from "../src/password-input";

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("capability parity: Solid PasswordInput", () => {
  it("capability(password-input.field) puts the form and validity attributes on the native input", () => {
    const view = renderView(() => (
      <PasswordInput name="pw" form="signup" autocomplete="new-password" required readOnly invalid />
    ));
    const input = view.querySelector("input") as HTMLInputElement;
    expect(input.name).toBe("pw");
    expect(input.getAttribute("form")).toBe("signup");
    expect(input.getAttribute("autocomplete")).toBe("new-password");
    expect(input.required).toBe(true);
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("capability(password-input.visibleChange) reports each reveal and hide", () => {
    const onVisibleChange = vi.fn();
    const view = renderView(() => <PasswordInput onVisibleChange={onVisibleChange} />);
    (view.querySelector("button") as HTMLButtonElement).click();
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);
    (view.querySelector("button") as HTMLButtonElement).click();
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
    expect(onVisibleChange).toHaveBeenCalledTimes(2);
  });

  it("capability(password-input.controller) reveals, reads and clears through the controller", () => {
    const onChange = vi.fn();
    const controller = createPasswordInputController();
    const view = renderView(() => <PasswordInput defaultValue="secret" onChange={onChange} controller={controller} />);
    expect(controller.getValue()).toBe("secret");
    controller.setVisible(true);
    expect(controller.isVisible()).toBe(true);
    expect(controller.revealed()).toBe(true);
    expect(view.querySelector("input")?.getAttribute("type")).toBe("text");
    controller.toggleVisible();
    expect(controller.isVisible()).toBe(false);
    expect(controller.capsLock()).toBe(false);
    controller.clear();
    expect(onChange).toHaveBeenLastCalledWith("");
    controller.focus();
    expect(document.activeElement).toBe(view.querySelector("input"));
  });

  it("capability(password-input.toggleContent) renders the toggle from the visibility", () => {
    const view = renderView(() => <PasswordInput toggle={({ visible }) => (visible ? "Mask" : "Peek")} />);
    expect(view.querySelector("button")?.textContent).toBe("Peek");
    (view.querySelector("button") as HTMLButtonElement).click();
    expect(view.querySelector("button")?.textContent).toBe("Mask");
  });
});
