// What React's display components offer beyond their primitives, on Solid:
// root ids, custom fallbacks, the item's full swipe and swipe controller, the
// sidebar controller and the single-element button.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Avatar, AvatarFallback, AvatarImage } from "../src/avatar";
import { Button } from "../src/button";
import { Image } from "../src/image";
import { Item, createItemController } from "../src/item";
import { Kbd } from "../src/kbd";
import { Label } from "../src/label";
import { Separator } from "../src/separator";
import { Sidebar, createSidebarController } from "../src/sidebar";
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

let dispose: (() => void) | undefined;

function view(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function width(element: Element, value: number): void {
  element.getBoundingClientRect = () =>
    ({ width: value, height: 40, top: 0, left: 0, right: value, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

/** Drags the row's content most of the way across, past the full-swipe threshold. */
async function fullSwipe(root: HTMLElement): Promise<HTMLElement> {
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

describe("Solid display capabilities", () => {
  it("capability(kbd.id) capability(label.id) capability(separator.id) capability(skeleton.id) puts the host's id on the root", () => {
    const root = view(() => (
      <>
        <Kbd id="k" keys={["Ctrl", "K"]} />
        <Label id="l" label="Name" />
        <Separator id="s" />
        <Skeleton id="sk" />
      </>
    ));
    expect(root.querySelector("#k")?.getAttribute("data-slot")).toBe("kbd");
    expect(root.querySelector("#l")?.tagName).toBe("LABEL");
    expect(root.querySelector("#s")?.getAttribute("data-slot")).toBe("separator");
    expect(root.querySelector("#sk")?.getAttribute("data-slot")).toBe("skeleton");
  });

  it("capability(image.fallback) shows the host's fallback when the picture fails", () => {
    const root = view(() => <Image src="x.png" alt="Ada" status="error" fallback={<b>No picture</b>} />);
    expect(root.querySelector("[data-part=fallback] b")?.textContent).toBe("No picture");
  });

  it("capability(avatar.parts) composes the image and a custom fallback", () => {
    const root = view(() => (
      <Avatar name="Ada Lovelace" status="error">
        <AvatarImage src="ada.png" alt="Ada" class="pic" />
        <AvatarFallback>
          <i>AL</i>
        </AvatarFallback>
      </Avatar>
    ));
    expect(root.querySelector("img")?.getAttribute("src")).toBe("ada.png");
    expect(root.querySelector("img")?.className).toBe("pic");
    expect(root.querySelector("[data-part=initials] i")?.textContent).toBe("AL");
  });

  it("capability(item.fullSwipe) runs onFullSwipe and closes the row when it reports the action ran", async () => {
    const onFullSwipe = vi.fn(() => true);
    const root = view(() => (
      <Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} onFullSwipe={onFullSwipe} />
    ));
    const row = await fullSwipe(root);
    expect(onFullSwipe).toHaveBeenCalledWith("", "end", expect.anything());
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
  });

  it("capability(item.controller) opens and closes the row's tray from outside", async () => {
    const controller = createItemController();
    const root = view(() => (
      <Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} controller={controller} />
    ));
    await settle();
    controller.open("", "end");
    await settle();
    expect(controller.current()).toEqual({ key: "", side: "end" });
    expect(root.querySelector("[data-part=swipe-row]")?.getAttribute("data-swipe-open")).toBe("end");
    controller.close();
    expect(controller.current()).toBeNull();
  });

  it("capability(sidebar.controller) drives the shell from outside and reports each change", async () => {
    const controller = createSidebarController();
    const onOpenChange = vi.fn();
    const root = view(() => <Sidebar controller={controller} onOpenChange={onOpenChange}>Links</Sidebar>);
    await settle();
    expect(controller.isOpen()).toBe(true);
    controller.close();
    await settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(root.querySelector("[data-part=sidebar]")?.getAttribute("data-state")).toBe("collapsed");
    controller.toggle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("capability(button.inline) renders one element with no content slot", () => {
    const onClick = vi.fn();
    const root = view(() => <Button label="Save" contentSlot={false} onClick={onClick} />);
    const button = root.querySelector("button")!;
    expect(button.querySelector("[data-slot]")).toBeNull();
    expect(button.textContent).toBe("Save");
    button.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
