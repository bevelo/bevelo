import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import BindHarness from "./image-cropper-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

describe("ImageCropper binding", () => {
  it("writes a zoom gesture back through bind:zoom", () => {
    const target = document.createElement("div");
    document.body.append(target);
    apps.push(mount(BindHarness, { target }) as never);
    flushSync();
    const zoomIn = target.querySelector<HTMLButtonElement>('[data-zoom="in"]')!;
    zoomIn.click();
    flushSync();
    expect(target.querySelector("output")?.textContent).toBe("1.25");
    expect(target.querySelector<HTMLInputElement>('[data-zoom-slider]')?.value).toBe("1.25");
    zoomIn.click();
    flushSync();
    expect(target.querySelector("output")?.textContent).toBe("1.5");
  });
});
