// What the Svelte segmented control offers beyond the primitive's options: the
// instance's `api()`, the measured indicator and composition over the parts
// surface.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { PrimitiveSegmentedControlItem } from "@bevelo/core";
import SegmentedControl from "../src/segmented-control.svelte";
import type { SegmentedControlApi } from "../src/segmented-control.svelte";
import Harness from "./capability-parts-harness.svelte";

const items: PrimitiveSegmentedControlItem[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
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

/** jsdom lays nothing out: give each segment the box a browser would. */
function layOut(root: ParentNode): void {
  [...root.querySelectorAll<HTMLElement>('[data-part="control-item"]')].forEach((segment, index) => {
    Object.defineProperty(segment, "offsetLeft", { configurable: true, value: index * 50 });
    Object.defineProperty(segment, "offsetWidth", { configurable: true, value: 48 });
  });
}

describe("svelte segmented control capabilities", () => {
  it("capability(segmented-control.controller) selects through api(), setValue included", () => {
    const reports: string[] = [];
    const { target, exports } = place<{ api(): SegmentedControlApi }>(SegmentedControl, {
      items,
      label: "View",
      onChange: (next: string) => reports.push(next),
    });
    exports.api().setValue("grid");
    flushSync();
    expect(exports.api().value()).toBe("grid");
    exports.api().select("list");
    flushSync();
    expect(target.querySelector('[aria-checked="true"]')?.textContent).toBe("List");
    expect(reports).toEqual(["grid", "list"]);
  });

  it("capability(segmented-control.indicator) measures the checked segment and the direction it moved", async () => {
    const { target } = place(SegmentedControl, { items, label: "View", defaultValue: "list", indicator: true });
    layOut(target);
    const indicator = target.querySelector<HTMLElement>('[data-part="indicator"]')!;
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    target.querySelectorAll<HTMLElement>('[data-part="control-item"]')[1]!.click();
    flushSync();
    await Promise.resolve();
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("50px");
    expect(indicator.getAttribute("data-activation-direction")).toBe("right");
  });

  it("capability(segmented-control.parts) composes host-placed segments and an indicator", async () => {
    const reports: string[] = [];
    const { target } = place(Harness, {
      kind: "segmented-control",
      options: { items, label: "View", onChange: (next: string) => reports.push(next) },
    });
    layOut(target);
    const segments = [...target.querySelectorAll<HTMLElement>('[data-part="control-item"]')];
    expect(segments[0]!.querySelector("i")?.textContent).toBe("L");
    segments[1]!.click();
    flushSync();
    await Promise.resolve();
    expect(segments[1]!.getAttribute("aria-checked")).toBe("true");
    expect(reports).toEqual(["grid"]);
    const indicator = target.querySelector<HTMLElement>('[data-part="indicator"]')!;
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("50px");
  });
});
