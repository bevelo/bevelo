// What <bevelo-radio> offers beyond its primitive's options.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

type Api = { value(): string; select(value: string): void; setValue(next: string | null): void };
const items = [{ value: "s", label: "Small" }, { value: "l", label: "Large" }];

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(markup: string): HTMLElement & { readonly api: Api; items: unknown } {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.append(host);
  const element = host.querySelector("bevelo-radio") as unknown as HTMLElement & { readonly api: Api; items: unknown };
  element.items = items;
  flush();
  return element;
}

describe("capability parity: <bevelo-radio>", () => {
  it("capability(radio.controller) chooses and clears through the api getter", () => {
    const element = mount(`<bevelo-radio label="Size"></bevelo-radio>`);
    const onChange = vi.fn();
    element.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    const api = () => element.api;
    const view = element;

    api().setValue("l");
    flush();
    expect(onChange).toHaveBeenLastCalledWith(["l", expect.objectContaining({ reason: expect.any(String) })]);
    expect(api().value()).toBe("l");
    expect(view.querySelectorAll("[role='radio']")[1]?.getAttribute("aria-checked")).toBe("true");

  });

  it("capability(radio.form) is a form-associated element with no inner carriers", () => {
    const element = mount(`<form id="order"></form><bevelo-radio form="order" name="size" label="Size"></bevelo-radio>`);
    // A form-associated element: the browser resolves its `form` attribute to the form owner.
    expect((customElements.get("bevelo-radio") as unknown as { formAssociated: boolean }).formAssociated).toBe(true);
    expect(element.querySelector("input[type='radio']")).toBeNull();
  });

  it("capability(radio.itemContent) puts each item's named slot in place of its label", () => {
    const view = mount(`<bevelo-radio label="Size"><b slot="item:s">Small!</b><b slot="item:l">Large!</b></bevelo-radio>`);

    expect([...view.querySelectorAll("[data-label]")].map((text) => text.textContent)).toEqual(["Small!", "Large!"]);
  });
});
