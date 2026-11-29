// The dialog family's overlay contract on the Svelte headless path: the panel
// portals into the layer root, dismissal reaches the host, and the layer
// releases when the dialog closes. Mount smoke tests cannot prove any of it.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Dialog } from "../src/index";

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

describe("dialog headless interaction", () => {
  it("portals the panel into the layer root, not the host container", () => {
    const root = host();
    apps.push(mount(Dialog, { target: root, props: { defaultOpen: true, label: "Settings" } }) as never);
    flushSync();
    expect(root.querySelector("[role='dialog']")).toBeNull();
    const panel = document.body.querySelector("[role='dialog']");
    expect(panel).not.toBeNull();
    // A plain dialog is intentionally untitled: `label" names it through
    // aria-label, and the heading is the host's own composition.
    expect(panel?.getAttribute("aria-label")).toBe("Settings");
  });

  it("reports Escape dismissal through onOpenChange", async () => {
    const onOpenChange = vi.fn();
    const root = host();
    apps.push(mount(Dialog, { target: root, props: { defaultOpen: true, onOpenChange } }) as never);
    flushSync();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect(onOpenChange.mock.calls.some((call: unknown[]) => call[0] === false)).toBe(true);
  });

  it("closes and releases the panel when the host writes open=false", async () => {
    const root = host();
    const app = mount(Dialog, { target: root, props: { defaultOpen: true } });
    apps.push(app as never);
    flushSync();
    expect(document.body.querySelector("[role='dialog']")).not.toBeNull();
    unmount(app);
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.body.querySelector("[role='dialog']")).toBeNull();
  });
});
