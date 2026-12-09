// Composition proof: a host-rendered preview popup with no primitive. The
// behavior owns hover/focus intent, delay cancellation, controlled open state
// and description wiring; the host owns what the popup says and how it looks.

import { bindDismissals, createHoverPopup, positionElement } from "@bevelo/core";
import type { HoverPopupBinding, HoverPopupOptions } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventShim extends MouseEvent {
    constructor(type: string, init: MouseEventInit = {}) {
      super(type, init);
    }
  }
  (globalThis as Record<string, unknown>).PointerEvent = PointerEventShim;
}

function pointer(type: string, pointerType = "mouse"): PointerEvent {
  const event = new PointerEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
}

function focus(type: "focusin" | "focusout", relatedTarget: EventTarget | null = null): FocusEvent {
  const event = new FocusEvent(type, { bubbles: true, relatedTarget });
  if (event.relatedTarget !== relatedTarget) {
    Object.defineProperty(event, "relatedTarget", { value: relatedTarget });
  }
  return event;
}

function renderPopup(options: HoverPopupOptions = {}): {
  readonly anchor: HTMLButtonElement;
  readonly panel: HTMLElement;
  readonly behavior: HoverPopupBinding;
  readonly unbindPanel: () => void;
} {
  const anchor = document.createElement("button");
  anchor.textContent = "Preview";
  anchor.setAttribute("aria-describedby", "host-note");
  const panel = document.createElement("div");
  panel.textContent = "A larger preview";
  const inside = document.createElement("button");
  inside.textContent = "Open";
  panel.append(inside);
  document.body.append(anchor, panel);
  const behavior = createHoverPopup({ canHover: () => true, ...options });
  behavior.bindAnchor(anchor);
  const unbindPanel = behavior.bindPanel(panel);
  return { anchor, panel, behavior, unbindPanel };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("hover-popup composition", () => {
  it("binds host markup inertly and merges the generated description with host tokens", () => {
    const { anchor, panel, behavior } = renderPopup({ describesAnchor: true });

    expect(behavior.isOpen()).toBe(false);
    expect(anchor.getAttribute("data-state")).toBe("closed");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.id).not.toBe("");
    expect(anchor.getAttribute("aria-describedby")).toBe(`host-note ${panel.id}`);
  });

  it("hover opens after the delay and a quick leave cancels the pending open", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderPopup({ openDelay: 300, closeDelay: 150 });

    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(299);
    expect(behavior.isOpen()).toBe(false);
    anchor.dispatchEvent(pointer("pointerleave"));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(false);

    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(300);
    expect(behavior.isOpen()).toBe(true);
  });

  it("leaving the anchor starts close, re-entering the panel cancels it, and leaving the panel closes", () => {
    vi.useFakeTimers();
    const { anchor, panel, behavior } = renderPopup({ openDelay: 100, closeDelay: 150 });

    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(100);
    expect(behavior.isOpen()).toBe(true);

    anchor.dispatchEvent(pointer("pointerleave"));
    vi.advanceTimersByTime(50);
    panel.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(300);
    expect(behavior.isOpen()).toBe(true);
    expect(panel.hasAttribute("hidden")).toBe(false);

    panel.dispatchEvent(pointer("pointerleave"));
    vi.advanceTimersByTime(149);
    expect(behavior.isOpen()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(behavior.isOpen()).toBe(false);
    expect(panel.hasAttribute("hidden")).toBe(true);
  });

  it("the coarse-pointer gate blocks touch and mouse hover but not keyboard focus", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderPopup({ canHover: () => false, openDelay: 100 });

    anchor.dispatchEvent(pointer("pointerenter", "touch"));
    anchor.dispatchEvent(pointer("pointerenter", "mouse"));
    vi.advanceTimersByTime(200);
    expect(behavior.isOpen()).toBe(false);

    anchor.dispatchEvent(focus("focusin"));
    vi.advanceTimersByTime(100);
    expect(behavior.isOpen()).toBe(true);

    anchor.dispatchEvent(focus("focusout", document.body));
    vi.advanceTimersByTime(150);
    expect(behavior.isOpen()).toBe(false);
  });

  it("focus can move between anchor and panel without stale intent pinning the popup open", () => {
    vi.useFakeTimers();
    const { anchor, panel, behavior } = renderPopup({ openDelay: 50, closeDelay: 100 });
    const inside = panel.querySelector("button");
    if (inside === null) throw new Error("missing panel button");

    anchor.dispatchEvent(focus("focusin"));
    vi.advanceTimersByTime(50);
    expect(behavior.isOpen()).toBe(true);

    anchor.dispatchEvent(focus("focusout", inside));
    panel.dispatchEvent(focus("focusin"));
    vi.advanceTimersByTime(200);
    expect(behavior.isOpen()).toBe(true);

    panel.dispatchEvent(focus("focusout", anchor));
    anchor.dispatchEvent(focus("focusin"));
    vi.advanceTimersByTime(200);
    expect(behavior.isOpen()).toBe(true);

    anchor.dispatchEvent(focus("focusout", document.body));
    vi.advanceTimersByTime(99);
    expect(behavior.isOpen()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(behavior.isOpen()).toBe(false);
  });

  it("controlled open is reported by gesture but only the host's answer opens", () => {
    vi.useFakeTimers();
    let controlled = false;
    const reported: boolean[] = [];
    const { anchor, panel, behavior } = renderPopup({
      open: () => controlled,
      openDelay: 100,
      onOpenChange: (open) => reported.push(open),
    });

    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(100);
    expect(reported).toEqual([true]);
    expect(behavior.isOpen()).toBe(false);
    expect(panel.hasAttribute("hidden")).toBe(true);

    controlled = true;
    behavior.refresh();
    expect(behavior.isOpen()).toBe(true);
    expect(panel.hasAttribute("hidden")).toBe(false);
  });

  it("an imperative close does not immediately reopen while the pointer is already inside", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderPopup({ openDelay: 100 });

    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(100);
    expect(behavior.isOpen()).toBe(true);

    behavior.close();
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(false);

    anchor.dispatchEvent(pointer("pointerleave"));
    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(100);
    expect(behavior.isOpen()).toBe(true);
  });

  it("hiddenWhenClosed false leaves the host's panel mounted and visible while closed", () => {
    const { panel, behavior } = renderPopup({ hiddenWhenClosed: false });

    expect(behavior.isOpen()).toBe(false);
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.getAttribute("data-state")).toBe("closed");
  });

  it("composes with positioning and dismissal while the host owns mounting", () => {
    vi.useFakeTimers();
    const anchor = document.createElement("button");
    anchor.textContent = "Preview";
    document.body.append(anchor);

    let panel: HTMLElement | undefined;
    let unbindPanel: (() => void) | undefined;
    let position: ReturnType<typeof positionElement> | undefined;
    let releaseDismissals: (() => void) | undefined;
    const behavior = createHoverPopup({
      canHover: () => true,
      openDelay: 50,
      onOpenChange(open) {
        if (open) {
          panel = document.createElement("div");
          panel.textContent = "Preview body";
          document.body.append(panel);
          unbindPanel = behavior.bindPanel(panel);
          position = positionElement(anchor, panel, { placement: "bottom-start" });
          releaseDismissals = bindDismissals(panel, (reason) => {
            if (reason !== "escape-key") return false;
            behavior.close();
            return true;
          });
          return;
        }
        releaseDismissals?.();
        position?.destroy();
        unbindPanel?.();
        panel?.remove();
        panel = undefined;
      },
    });
    behavior.bindAnchor(anchor);

    expect(panel).toBeUndefined();
    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(50);

    expect(panel).toBeDefined();
    expect(panel?.hasAttribute("hidden")).toBe(false);
    expect(panel?.style.marginLeft).not.toBe("");
    expect(panel?.style.marginRight).not.toBe("");
    expect(panel?.getAttribute("data-placement")).toBe("bottom-start");

    const openPanel = panel;
    openPanel?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(behavior.isOpen()).toBe(false);
    expect(openPanel?.isConnected).toBe(false);
    expect(panel).toBeUndefined();
    behavior.dispose();
  });

  it("unbinding the panel removes only the behavior's description token", () => {
    const { anchor, panel, unbindPanel } = renderPopup({ describesAnchor: true });

    expect(anchor.getAttribute("aria-describedby")).toBe(`host-note ${panel.id}`);
    unbindPanel();
    expect(anchor.getAttribute("aria-describedby")).toBe("host-note");
  });

  it("dispose cancels pending time and removes future event ownership", () => {
    vi.useFakeTimers();
    const { anchor, behavior } = renderPopup({ openDelay: 100 });

    anchor.dispatchEvent(pointer("pointerenter"));
    behavior.dispose();
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(false);

    anchor.dispatchEvent(pointer("pointerenter"));
    vi.advanceTimersByTime(500);
    expect(behavior.isOpen()).toBe(false);
  });
});
