// What <bevelo-input> and <bevelo-textarea> offer beyond their primitives'
// options: the field api on the element's `api` getter.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

interface FieldApi {
  value(): string;
  setValue(next: string): void;
  enter(): void;
  clear(): void;
  focus(): void;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("capability parity: field elements", () => {
  it.each([
    ["capability(input.controller) drives the value, Enter, clear and focus", "bevelo-input", "input"],
    ["capability(textarea.controller) drives the value, Enter, clear and focus", "bevelo-textarea", "textarea"],
  ] as const)("%s", (_title, tag, selector) => {
    const host = document.createElement("div");
    host.innerHTML = `<${tag} label="Note" default-value="a" clearable></${tag}>`;
    document.body.append(host);
    flush();
    const element = host.firstElementChild as HTMLElement & { readonly api: FieldApi };
    const onChange = vi.fn();
    const onEnter = vi.fn();
    element.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    element.addEventListener("bevelo-enter", (event) => onEnter((event as CustomEvent).detail));
    const control = element.querySelector(selector) as HTMLInputElement;
    element.api.setValue("hello");
    flush();
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith(["hello", expect.objectContaining({ reason: "imperative" })]);
    else expect(onChange).toHaveBeenLastCalledWith("hello");
    expect(element.api.value()).toBe("hello");
    expect(control.value).toBe("hello");
    element.api.enter();
    expect(onEnter).toHaveBeenLastCalledWith("hello");
    element.api.clear();
    flush();
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith(["", expect.objectContaining({ reason: expect.any(String) })]);
    else expect(onChange).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(control);
    control.blur();
    element.api.focus();
    expect(document.activeElement).toBe(control);
  });
});

describe("capability parity: <bevelo-input-group>", () => {
  it("capability(input-group.buttonClick) reports the trailing button's press", () => {
    const host = document.createElement("div");
    host.innerHTML = `<bevelo-input-group button-label="Search"><input aria-label="Query"></bevelo-input-group>`;
    document.body.append(host);
    flush();
    const element = host.firstElementChild as HTMLElement;
    const onButtonClick = vi.fn();
    element.addEventListener("bevelo-button-click", (event) => onButtonClick((event as CustomEvent).detail));
    (element.querySelector("button") as HTMLButtonElement).click();
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    expect(onButtonClick.mock.calls[0]?.[0]).toBeInstanceOf(Event);
  });
});
