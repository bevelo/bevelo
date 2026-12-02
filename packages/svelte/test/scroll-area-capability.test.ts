// What the Svelte scroll area offers beyond the primitive's options: the
// visibility type hook and `api()` with the edge answers.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import ScrollArea from "../src/scroll-area.svelte";
import type { ScrollAreaApi } from "../src/scroll-area.svelte";

const apps: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  document.body.innerHTML = "";
});

function place<Exports extends Record<string, unknown>>(props: Record<string, unknown>): {
  readonly target: HTMLDivElement;
  readonly exports: Exports;
} {
  const target = document.createElement("div");
  document.body.append(target);
  const exports = mount(ScrollArea as never, { target, props }) as Exports;
  apps.push(exports);
  flushSync();
  return { target, exports };
}

describe("svelte scroll area capabilities", () => {
  it("capability(scroll-area.type) publishes the visibility type on the region", () => {
    const { target } = place({ type: "hover", dir: "rtl", children: ["Content"] });
    const root = target.querySelector('[data-slot="scroll-area"]')!;
    expect(root.getAttribute("data-type")).toBe("hover");
    expect(root.getAttribute("dir")).toBe("rtl");
  });

  it("capability(scroll-area.controller) answers the edges and scrolls home through api()", () => {
    const { target, exports } = place<{ api(): ScrollAreaApi }>({ children: ["Content"] });
    const api = exports.api();
    const viewport = target.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    expect(api.isAtStart()).toBe(true);
    expect(api.isAtEnd()).toBe(true);
    viewport.scrollTop = 40;
    api.scrollToStart();
    expect(viewport.scrollTop).toBe(0);
    expect(typeof api.scrollToEnd).toBe("function");
  });
});
