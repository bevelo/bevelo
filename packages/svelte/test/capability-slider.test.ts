// What Slider offers beyond its primitive's options, on Svelte.
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Slider from "../src/slider.svelte";

type Api = { readonly value: number; setValue(next: number): void; getValue(): number; focus(): void };

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountSlider(props: Record<string, unknown>): { view: HTMLDivElement; api: () => Api } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Slider, { target, props }) as unknown as { api(): Api };
  apps.push(app as never);
  flushSync();
  return { view: target, api: () => app.api() };
}

describe("capability parity: Svelte Slider", () => {
  it("capability(slider.controller) sets, reads and focuses through the exported api", () => {
    const onChange = vi.fn();
    const { view, api } = mountSlider({ label: "Volume", onChange });

    api().setValue(40);
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(40, expect.objectContaining({ reason: "imperative" }));
    expect(api().getValue()).toBe(40);
    expect(view.querySelector<HTMLInputElement>("input[type='range']")?.value).toBe("40");
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input[type='range']"));

  });

  it("capability(slider.form) joins the hidden carrier to a form elsewhere", () => {
    const { view } = mountSlider({ label: "Volume", name: "volume", form: "settings", defaultValue: 30 });
    const carrier = view.querySelector("input[type='hidden']") as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("settings");
    expect(carrier.name).toBe("volume");
  });

  it("capability(slider.thumbContent) renders the thumb snippet from the thumb's state", () => {
    const thumb = createRawSnippet((state: () => Record<string, unknown>) => ({
      render: () => `<span>${String(state().thumbValue)}%</span>`,
    }));
    const { view } = mountSlider({ label: "Volume", defaultValue: 30, thumb });
    expect(view.querySelector("[data-part='thumb']")?.textContent).toBe("30%");
  });
});
