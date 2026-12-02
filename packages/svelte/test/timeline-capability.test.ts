// What the Svelte timeline offers beyond the primitive's options: feed
// marking, the instance's focus api and composition over the parts surface.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { TimelineItem } from "@bevelo/core";
import Timeline from "../src/timeline.svelte";
import type { TimelineController } from "../src/timeline.svelte";
import Harness from "./capability-parts-harness.svelte";

const items: TimelineItem[] = [
  { id: "ordered", title: "Ordered", status: "complete" },
  { id: "shipped", title: "Shipped", status: "active" },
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

describe("svelte timeline capabilities", () => {
  it("capability(timeline.feed) marks the list as a feed and reports busy updates", () => {
    const { target } = place(Timeline, { items, feed: true, busy: true });
    const root = target.querySelector('[data-slot="timeline"]')!;
    expect(root.getAttribute("role")).toBe("feed");
    expect(root.getAttribute("aria-busy")).toBe("true");
  });

  it("capability(timeline.controller) focuses an event by position or id through api()", () => {
    const { target, exports } = place<{ api(): TimelineController }>(Timeline, { items });
    const rows = target.querySelectorAll('[data-slot="timeline-item"]');
    exports.api().focus(1);
    expect(document.activeElement).toBe(rows[1]);
    exports.api().focus("ordered");
    expect(document.activeElement).toBe(rows[0]);
  });

  it("capability(timeline.parts) composes host-placed events that keep the status contract", () => {
    const { target } = place(Harness, { kind: "timeline", options: { items } });
    const row = target.querySelector<HTMLElement>('[data-slot="timeline-item"]')!;
    expect(row.getAttribute("data-status")).toBe("active");
    expect(row.querySelector('[data-part="title"] strong')?.textContent).toBe("Out");
  });
});
