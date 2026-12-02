// What React's display components offer beyond their primitives, on the custom
// elements: root ids, custom fallbacks, the item's full swipe and swipe api and
// the sidebar api.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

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

afterEach(() => {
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
  flush();
  return row;
}

function swipeableItem(): HTMLElement & { api: { open(key: string, side?: string): void; close(): void; current(): unknown } } {
  const item = document.createElement("bevelo-item");
  item.title = "Ada";
  (item as unknown as { actionsEnd: unknown }).actionsEnd = [{ tag: "button", children: ["Delete"] }];
  document.body.append(item);
  flush();
  return item as never;
}

describe("web display capabilities", () => {
  it("capability(kbd.id) capability(label.id) capability(separator.id) capability(skeleton.id) keeps the host's id on the element", () => {
    document.body.innerHTML =
      '<bevelo-kbd id="k" label="K"></bevelo-kbd><bevelo-label id="l" label="Name"></bevelo-label>' +
      '<bevelo-separator id="s"></bevelo-separator><bevelo-skeleton id="sk"></bevelo-skeleton>';
    flush();
    expect(document.getElementById("k")?.tagName).toBe("BEVELO-KBD");
    expect(document.getElementById("k")?.textContent).toContain("K");
    expect(document.getElementById("l")?.tagName).toBe("BEVELO-LABEL");
    expect(document.getElementById("s")?.tagName).toBe("BEVELO-SEPARATOR");
    expect(document.getElementById("sk")?.tagName).toBe("BEVELO-SKELETON");
    expect(document.querySelectorAll("[id='k'], [id='l'], [id='s'], [id='sk']").length).toBe(4);
  });

  it("capability(image.fallback) shows the slot=fallback child when the picture fails", () => {
    document.body.innerHTML = '<bevelo-image src="x.png" alt="Ada" status="error"><b slot="fallback">No picture</b></bevelo-image>';
    flush();
    expect(document.querySelector("[data-part=fallback] b")?.textContent).toBe("No picture");
  });

  it("capability(avatar.parts) replaces the initials with the slot=fallback child", () => {
    document.body.innerHTML = '<bevelo-avatar src="ada.png" name="Ada Lovelace" status="error"><i slot="fallback">AL</i></bevelo-avatar>';
    flush();
    expect(document.querySelector("[data-part=initials] i")?.textContent).toBe("AL");
  });

  it("capability(item.fullSwipe) reports bevelo-full-swipe and closes the row when the listener calls preventDefault", async () => {
    const item = swipeableItem();
    const reports: unknown[] = [];
    item.addEventListener("bevelo-full-swipe", (event) => {
      reports.push((event as CustomEvent).detail);
      event.preventDefault();
    });
    const row = await fullSwipe(item);
    expect(reports).toEqual([["", "end"]]);
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
  });

  it("capability(item.fullSwipe) leaves the row open when no listener ran the action", async () => {
    const item = swipeableItem();
    const listener = vi.fn();
    item.addEventListener("bevelo-full-swipe", listener);
    const row = await fullSwipe(item);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(row.getAttribute("data-swipe-open")).toBe("end");
  });

  it("capability(item.controller) opens and closes the row's tray through the api property", async () => {
    const item = swipeableItem();
    item.api.open("", "end");
    await settle();
    expect(item.api.current()).toEqual({ key: "", side: "end" });
    expect(item.querySelector("[data-part=swipe-row]")?.getAttribute("data-swipe-open")).toBe("end");
    item.api.close();
    expect(item.api.current()).toBeNull();
  });

  it("capability(sidebar.controller) drives the shell through the api property and reports each change", () => {
    const sidebar = document.createElement("bevelo-sidebar") as HTMLElement & {
      api: { open(): void; close(): void; toggle(): void; isOpen(): boolean };
    };
    const changes: unknown[] = [];
    sidebar.addEventListener("bevelo-open-change", (event) => changes.push((event as CustomEvent).detail));
    document.body.append(sidebar);
    flush();
    expect(sidebar.api.isOpen()).toBe(true);
    sidebar.api.close();
    flush();
    expect(changes).toEqual([false]);
    expect(sidebar.querySelector("[data-part=sidebar]")?.getAttribute("data-state")).toBe("collapsed");
    sidebar.api.toggle();
    expect(changes).toEqual([false, true]);
  });
});
