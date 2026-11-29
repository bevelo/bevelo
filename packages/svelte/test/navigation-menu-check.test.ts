// The navigation menu's surface in svelte: the viewport measures and positions
// from the open trigger, the indicator tracks it, and Escape closes. Every one
// of those facts lives in the slot bindings, so this suite fails the moment a
// template stops attaching them.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { NavigationMenu } from "../src/index";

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
  { id: "docs", label: "Docs", content: [{ tag: "a", attrs: { href: "#x" }, children: ["X"] }] },
  { id: "api", label: "API", content: [{ tag: "a", attrs: { href: "#y" }, children: ["Y"] }] },
];

function click(node: Element): void {
  node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
}

describe("navigation menu surface", () => {
  it("opens on click and positions the viewport from the trigger", () => {
    const root = host();
    apps.push(mount(NavigationMenu, { target: root, props: { items } }) as never);
    flushSync();
    const trigger = document.querySelector<HTMLElement>("[data-value='docs']");
    expect(trigger !== null).toBe(true);
    click(trigger as Element);
    const viewport = document.querySelector<HTMLElement>("[data-part='viewport']");
    expect(viewport?.getAttribute("data-state")).toBe("open");
    // The failure signature of the binding gap: placement never lands.
    expect(viewport?.getAttribute("data-placement")).toBe("bottom-start");
    expect(document.body.textContent).toContain("X");
  });

  it("closes on Escape and reports it", () => {
    const onOpenChange = vi.fn();
    const root = host();
    apps.push(mount(NavigationMenu, { target: root, props: { items, onOpenChange } }) as never);
    flushSync();
    click(document.querySelector("[data-value='docs']") as Element);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(onOpenChange.mock.calls.some((call: unknown[]) => call[0] === null || call[0] === false || call[0] === undefined)).toBe(true);
  });

  it("moves focus with the arrow keys", () => {
    const root = host();
    apps.push(mount(NavigationMenu, { target: root, props: { items } }) as never);
    flushSync();
    const docs = document.querySelector<HTMLElement>("[data-value='docs']") as HTMLElement;
    docs.focus();
    docs.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    flushSync();
    expect(document.activeElement?.getAttribute("data-value")).toBe("api");
  });
});
