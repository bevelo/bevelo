// What the Svelte accordion offers beyond the primitive's options: the
// instance's `api()` and composition over the parts surface.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { AccordionItem } from "@bevelo/core";
import Accordion from "../src/accordion.svelte";
import type { AccordionApi } from "../src/accordion.svelte";
import Harness from "./capability-parts-harness.svelte";

const items: AccordionItem[] = [
  { value: "a", label: "A", content: ["Body A"] },
  { value: "b", label: "B" },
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

describe("svelte accordion capabilities", () => {
  it("capability(accordion.controller) opens, closes and opens every item through api()", () => {
    const reports: string[][] = [];
    const { target, exports } = place<{ api(): AccordionApi }>(Accordion, {
      items,
      type: "multiple",
      onChange: (next: string[]) => reports.push(next),
    });
    const api = exports.api();
    const expanded = () =>
      [...target.querySelectorAll('[data-part="trigger"]')].map((el) => el.getAttribute("aria-expanded"));
    api.open("a");
    flushSync();
    expect(expanded()).toEqual(["true", "false"]);
    api.openAll();
    flushSync();
    expect(expanded()).toEqual(["true", "true"]);
    api.close("a");
    flushSync();
    api.closeAll();
    flushSync();
    expect(expanded()).toEqual(["false", "false"]);
    expect(reports).toEqual([["a"], ["a", "b"], ["b"], []]);
  });

  it("capability(accordion.parts) composes host-placed rows that keep the disclosure contract", () => {
    const { target } = place(Harness, { kind: "accordion", options: { items } });
    const trigger = target.querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.querySelector("em")?.textContent).toBe("Rich A");
    trigger.click();
    flushSync();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const panel = target.querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.textContent).toBe("Composed body");
    expect(panel.getAttribute("aria-labelledby")).toBe(trigger.id);
  });
});
