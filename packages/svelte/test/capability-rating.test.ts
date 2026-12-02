// What Rating offers beyond its primitive's options, on Svelte.
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Rating from "../src/rating.svelte";

type Api = { readonly value: number; readonly previewed: number | null; setValue(next: number | null): void; preview(index: number | null): void; getValue(): number; focus(): void };

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountRating(props: Record<string, unknown>): { view: HTMLDivElement; api: () => Api } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Rating, { target, props }) as unknown as { api(): Api };
  apps.push(app as never);
  flushSync();
  return { view: target, api: () => app.api() };
}

describe("capability parity: Svelte Rating", () => {
  it("capability(rating.controller) sets, previews, clears and focuses through the exported api", () => {
    const onChange = vi.fn();
    const { view, api } = mountRating({ onChange });

    api().setValue(3);
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(api().value).toBe(3);
    expect(api().getValue()).toBe(3);
    expect(view.querySelector("[role='slider']")?.getAttribute("aria-valuenow")).toBe("3");
    api().preview(1);
    flushSync();
    expect(api().previewed).toBe(1);
    api().preview(null);
    api().setValue(null);
    flushSync();
    expect(api().getValue()).toBe(0);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("[role='slider']"));

  });

  it("capability(rating.starContent) renders each star from the star snippet", () => {
    const star = createRawSnippet((view: () => { state: string }) => ({
      render: () => `<span>${view().state === "filled" ? "on" : "off"}</span>`,
    }));
    const { view } = mountRating({ value: 2, max: 3, star });

    const stars = view.querySelectorAll("[data-part='star']");
    expect(stars).toHaveLength(3);
    expect([...stars].map((star) => star.textContent)).toEqual(["on", "on", "off"]);

  });
});
