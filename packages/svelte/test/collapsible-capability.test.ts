// What the Svelte collapsible offers beyond the primitive's options: the
// instance's `api()` and composition over the parts surface.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Collapsible from "../src/collapsible.svelte";
import type { CollapsibleApi } from "../src/collapsible.svelte";
import Harness from "./capability-parts-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  document.body.innerHTML = "";
});

function place<Exports extends Record<string, unknown>>(component: unknown, props: Record<string, unknown>): {
  readonly target: HTMLDivElement;
  readonly exports: Exports;
} {
  const target = document.createElement("div");
  document.body.append(target);
  const exports = mount(component as never, { target, props }) as Exports;
  apps.push(exports);
  flushSync();
  return { target, exports };
}

describe("svelte collapsible capabilities", () => {
  it("capability(collapsible.controller) opens, closes and toggles through api()", () => {
    const { target, exports } = place<{ api(): CollapsibleApi }>(Collapsible, { label: "Details" });
    const api = exports.api();
    const trigger = () => target.querySelector<HTMLElement>('[data-part="trigger"]')!;
    api.open();
    flushSync();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    api.toggle();
    flushSync();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    api.setOpen(true);
    flushSync();
    expect(target.querySelector('[data-part="panel"]')).not.toBeNull();
    api.close();
    flushSync();
    expect(target.querySelector('[data-part="panel"]')).toBeNull();
  });

  it("capability(collapsible.parts) composes a host-placed trigger and panel that keep the disclosure contract", () => {
    const opened: boolean[] = [];
    const { target } = place(Harness, {
      kind: "collapsible",
      options: { onOpenChange: (next: boolean) => opened.push(next) },
    });
    const trigger = target.querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.classList.contains("mine")).toBe(true);
    trigger.click();
    flushSync();
    expect(opened).toEqual([true]);
    const panel = target.querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.textContent).toBe("Content");
    expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
  });
});
