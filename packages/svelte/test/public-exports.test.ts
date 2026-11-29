// The root entry is the public surface hosts use. These presentational
// components were implemented but unreachable; this test keeps them reachable.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Badge, Kbd, Skeleton, Spinner } from "../src/index";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

describe("svelte public exports", () => {
  it("exposes the presentational components from the root entry", () => {
    expect(Badge).toBeDefined();
    expect(Kbd).toBeDefined();
    expect(Skeleton).toBeDefined();
    expect(Spinner).toBeDefined();
  });

  it("mounts spinner through the root export", () => {
    const target = document.createElement("div");
    document.body.append(target);
    apps.push(mount(Spinner, { target, props: { label: "Loading" } }) as never);
    flushSync();
    const spinner = target.querySelector('[data-slot="spinner"]');
    expect(spinner?.getAttribute("role")).toBe("status");
    expect(spinner?.getAttribute("aria-label")).toBe("Loading");
    expect(target.querySelector('[data-part="ring"]')).not.toBeNull();
  });
});
