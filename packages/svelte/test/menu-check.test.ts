// The menu's contract on the Svelte headless path: the tree renders when open,
// clicking an item reports it, a submenu item expands its panel, and Escape
// closes the menu. Mount smoke tests cannot prove any of it — a menu whose
// parts never render still mounts clean.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Menu } from "../src/index";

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

const items = [
  { id: "copy", label: "Copy" },
  { id: "paste", label: "Paste" },
  {
    id: "share",
    label: "Share",
    kind: "submenu" as const,
    children: [
      { id: "share-mail", label: "Mail" },
      { id: "share-link", label: "Copy link" },
    ],
  },
];

function click(node: Element): void {
  node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
}

describe("menu headless interaction", () => {
  it("renders the tree into the portalled panel when open", () => {
    const root = host();
    apps.push(mount(Menu, { target: root, props: { defaultOpen: true, items } }) as never);
    flushSync();
    expect(document.body.textContent).toContain("Copy");
    expect(document.body.textContent).toContain("Paste");
    expect(document.body.textContent).toContain("Share");
  });

  it("reports a click on an item through onSelect", () => {
    const onSelect = vi.fn();
    const root = host();
    apps.push(mount(Menu, { target: root, props: { defaultOpen: true, items, onSelect } }) as never);
    flushSync();
    const copy = [...document.querySelectorAll<HTMLElement>("[data-menu-label]")].find(
      (node) => node.textContent === "Copy",
    );
    expect(copy).not.toBeUndefined();
    click(copy?.closest("[data-part]") ?? (copy as Element));
    expect(onSelect).toHaveBeenCalledWith("copy");
  });

  it("expands a submenu when its item is invoked", () => {
    const root = host();
    apps.push(mount(Menu, { target: root, props: { defaultOpen: true, items } }) as never);
    flushSync();
    const share = [...document.querySelectorAll<HTMLElement>("[data-menu-label]")].find(
      (node) => node.textContent === "Share",
    );
    expect(share).not.toBeUndefined();
    click(share?.closest("[data-part]") ?? (share as Element));
    flushSync();
    expect(document.body.textContent).toContain("Mail");
  });

  it("closes on Escape", () => {
    const onOpenChange = vi.fn();
    const root = host();
    apps.push(mount(Menu, { target: root, props: { defaultOpen: true, items, onOpenChange } }) as never);
    flushSync();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(onOpenChange.mock.calls.some((call: unknown[]) => call[0] === false)).toBe(true);
  });
});
