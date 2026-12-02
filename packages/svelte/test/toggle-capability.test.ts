// What the Svelte toggle offers beyond the primitive's options: icon content
// in the icon part, and toggles composed into a group by value.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Toggle from "../src/toggle.svelte";
import Harness from "./capability-parts-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  document.body.innerHTML = "";
});

function place(component: unknown, props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component as never, { target, props }) as Record<string, unknown>);
  flushSync();
  return target;
}

describe("svelte toggle capabilities", () => {
  it("capability(toggle.icon) renders icon content in the icon part, decorative beside a label", () => {
    const target = place(Toggle, { label: "Bold", icon: [{ tag: "svg", attrs: { class: "glyph" } }] });
    const icon = target.querySelector<HTMLElement>('[data-part="icon"]')!;
    expect(icon.querySelector("svg.glyph")).not.toBeNull();
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(target.textContent).toBe("Bold");
  });

  it("capability(toggle.group) composes host-placed toggles into a group by value", () => {
    const reports: string[][] = [];
    const target = place(Harness, {
      kind: "toggle-group",
      options: {
        items: [
          { value: "bold", label: "Bold" },
          { value: "italic", label: "Italic" },
        ],
        type: "multiple",
        label: "Format",
        onChange: (next: string[]) => reports.push(next),
      },
    });
    const toggles = [...target.querySelectorAll<HTMLElement>('[data-part="toggle"]')];
    toggles[1]!.click();
    flushSync();
    expect(toggles[1]!.getAttribute("aria-pressed")).toBe("true");
    expect(reports).toEqual([["italic"]]);
  });
});
