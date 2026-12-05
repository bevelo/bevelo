// What <bevelo-number-input> offers beyond its primitive's options.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

type Api = { focus(): void; increment(options?: number | { large?: boolean }): void; decrement(options?: number | { large?: boolean }): void; setValue(next: number | null): void; getValue(): number | null };

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(markup: string): HTMLElement & { readonly api: Api } {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.append(host);
  flush();
  return host.querySelector("bevelo-number-input") as unknown as HTMLElement & { readonly api: Api };
}

function drag(area: Element, from: number, to: number): void {
  const make = (type: string, clientX: number): Event => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 });
    Object.defineProperty(event, "pointerId", { value: 1 });
    return event;
  };
  area.dispatchEvent(make("pointerdown", from));
  area.dispatchEvent(make("pointermove", to));
  area.dispatchEvent(make("pointerup", to));
}

describe("capability parity: <bevelo-number-input>", () => {
  it("capability(number-input.controller) steps, sets, reads and focuses through the api getter", () => {
    const element = mount(`<bevelo-number-input default-value="10" step="1" large-step="5" label="Qty"></bevelo-number-input>`);
    const onChange = vi.fn();
    element.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    const api = () => element.api;
    const view = element;

    api().increment();
    flush();
    expect(onChange).toHaveBeenLastCalledWith([11, expect.anything()]);
    api().increment({ large: true });
    flush();
    expect(onChange).toHaveBeenLastCalledWith([16, expect.anything()]);
    api().decrement(2);
    flush();
    expect(onChange).toHaveBeenLastCalledWith([14, expect.anything()]);
    api().setValue(3);
    flush();
    expect(api().getValue()).toBe(3);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input:not([type='hidden'])"));

  });

  it("capability(number-input.form) is a form-associated element with no inner carrier", () => {
    const element = mount(`<form id="order"></form><bevelo-number-input form="order" name="qty" label="Qty"></bevelo-number-input>`);
    // A form-associated element: the browser resolves its `form` attribute to the form owner.
    expect((customElements.get("bevelo-number-input") as unknown as { formAssociated: boolean }).formAssociated).toBe(true);
    expect(element.querySelector("input[type='hidden']")).toBeNull();
  });

  it("capability(number-input.scrub) steps the value as a scrub-area child is dragged", () => {
    const view = mount(`<bevelo-number-input default-value="10" label="Qty"><span slot="scrub-area" data-pixels-per-step="8">Qty</span></bevelo-number-input>`);
    const onChange = vi.fn();
    view.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));

    const area = view.querySelector("[data-slot='number-input-scrub-area'], [slot='scrub-area']") as HTMLElement;
    drag(area, 100, 124);
    flush();
    expect(onChange).toHaveBeenLastCalledWith([13, expect.anything()]);

  });
});
