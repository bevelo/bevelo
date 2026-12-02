// What React's display components offer beyond their primitives, on Svelte:
// root ids, custom fallbacks, the item's full swipe and swipe api, the sidebar
// api and the single-element button.

import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { SwipeActions } from "@bevelo/core/interactions";
import type { PrimitiveSidebarApi } from "@bevelo/core/primitives/sidebar";
import Avatar from "../src/avatar.svelte";
import Button from "../src/button.svelte";
import Image from "../src/image.svelte";
import Item from "../src/item.svelte";
import Kbd from "../src/kbd.svelte";
import Label from "../src/label.svelte";
import Separator from "../src/separator.svelte";
import Sidebar from "../src/sidebar.svelte";
import Skeleton from "../src/skeleton.svelte";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}
if (typeof Element !== "undefined" && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

const apps: Array<Record<string, unknown>> = [];

function mountSvelte<E extends Record<string, unknown>>(
  Component: unknown,
  props: Record<string, unknown> = {},
): { target: HTMLDivElement; app: E } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Component as never, { target, props }) as E;
  apps.push(app);
  flushSync();
  return { target, app };
}

afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  document.body.innerHTML = "";
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function width(element: Element, value: number): void {
  element.getBoundingClientRect = () =>
    ({ width: value, height: 40, top: 0, left: 0, right: value, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

/** Drags the row's content most of the way across, past the full-swipe threshold. */
async function fullSwipe(root: Element): Promise<HTMLElement> {
  const row = root.querySelector<HTMLElement>("[data-part=swipe-row]")!;
  width(row, 200);
  width(row.querySelector("[data-part=swipe-actions]")!, 80);
  await settle();
  const pointer = (target: EventTarget, type: string, clientX: number): void => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 10, pointerId: 1, pointerType: "touch", isPrimary: true }),
    );
  };
  pointer(row.querySelector("[data-part=swipe-content]")!, "pointerdown", 300);
  pointer(document.body, "pointermove", 100);
  pointer(document.body, "pointerup", 100);
  await settle();
  flushSync();
  return row;
}

const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));
const actions = [{ tag: "button", children: ["Delete"] }];

describe("Svelte display capabilities", () => {
  it("capability(kbd.id) capability(label.id) capability(separator.id) capability(skeleton.id) puts the host's id on the root", () => {
    expect(mountSvelte(Kbd, { id: "k", keys: ["Ctrl", "K"] }).target.querySelector("#k")?.getAttribute("data-slot")).toBe("kbd");
    expect(mountSvelte(Label, { id: "l", label: "Name" }).target.querySelector("#l")?.tagName).toBe("LABEL");
    expect(mountSvelte(Separator, { id: "s" }).target.querySelector("#s")?.getAttribute("data-slot")).toBe("separator");
    expect(mountSvelte(Skeleton, { id: "sk" }).target.querySelector("#sk")?.getAttribute("data-slot")).toBe("skeleton");
  });

  it("capability(image.fallback) shows the host's fallback when the picture fails", () => {
    const { target } = mountSvelte(Image, { src: "x.png", alt: "Ada", status: "error", fallback: snippet("<b>No picture</b>") });
    expect(target.querySelector("[data-part=fallback] b")?.textContent).toBe("No picture");
  });

  it("capability(avatar.parts) replaces the initials with the fallback snippet", () => {
    const { target } = mountSvelte(Avatar, { src: "ada.png", name: "Ada Lovelace", status: "error", fallback: snippet("<i>AL</i>") });
    expect(target.querySelector("[data-part=initials] i")?.textContent).toBe("AL");
  });

  it("capability(item.fullSwipe) runs onFullSwipe and closes the row when it reports the action ran", async () => {
    const onFullSwipe = vi.fn(() => true);
    const { target } = mountSvelte(Item, { title: "Ada", actionsEnd: actions, onFullSwipe });
    const row = await fullSwipe(target);
    expect(onFullSwipe).toHaveBeenCalledWith("", "end", expect.anything());
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
  });

  it("capability(item.controller) opens and closes the row's tray through api()", async () => {
    const { target, app } = mountSvelte<{ api(): SwipeActions["api"] }>(Item, { title: "Ada", actionsEnd: actions });
    await settle();
    const api = app.api();
    api.open("", "end");
    await settle();
    expect(api.current()).toEqual({ key: "", side: "end" });
    expect(target.querySelector("[data-part=swipe-row]")?.getAttribute("data-swipe-open")).toBe("end");
    api.close();
    expect(api.current()).toBeNull();
  });

  it("capability(sidebar.controller) drives the shell through api() and reports each change", () => {
    const onOpenChange = vi.fn();
    const { target, app } = mountSvelte<{ api(): PrimitiveSidebarApi }>(Sidebar, { onOpenChange });
    const api = app.api();
    expect(api.isOpen()).toBe(true);
    api.close();
    flushSync();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(target.querySelector("[data-part=sidebar]")?.getAttribute("data-state")).toBe("collapsed");
    api.toggle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("capability(button.inline) renders one element with no content slot", () => {
    const onClick = vi.fn();
    const { target } = mountSvelte(Button, { label: "Save", contentSlot: false, onClick });
    const button = target.querySelector("button")!;
    expect(button.querySelector("[data-slot]")).toBeNull();
    expect(button.textContent?.trim()).toBe("Save");
    const slotted = mountSvelte(Button, { contentSlot: false, children: snippet("<em>Go</em>") }).target;
    expect(slotted.querySelector("button > em")?.textContent).toBe("Go");
    button.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
