// What React's display components offer beyond their primitives, on Vue: root
// ids, custom fallbacks, the item's full swipe and swipe api, the sidebar api
// and the single-element button.

import { mount } from "@vue/test-utils";
import type { VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { h, nextTick } from "vue";
import type { SwipeActions } from "@bevelo/core/interactions";
import type { PrimitiveSidebarApi } from "@bevelo/core/primitives/sidebar";
import { Avatar } from "../src/avatar";
import { Button } from "../src/button";
import { Image } from "../src/image";
import { Item } from "../src/item";
import { Kbd } from "../src/kbd";
import { Label } from "../src/label";
import { Separator } from "../src/separator";
import { Sidebar } from "../src/sidebar";
import { Skeleton } from "../src/skeleton";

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

const wrappers: VueWrapper[] = [];

function attach<W extends VueWrapper>(wrapper: W): W {
  wrappers.push(wrapper);
  return wrapper;
}

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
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
  return row;
}

const actions = [{ tag: "button", children: ["Delete"] }];

describe("Vue display capabilities", () => {
  it("capability(kbd.id) capability(label.id) capability(separator.id) capability(skeleton.id) puts the host's id on the root", () => {
    expect(attach(mount(Kbd, { props: { keys: ["Ctrl", "K"] }, attrs: { id: "k" } })).find("#k").attributes("data-slot")).toBe("kbd");
    expect(attach(mount(Label, { props: { label: "Name" }, attrs: { id: "l" } })).find("#l").element.tagName).toBe("LABEL");
    expect(attach(mount(Separator, { attrs: { id: "s" } })).find("#s").attributes("data-slot")).toBe("separator");
    expect(attach(mount(Skeleton, { attrs: { id: "sk" } })).find("#sk").attributes("data-slot")).toBe("skeleton");
  });

  it("capability(image.fallback) shows the host's fallback when the picture fails", () => {
    const wrapper = attach(
      mount(Image, { props: { src: "x.png", alt: "Ada", status: "error" }, slots: { fallback: () => h("b", "No picture") } }),
    );
    expect(wrapper.find("[data-part=fallback] b").text()).toBe("No picture");
  });

  it("capability(avatar.parts) replaces the initials with the fallback slot", () => {
    const wrapper = attach(
      mount(Avatar, { props: { src: "ada.png", name: "Ada Lovelace", status: "error" }, slots: { fallback: () => h("i", "AL") } }),
    );
    expect(wrapper.find("[data-part=initials] i").text()).toBe("AL");
  });

  it("capability(item.fullSwipe) runs onFullSwipe and closes the row when it reports the action ran", async () => {
    const onFullSwipe = vi.fn(() => true);
    const wrapper = attach(
      mount(Item, { props: { title: "Ada", actionsEnd: actions, onFullSwipe }, attachTo: document.body }),
    );
    await nextTick();
    const row = await fullSwipe(wrapper.element);
    expect(onFullSwipe).toHaveBeenCalledWith("", "end", expect.anything());
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
  });

  it("capability(item.controller) opens and closes the row's tray through the exposed api", async () => {
    const wrapper = attach(mount(Item, { props: { title: "Ada", actionsEnd: actions }, attachTo: document.body }));
    await nextTick();
    const api = (wrapper.vm as unknown as { api: SwipeActions["api"] }).api;
    api.open("", "end");
    await settle();
    expect(api.current()).toEqual({ key: "", side: "end" });
    expect(wrapper.find("[data-part=swipe-row]").attributes("data-swipe-open")).toBe("end");
    api.close();
    expect(api.current()).toBeNull();
  });

  it("capability(sidebar.controller) drives the shell through the exposed api and reports each change", async () => {
    const onOpenChange = vi.fn();
    const wrapper = attach(mount(Sidebar, { props: { onOpenChange }, slots: { default: () => "Links" } }));
    const api = (wrapper.vm as unknown as { api: PrimitiveSidebarApi }).api;
    expect(api.isOpen()).toBe(true);
    api.close();
    await nextTick();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(wrapper.find("[data-part=sidebar]").attributes("data-state")).toBe("collapsed");
    api.toggle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("capability(button.inline) renders one element with no content slot", async () => {
    const onClick = vi.fn();
    const wrapper = attach(mount(Button, { props: { label: "Save", contentSlot: false, onClick } }));
    expect(wrapper.element.querySelector("[data-slot]")).toBeNull();
    expect(wrapper.text()).toBe("Save");
    const slotted = attach(mount(Button, { props: { contentSlot: false }, slots: { default: () => h("em", "Go") } }));
    expect(slotted.element.tagName).toBe("BUTTON");
    expect(slotted.find("button > em").text()).toBe("Go");
    await wrapper.trigger("click");
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
