// The context-menu surface helpers as the framework-free DOM code they are:
// the point anchor, the attribute writer, and the gesture wiring.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { bindSurface, pointAnchor, writeSurface, POINT_ANCHOR_ATTRIBUTE } from "@bevelo/core/bindings/menu-panel";

// jsdom ships no PointerEvent; the gestures listen for it.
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

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll(`[${POINT_ANCHOR_ATTRIBUTE}]`)) node.remove();
});

describe("pointAnchor", () => {
  it("creates a zero-sized fixed marker in the layer root", () => {
    const marker = pointAnchor(document, null);
    expect(marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)).toBe(true);
    expect(marker.style.position).toBe("fixed");
    expect(marker.style.width).toBe("0px");
    expect(marker.isConnected).toBe(true);
  });

  it("reuses a connected marker it is handed", () => {
    const first = pointAnchor(document, null);
    const second = pointAnchor(document, first);
    expect(second).toBe(first);
  });

  it("replaces a marker that lacks the attribute", () => {
    const alien = document.createElement("div");
    const marker = pointAnchor(document, alien);
    expect(marker).not.toBe(alien);
  });
});

describe("writeSurface", () => {
  it("writes attributes and remembers the previous values", () => {
    const element = document.createElement("div");
    element.setAttribute("data-x", "original");
    const written = new Map<string, string | null>();
    writeSurface(element, written, { "data-x": "new", "data-y": "added" });
    expect(element.getAttribute("data-x")).toBe("new");
    expect(element.getAttribute("data-y")).toBe("added");
    expect(written.get("data-x")).toBe("original");
    expect(written.get("data-y")).toBeNull();
  });

  it("removes an attribute when the value is undefined", () => {
    const element = document.createElement("div");
    element.setAttribute("data-x", "original");
    const written = new Map<string, string | null>();
    writeSurface(element, written, { "data-x": undefined });
    expect(element.hasAttribute("data-x")).toBe(false);
  });

  it("remembers once even across repeated writes", () => {
    const element = document.createElement("div");
    element.setAttribute("data-x", "original");
    const written = new Map<string, string | null>();
    writeSurface(element, written, { "data-x": "one" });
    writeSurface(element, written, { "data-x": "two" });
    expect(written.get("data-x")).toBe("original");
  });
});

describe("bindSurface", () => {
  function setup() {
    const element = document.createElement("div");
    document.body.append(element);
    const opened: string[] = [];
    const action = {
      current: {
        openFromContext: () => {
          opened.push("open");
        },
      },
    };
    const anchorFor = (): HTMLElement => document.createElement("div");
    const written = new Map<string, string | null>();
    const unbind = bindSurface(element, action, anchorFor, written);
    return { element, opened, unbind };
  }

  it("opens from a right-click contextmenu event", () => {
    const { element, opened, unbind } = setup();
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 10, clientY: 20 });
    element.dispatchEvent(event);
    expect(opened).toEqual(["open"]);
    expect(event.defaultPrevented).toBe(true);
    unbind();
  });

  it("ignores an already-prevented contextmenu", () => {
    const { element, opened, unbind } = setup();
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    event.preventDefault();
    element.dispatchEvent(event);
    expect(opened).toEqual([]);
    unbind();
  });

  it("opens with the target as anchor for a keyboard menu key", () => {
    const { element, opened, unbind } = setup();
    // button !== 2 and no touch/pen pointer type means the keyboard menu key.
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 0 });
    element.dispatchEvent(event);
    expect(opened).toEqual(["open"]);
    unbind();
  });

  it("opens after a touch long-press", () => {
    vi.useFakeTimers();
    const { element, opened, unbind } = setup();
    element.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, pointerType: "touch", button: 0, isPrimary: true, clientX: 5, clientY: 5,
    }));
    vi.advanceTimersByTime(600);
    expect(opened).toEqual(["open"]);
    unbind();
    vi.useRealTimers();
  });

  it("cancels the long-press when the pointer moves past the slop", () => {
    vi.useFakeTimers();
    const { element, opened, unbind } = setup();
    element.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, pointerType: "touch", button: 0, isPrimary: true, clientX: 5, clientY: 5,
    }));
    element.dispatchEvent(new PointerEvent("pointermove", {
      bubbles: true, pointerType: "touch", clientX: 30, clientY: 5,
    }));
    vi.advanceTimersByTime(600);
    expect(opened).toEqual([]);
    unbind();
    vi.useRealTimers();
  });

  it("cancels the long-press when the pointer lifts early", () => {
    vi.useFakeTimers();
    const { element, opened, unbind } = setup();
    element.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, pointerType: "touch", button: 0, isPrimary: true, clientX: 5, clientY: 5,
    }));
    element.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" }));
    vi.advanceTimersByTime(600);
    expect(opened).toEqual([]);
    unbind();
    vi.useRealTimers();
  });

  it("ignores a non-touch pointerdown", () => {
    vi.useFakeTimers();
    const { element, opened, unbind } = setup();
    element.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, pointerType: "mouse", button: 0, isPrimary: true,
    }));
    vi.advanceTimersByTime(600);
    expect(opened).toEqual([]);
    unbind();
    vi.useRealTimers();
  });

  it("restores the written attributes and detaches on unbind", () => {
    const element = document.createElement("div");
    element.setAttribute("data-x", "original");
    document.body.append(element);
    const action = { current: { openFromContext: () => undefined } };
    const written = new Map<string, string | null>();
    writeSurface(element, written, { "data-x": "new" });
    const unbind = bindSurface(element, action, () => document.createElement("div"), written);
    unbind();
    expect(element.getAttribute("data-x")).toBe("original");
  });
});
