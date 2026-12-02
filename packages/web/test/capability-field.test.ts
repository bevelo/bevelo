// <bevelo-field> capabilities React offers beyond the primitive: the host's
// control wired to the field's ids, `dir`, and the ids api.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiFieldElement } from "../src/elements/field";

function mountField(attributes: Record<string, string>, inner: string): HTMLElement {
  const element = new UiFieldElement();
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.innerHTML = inner;
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("bevelo-field capabilities", () => {
  it("capability(field.composition) wires the slotted control to the caption and messages", () => {
    const element = mountField(
      { label: "Email", hint: "We never share it", error: "Required", invalid: "", required: "" },
      '<input type="email">',
    );
    const input = element.querySelector("input") as HTMLInputElement;
    const id = (element.querySelector("label") as HTMLLabelElement).htmlFor;
    expect(id).not.toBe("");
    expect(input.id).toBe(id);
    expect(document.getElementById(id)).toBe(input);
    expect(input.getAttribute("aria-describedby")).toBe(`${id}-hint ${id}-error`);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.required).toBe(true);

    element.removeAttribute("error");
    element.removeAttribute("invalid");
    flush();
    expect(input.getAttribute("aria-describedby")).toBe(`${id}-hint`);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
  });

  it("capability(field.composition) leaves a host's own control attributes alone", () => {
    const element = mountField(
      { label: "Email", hint: "Hint" },
      '<input id="mine-id" aria-describedby="mine"><input data-part="control" aria-describedby="mine">',
    );
    const [first, control] = [...element.querySelectorAll("input")] as HTMLInputElement[];
    expect(first?.id).toBe("mine-id");
    expect(control?.getAttribute("aria-describedby")).toBe("mine");
    expect(control?.id).toBe((element.querySelector("label") as HTMLLabelElement).htmlFor);
  });

  it("capability(field.dir) takes the reading direction from the element", () => {
    const element = mountField({ label: "Name", dir: "rtl" }, "<input>");
    const root = element.querySelector("[data-slot='field']") as HTMLElement;
    expect((root.closest("[dir]") as HTMLElement).dir).toBe("rtl");
  });

  it("capability(field.controller) exposes the ids api on the element", () => {
    const element = mountField({ label: "Name", hint: "Full name" }, "<input>");
    const api = (element as unknown as { api: { controlId(): string; labelId(): string; describedBy(): string } }).api;
    expect(api.controlId()).toBe((element.querySelector("input") as HTMLInputElement).id);
    expect(api.labelId()).toBe(`${api.controlId()}-label`);
    expect(api.describedBy()).toBe(`${api.controlId()}-hint`);
  });
});
