// What Radio offers beyond its primitive's options, on Svelte.
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Radio from "../src/radio.svelte";

type Api = { value(): string; select(value: string): void; setValue(next: string | null): void };
const items = [{ value: "s", label: "Small" }, { value: "l", label: "Large" }];

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountRadio(props: Record<string, unknown>): { view: HTMLDivElement; api: () => Api } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Radio, { target, props }) as unknown as { api(): Api };
  apps.push(app as never);
  flushSync();
  return { view: target, api: () => app.api() };
}

describe("capability parity: Svelte Radio", () => {
  it("capability(radio.controller) chooses and clears through the exported api", () => {
    const onChange = vi.fn();
    const { view, api } = mountRadio({ label: "Size", items, onChange });

    api().setValue("l");
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith("l", expect.objectContaining({ reason: expect.any(String) }));
    expect(api().value()).toBe("l");
    expect(view.querySelectorAll("[role='radio']")[1]?.getAttribute("aria-checked")).toBe("true");

  });

  it("capability(radio.form) joins every hidden radio to a form elsewhere", () => {
    const { view } = mountRadio({ label: "Size", items, name: "size", form: "order" });

    const carriers = [...view.querySelectorAll("input[type='radio']")] as HTMLInputElement[];
    expect(carriers).toHaveLength(2);
    expect(carriers.map((carrier) => carrier.getAttribute("form"))).toEqual(["order", "order"]);

  });

  it("capability(radio.itemContent) renders each radio's content from the item snippet", () => {
    const item = createRawSnippet((row: () => { label: string }) => ({ render: () => `<span>${row().label}!</span>` }));
    const { view } = mountRadio({ label: "Size", items, item });

    expect([...view.querySelectorAll("[data-label]")].map((text) => text.textContent)).toEqual(["Small!", "Large!"]);
  });
});
