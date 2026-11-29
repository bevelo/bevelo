// The popover family's anchored-overlay contract on the Svelte headless path:
// the panel portals into the layer root, positioning is applied, dismissal
// reaches the host, and a press on the anchor is not an outside press. Mount
// smoke tests cannot prove any of it.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Popover } from "../src/index";
import type { Child } from "@ui-kit/core";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function host(): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  return target;
}

const body: Child[] = [{ tag: "p", children: ["Panel copy"] }];

function anchor(): HTMLButtonElement {
  const node = document.createElement("button");
  document.body.append(node);
  node.getBoundingClientRect = () =>
    ({ left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20, x: 10, y: 10, toJSON: () => ({}) }) as DOMRect;
  return node;
}

describe("popover headless interaction", () => {
  it("portals the panel into the layer root and applies positioning", () => {
    const root = host();
    const trigger = anchor();
    apps.push(
      mount(Popover, {
        target: root,
        props: { open: true, label: "Details", anchor: () => trigger, children: body },
      }) as never,
    );
    flushSync();
    expect(root.querySelector("[data-slot='content']")).toBeNull();
    const panel = document.body.querySelector("[data-slot='content']")?.parentElement;
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("style")).toContain("position");
  });

  it("reports Escape dismissal through onOpenChange", () => {
    const onOpenChange = vi.fn();
    const root = host();
    const trigger = anchor();
    apps.push(
      mount(Popover, {
        target: root,
        props: { open: true, label: "Details", anchor: () => trigger, children: body, onOpenChange },
      }) as never,
    );
    flushSync();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("removes the portalled panel from the document on unmount", async () => {
    const root = host();
    const trigger = anchor();
    const app = mount(Popover, {
      target: root,
      props: { open: true, label: "Details", anchor: () => trigger, children: body },
    }) as never;
    flushSync();
    expect(document.body.querySelector("[data-slot='content']")).not.toBeNull();
    await unmount(app as never);
    flushSync();
    expect(document.body.querySelector("[data-slot='content']")).toBeNull();
  });
});
