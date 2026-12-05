// What the Svelte resizable group offers beyond the primitive's options: the
// layout api, the layout callbacks and composition over the parts surface.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { ResizableController } from "@bevelo/core";
import Resizable from "../src/resizable.svelte";
import Harness from "./capability-parts-harness.svelte";

const panels = [
  { id: "nav", defaultSize: 30 },
  { id: "main", defaultSize: 70 },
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

const press = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flushSync();
};

/** The key coming up, which completes the change it made. */
const release = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  flushSync();
};

describe("svelte resizable capabilities", () => {
  it("capability(resizable.controller) resizes by id, collapses and expands through api()", () => {
    const { target, exports } = place<{ api(): ResizableController }>(Resizable, { panels, label: "Layout" });
    const api = exports.api();
    expect(api.getLayout()).toEqual([30, 70]);
    api.resize("nav", 40);
    expect(api.sizes()).toEqual([40, 60]);
    api.collapse("nav");
    expect(api.isCollapsed("nav")).toBe(true);
    api.expand("nav");
    flushSync();
    expect(api.sizes()).toEqual([30, 70]);
    expect(target.querySelector('[role="separator"]')?.getAttribute("aria-valuenow")).toBe("30");
  });

  it("capability(resizable.layout) reports a committed layout as onLayoutChange and onLayoutCommit with a reason", () => {
    const changes: unknown[][] = [];
    const commits: unknown[][] = [];
    const resizes: number[][] = [];
    const { target } = place(Resizable, {
      panels,
      label: "Layout",
      onLayoutChange: (...args: unknown[]) => changes.push(args),
      onLayoutCommit: (...args: unknown[]) => commits.push(args),
      onResize: (sizes: number[]) => resizes.push(sizes),
    });
    const separator = target.querySelector('[role="separator"]')!;
    press(separator, "ArrowRight");
    release(separator, "ArrowRight");
    expect(resizes).toHaveLength(1);
    const layout = resizes[0]!;
    expect(layout[0]).toBeGreaterThan(30);
    expect(changes).toEqual([[layout, expect.objectContaining({ reason: "step-key" })]]);
    expect(commits).toEqual([[layout, expect.objectContaining({ reason: "step-key" })]]);
  });

  it("capability(resizable.parts) composes host-placed panels and a handle that keep the separator contract", () => {
    const reports: number[][] = [];
    const { target } = place(Harness, {
      kind: "resizable",
      options: { panels, label: "Layout", onResize: (sizes: number[]) => reports.push(sizes) },
    });
    const separator = target.querySelector<HTMLElement>('[role="separator"]')!;
    expect(separator.querySelector(".grip")).not.toBeNull();
    expect(separator.getAttribute("aria-valuenow")).toBe("30");
    press(separator, "ArrowRight");
    expect(reports).toHaveLength(1);
    expect(separator.getAttribute("aria-valuenow")).toBe(String(reports[0]![0]));
  });
});
