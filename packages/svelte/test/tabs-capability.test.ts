// What the Svelte tabs offer beyond the primitive's options: the instance's
// `api()` and composition over the parts surface.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { PrimitiveTabsApi, PrimitiveTabsItem } from "@bevelo/core";
import Tabs from "../src/tabs.svelte";
import Harness from "./capability-parts-harness.svelte";

const items: PrimitiveTabsItem[] = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
];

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

describe("svelte tabs capabilities", () => {
  it("capability(tabs.controller) selects a tab through api() and reports it", () => {
    const reports: string[] = [];
    const { target, exports } = place<{ api(): PrimitiveTabsApi }>(Tabs, {
      items,
      onChange: (next: string) => reports.push(next),
    });
    exports.api().select("two");
    flushSync();
    expect(target.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Two");
    expect(exports.api().selectedValue()).toBe("two");
    expect(reports).toEqual(["two"]);
  });

  it("capability(tabs.parts) composes a host-placed tablist, tabs, indicator and panels", () => {
    const { target } = place(Harness, { kind: "tabs", options: { items, indicator: true, label: "Sections" } });
    expect(target.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Sections");
    expect(target.querySelector('[data-part="indicator"]')).not.toBeNull();
    const tabs = [...target.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs[0]!.querySelector("strong")?.textContent).toBe("First");
    tabs[1]!.click();
    flushSync();
    expect(tabs[1]!.getAttribute("aria-selected")).toBe("true");
    const panel = target.querySelector<HTMLElement>(`#${tabs[1]!.getAttribute("aria-controls")}`);
    expect(panel?.textContent).toBe("Panel two");
    expect(panel?.hidden).toBe(false);
  });
});
