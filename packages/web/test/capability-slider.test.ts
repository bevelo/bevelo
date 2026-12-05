// What <bevelo-slider> offers beyond its primitive's options.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

type Api = { readonly value: number; setValue(next: number): void; getValue(): number; focus(): void };

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(markup: string): HTMLElement & { readonly api: Api } {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.append(host);
  flush();
  return host.querySelector("bevelo-slider") as unknown as HTMLElement & { readonly api: Api };
}

describe("capability parity: <bevelo-slider>", () => {
  it("capability(slider.controller) sets, reads and focuses through the api getter", () => {
    const element = mount(`<bevelo-slider label="Volume"></bevelo-slider>`);
    const onChange = vi.fn();
    element.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    const api = () => element.api;
    const view = element;

    api().setValue(40);
    flush();
    expect(onChange).toHaveBeenLastCalledWith([40, expect.objectContaining({ reason: "imperative" })]);
    expect(api().getValue()).toBe(40);
    expect(view.querySelector<HTMLInputElement>("input[type='range']")?.value).toBe("40");
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input[type='range']"));

  });

  it("capability(slider.form) is a form-associated element with no inner carrier", () => {
    const element = mount(`<form id="settings"></form><bevelo-slider form="settings" name="volume" label="Volume"></bevelo-slider>`);
    // A form-associated element: the browser resolves its `form` attribute to the form owner.
    expect((customElements.get("bevelo-slider") as unknown as { formAssociated: boolean }).formAssociated).toBe(true);
    expect(element.querySelector("input[type='hidden']")).toBeNull();
  });

  it("capability(slider.thumbContent) places the thumb slot inside the thumb", () => {
    const element = mount(`<bevelo-slider label="Volume"><b slot="thumb">grip</b></bevelo-slider>`);
    expect(element.querySelector("[data-part='thumb']")?.textContent).toBe("grip");
  });
});
