// What <bevelo-password-input> offers beyond its primitive's options.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

type Api = { reveal(): void; hide(): void; setVisible(next: boolean): void; toggleVisible(): void; isVisible(): boolean; revealed(): boolean; capsLock(): boolean; getValue(): string; setValue(next: string): void; clear(): void; focus(): void };

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(markup: string): HTMLElement & { readonly api: Api } {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.append(host);
  flush();
  return host.querySelector("bevelo-password-input") as unknown as HTMLElement & { readonly api: Api };
}

const click = (element: Element | null): void => {
  (element as HTMLElement).click();
  flush();
};

describe("capability parity: <bevelo-password-input>", () => {
  it("capability(password-input.field) associates with a form and puts the validity attributes on the native input", () => {
    const element = mount(
      `<form id="signup"></form><bevelo-password-input form="signup" name="pw" autocomplete="new-password" required read-only invalid></bevelo-password-input>`,
    );
    // A form-associated element: the browser resolves its `form` attribute to the form owner.
    expect((customElements.get("bevelo-password-input") as unknown as { formAssociated: boolean }).formAssociated).toBe(true);
    const input = element.querySelector("input") as HTMLInputElement;
    expect(input.getAttribute("autocomplete")).toBe("new-password");
    expect(input.required).toBe(true);
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("capability(password-input.visibleChange) dispatches bevelo-visible-change on each reveal and hide", () => {
    const element = mount(`<bevelo-password-input></bevelo-password-input>`);
    const onVisibleChange = vi.fn();
    element.addEventListener("bevelo-visible-change", (event) => onVisibleChange((event as CustomEvent).detail));
    click(element.querySelector("button"));
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);
    click(element.querySelector("button"));
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
    expect(onVisibleChange).toHaveBeenCalledTimes(2);
  });

  it("capability(password-input.controller) reveals, reads and clears through the api getter", () => {
    const element = mount(`<bevelo-password-input default-value="secret"></bevelo-password-input>`);
    const onChange = vi.fn();
    element.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    expect(element.api.getValue()).toBe("secret");
    element.api.setVisible(true);
    flush();
    expect(element.api.isVisible()).toBe(true);
    expect(element.api.revealed()).toBe(true);
    expect(element.querySelector("input")?.getAttribute("type")).toBe("text");
    element.api.toggleVisible();
    flush();
    expect(element.api.isVisible()).toBe(false);
    expect(element.api.capsLock()).toBe(false);
    element.api.clear();
    expect(onChange).toHaveBeenLastCalledWith("");
    element.api.focus();
    expect(document.activeElement).toBe(element.querySelector("input"));
  });

  it("capability(password-input.toggleContent) renders the show and hide slots from the visibility", () => {
    const element = mount(
      `<bevelo-password-input><span slot="show">Peek</span><span slot="hide">Mask</span></bevelo-password-input>`,
    );
    expect(element.querySelector("button")?.textContent).toBe("Peek");
    click(element.querySelector("button"));
    expect(element.querySelector("button")?.textContent).toBe("Mask");
  });
});
