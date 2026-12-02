// What <bevelo-rating> offers beyond its primitive's options.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

type Api = { readonly value: number; readonly previewed: number | null; setValue(next: number | null): void; preview(index: number | null): void; getValue(): number; focus(): void };

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(markup: string): HTMLElement & { readonly api: Api } {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.append(host);
  flush();
  return host.firstElementChild as unknown as HTMLElement & { readonly api: Api };
}

describe("capability parity: <bevelo-rating>", () => {
  it("capability(rating.controller) sets, previews, clears and focuses through the api getter", () => {
    const element = mount(`<bevelo-rating></bevelo-rating>`);
    const onChange = vi.fn();
    element.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    const api = () => element.api;
    const view = element;

    api().setValue(3);
    flush();
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(api().value).toBe(3);
    expect(api().getValue()).toBe(3);
    expect(view.querySelector("[role='slider']")?.getAttribute("aria-valuenow")).toBe("3");
    api().preview(1);
    flush();
    expect(api().previewed).toBe(1);
    api().preview(null);
    api().setValue(null);
    flush();
    expect(api().getValue()).toBe(0);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("[role='slider']"));

  });

  it("capability(rating.starContent) copies the star slot into every star", () => {
    const view = mount(`<bevelo-rating value="2" max="3"><b slot="star">*</b></bevelo-rating>`);
    const stars = view.querySelectorAll("[data-part='star']");
    expect(stars).toHaveLength(3);
    expect([...stars].map((star) => star.innerHTML)).toEqual(["<b>*</b>", "<b>*</b>", "<b>*</b>"]);
    expect([...stars].map((star) => star.getAttribute("data-state"))).toEqual(["filled", "filled", "empty"]);
  });
});
