import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { drawer } from "../src/components/drawer";
import type { DrawerSide } from "../src/components/drawer";
import { flush } from "../src/signal";
import { layerRoot, layers, setInertOuter, setLayerRoot } from "../src/platform";

type Instance = ReturnType<typeof drawer>;

const instances: Instance[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  setInertOuter(false);
  setLayerRoot(undefined);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  document.body.style.paddingRight = "";
});

function mount(options: Parameters<typeof drawer>[0] = {}): Instance {
  // The component's root is portalled into the layer root at creation; the
  // host must not re-parent it (render.ts documents this for portalled roots).
  const instance = drawer(options);
  instances.push(instance);
  return instance;
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

function key(target: EventTarget, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function pointer(target: EventTarget): PointerEvent {
  const event = new PointerEvent("pointerdown", {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
  });
  target.dispatchEvent(event);
  return event;
}

const SIDES: DrawerSide[] = ["top", "right", "bottom", "left"];

describe("drawer geometry", () => {
  it("anchors to the right edge by default", () => {
    mount({ defaultOpen: true });
    flush();
    expect(panel()?.getAttribute("data-side")).toBe("right");
    expect(panel()?.getAttribute("role")).toBe("dialog");
    const title = panel()?.querySelector<HTMLElement>('[data-part="title"]');
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("Drawer");
    expect(panel()?.getAttribute("aria-labelledby")).toBe(title?.id);
    expect(panel()?.getAttribute("aria-modal")).toBe("true");
  });

  it("writes the side the host asks for", () => {
    for (const side of SIDES) {
      const instance = mount({ defaultOpen: true, side });
      flush();
      expect(panel()?.getAttribute("data-side")).toBe(side);
      instance.dispose();
      instances.length = 0;
      layerRoot().replaceChildren();
      setInertOuter(false);
    }
  });

  it("writes an inline width on a horizontal drawer", () => {
    mount({ defaultOpen: true, side: "right", size: 320 });
    flush();
    expect(panel()?.style.width).toBe("320px");
    expect(panel()?.style.height).toBe("");
  });

  it("writes an inline height on a vertical drawer", () => {
    mount({ defaultOpen: true, side: "bottom", size: 240 });
    flush();
    expect(panel()?.style.height).toBe("240px");
    expect(panel()?.style.width).toBe("");
  });

  it("exposes the panel as the root element, carrying its side", () => {
    const instance = mount({ defaultOpen: true, side: "left" });
    flush();
    expect(instance.element).toBe(panel());
    expect(instance.element.getAttribute("data-side")).toBe("left");
  });

  it("leaves the dimension to the stylesheet when size is 0", () => {
    mount({ defaultOpen: true, size: 0 });
    flush();
    expect(panel()?.getAttribute("style")).toBeNull();
    expect(panel()?.getAttribute("data-size")).toBe("0");
  });

  it("updates the side and size from props while open", () => {
    const instance = mount({ defaultOpen: true, side: "right", size: 300 });
    flush();
    instance.update({ defaultOpen: true, side: "left", size: 400 });
    flush();
    expect(panel()?.getAttribute("data-side")).toBe("left");
    expect(panel()?.style.width).toBe("400px");
  });
});

describe("drawer behaviour", () => {
  it("pushes a modal layer with a backdrop on open", () => {
    const app = document.createElement("div");
    document.body.append(app);
    const instance = mount();
    flush();
    expect(layers()).toHaveLength(0);
    instance.api.open();
    flush();
    expect(layers()).toContain(panel());
    expect(app.hasAttribute("inert")).toBe(true);
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.querySelector("[data-dialog-backdrop]")).not.toBeNull();
  });

  it("closes on Escape", () => {
    mount({ defaultOpen: true });
    flush();
    const event = key(document, "Escape");
    flush();
    expect(event.defaultPrevented).toBe(true);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(layers()).toHaveLength(0);
  });

  it("closes on an outside press", () => {
    mount({ defaultOpen: true });
    flush();
    const outside = document.createElement("div");
    document.body.append(outside);
    pointer(outside);
    flush();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("defers Escape when not dismissible", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, dismissible: false, onOpenChange });
    flush();
    const event = key(document, "Escape");
    flush();
    expect(event.defaultPrevented).toBe(false);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("focuses the first control when it opens and gives focus back on close", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const instance = mount({
      children: [{ tag: "button", attrs: { type: "button" }, children: ["Action"] }],
    });
    flush();
    instance.api.open();
    flush();
    // The grabber is first in the panel but is not a tab stop, so the first
    // control a drawer opens onto is the host's own action.
    expect(document.activeElement).toBe(panel()?.querySelector("button:not([data-part])"));
    instance.api.close();
    flush();
    expect(document.activeElement).toBe(opener);
  });

  it("can be non-modal, with no backdrop and no page lock", () => {
    const app = document.createElement("div");
    document.body.append(app);
    mount({ defaultOpen: true, modal: false });
    flush();
    expect(document.querySelector("[data-dialog-backdrop]")).toBeNull();
    expect(app.hasAttribute("inert")).toBe(false);
    expect(panel()?.hasAttribute("aria-modal")).toBe(false);
  });

  it("toggles through the api and reports the change", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    flush();
    instance.api.toggle();
    flush();
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, "imperative");
    instance.api.toggle();
    flush();
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "imperative");
  });
});

describe("drawer swipe to dismiss", () => {
  // A right drawer is 320px wide at x = 0 in a real layout; the tests only need a
  // consistent origin, because the gesture reads pointer coordinates, not rects.
  const ORIGIN = { x: 300, y: 100 };

  function requirePanel(): HTMLElement {
    const element = panel();
    if (element === null) {
      throw new Error("the drawer rendered no panel");
    }
    return element;
  }

  /**
   * jsdom has no timestamp option on events, so the host's time is pinned after
   * construction: the recogniser reads `event.timeStamp`, and a test has to be
   * able to say how long a press was held and how fast it was released.
   */
  function pointerAt(
    type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
    at: { x: number; y: number },
    time: number,
    pointerId = 1,
  ): PointerEvent {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId,
      clientX: at.x,
      clientY: at.y,
    });
    Object.defineProperty(event, "timeStamp", { value: time });
    return event;
  }

  function pressAt(at = ORIGIN, time = 0, pointerId = 1): void {
    requirePanel().dispatchEvent(pointerAt("pointerdown", at, time, pointerId));
  }

  function moveTo(at: { x: number; y: number }, time: number, pointerId = 1): void {
    requirePanel().dispatchEvent(pointerAt("pointermove", at, time, pointerId));
  }

  function releaseAt(at: { x: number; y: number }, time: number, pointerId = 1): void {
    requirePanel().dispatchEvent(pointerAt("pointerup", at, time, pointerId));
  }

  function cancelAt(at: { x: number; y: number }, time: number, pointerId = 1): void {
    requirePanel().dispatchEvent(pointerAt("pointercancel", at, time, pointerId));
  }

  /** A press, three moves and a release; the release time is the duration. */
  function dragPanel(
    from: { x: number; y: number },
    to: { x: number; y: number },
    durationMs = 400,
  ): void {
    pressAt(from, 0);
    for (let step = 1; step < 4; step += 1) {
      moveTo(
        {
          x: from.x + ((to.x - from.x) * step) / 4,
          y: from.y + ((to.y - from.y) * step) / 4,
        },
        (durationMs * step) / 4,
      );
    }
    releaseAt(to, durationMs);
    flush();
  }

  it("follows the pointer with an inline transform toward the edge", () => {
    mount({ defaultOpen: true, side: "right", reducedMotion: false });
    flush();
    const element = requirePanel();
    pressAt(ORIGIN, 0);
    moveTo({ x: ORIGIN.x + 60, y: ORIGIN.y + 12 }, 100);
    // Only the pointer's travel on the dismiss axis moves the panel, and it is a
    // direct DOM write: no flush, because a move must not rebuild the tree.
    expect(element.style.transform).toBe("translate(60px, 0px)");
    expect(element.getAttribute("data-state")).toBe("open");
  });

  it("clamps a drag away from the edge at zero", () => {
    mount({ defaultOpen: true, side: "right", reducedMotion: false });
    flush();
    const element = requirePanel();
    pressAt(ORIGIN, 0);
    moveTo({ x: ORIGIN.x - 120, y: ORIGIN.y }, 200);
    expect(element.style.transform).toBe("");
    releaseAt({ x: ORIGIN.x - 120, y: ORIGIN.y }, 400);
    flush();
    expect(element.getAttribute("data-state")).toBe("open");
  });

  it("dismisses with reason swipe when dragged past the threshold", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", reducedMotion: false, onOpenChange });
    flush();
    dragPanel(ORIGIN, { x: ORIGIN.x + 120, y: ORIGIN.y }, 400);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "swipe");
    expect(requirePanel().getAttribute("data-state")).toBe("closed");
    expect(layers()).toHaveLength(0);
    expect(requirePanel().style.transform).toBe("");
  });

  it("snaps back and stays open on a short drag", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", reducedMotion: false, onOpenChange });
    flush();
    const element = requirePanel();
    dragPanel(ORIGIN, { x: ORIGIN.x + 40, y: ORIGIN.y }, 400);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(element.getAttribute("data-state")).toBe("open");
    expect(element.style.transform).toBe("");
  });

  it("dismisses at exactly the threshold", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", reducedMotion: false, onOpenChange });
    flush();
    dragPanel(ORIGIN, { x: ORIGIN.x + 96, y: ORIGIN.y }, 1000);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "swipe");
    expect(requirePanel().getAttribute("data-state")).toBe("closed");
  });

  it("dismisses on a fast fling under the distance threshold", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", reducedMotion: false, onOpenChange });
    flush();
    // 30px in 20ms is 1.5px/ms: a swipe by velocity, well under the 96px rule.
    dragPanel(ORIGIN, { x: ORIGIN.x + 30, y: ORIGIN.y }, 20);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "swipe");
    expect(requirePanel().getAttribute("data-state")).toBe("closed");
  });

  it("ignores a fast drag away from the edge", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", reducedMotion: false, onOpenChange });
    flush();
    dragPanel(ORIGIN, { x: ORIGIN.x - 100, y: ORIGIN.y }, 20);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(requirePanel().getAttribute("data-state")).toBe("open");
  });

  it("honours a custom dismissThreshold", () => {
    const onOpenChange = vi.fn();
    mount({
      defaultOpen: true,
      side: "right",
      reducedMotion: false,
      dismissThreshold: 200,
      onOpenChange,
    });
    flush();
    dragPanel(ORIGIN, { x: ORIGIN.x + 150, y: ORIGIN.y }, 1000);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(requirePanel().getAttribute("data-state")).toBe("open");
  });

  it("ignores the drag when swipeToDismiss is false", () => {
    const onOpenChange = vi.fn();
    mount({
      defaultOpen: true,
      side: "right",
      reducedMotion: false,
      swipeToDismiss: false,
      onOpenChange,
    });
    flush();
    const element = requirePanel();
    pressAt(ORIGIN, 0);
    moveTo({ x: ORIGIN.x + 60, y: ORIGIN.y }, 100);
    expect(element.style.transform).toBe("");
    dragPanel(ORIGIN, { x: ORIGIN.x + 200, y: ORIGIN.y }, 400);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(element.getAttribute("data-state")).toBe("open");
  });

  it("ignores the drag when not dismissible", () => {
    const onOpenChange = vi.fn();
    mount({
      defaultOpen: true,
      side: "right",
      reducedMotion: false,
      dismissible: false,
      onOpenChange,
    });
    flush();
    const element = requirePanel();
    pressAt(ORIGIN, 0);
    moveTo({ x: ORIGIN.x + 60, y: ORIGIN.y }, 100);
    expect(element.style.transform).toBe("");
    dragPanel(ORIGIN, { x: ORIGIN.x + 200, y: ORIGIN.y }, 400);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(element.getAttribute("data-state")).toBe("open");
  });

  it("drags a bottom drawer down and follows on the vertical axis", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "bottom", reducedMotion: false, onOpenChange });
    flush();
    const element = requirePanel();
    pressAt({ x: 100, y: 40 }, 0);
    moveTo({ x: 100, y: 120 }, 100);
    expect(element.style.transform).toBe("translate(0px, 80px)");
    releaseAt({ x: 100, y: 200 }, 400);
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "swipe");
    expect(element.getAttribute("data-state")).toBe("closed");
  });

  it("drags a left drawer left", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "left", reducedMotion: false, onOpenChange });
    flush();
    const element = requirePanel();
    pressAt(ORIGIN, 0);
    moveTo({ x: ORIGIN.x - 60, y: ORIGIN.y }, 100);
    // A left drawer travels left, so the transform is negative on x.
    expect(element.style.transform).toBe("translate(-60px, 0px)");
    releaseAt({ x: ORIGIN.x - 120, y: ORIGIN.y }, 400);
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "swipe");
    expect(element.getAttribute("data-state")).toBe("closed");
  });

  it("drags a top drawer up", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "top", reducedMotion: false, onOpenChange });
    flush();
    dragPanel({ x: 100, y: 200 }, { x: 100, y: 60 }, 400);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "swipe");
    expect(requirePanel().getAttribute("data-state")).toBe("closed");
  });

  it("clears the transform on cancel without dismissing", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", reducedMotion: false, onOpenChange });
    flush();
    const element = requirePanel();
    pressAt(ORIGIN, 0);
    moveTo({ x: ORIGIN.x + 60, y: ORIGIN.y }, 100);
    expect(element.style.transform).toBe("translate(60px, 0px)");
    cancelAt({ x: ORIGIN.x + 60, y: ORIGIN.y }, 120);
    expect(element.style.transform).toBe("");
    flush();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(element.getAttribute("data-state")).toBe("open");
  });

  it("does not follow the pointer under reduced motion but still dismisses", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", reducedMotion: true, onOpenChange });
    flush();
    const element = requirePanel();
    pressAt(ORIGIN, 0);
    moveTo({ x: ORIGIN.x + 60, y: ORIGIN.y }, 100);
    expect(element.style.transform).toBe("");
    moveTo({ x: ORIGIN.x + 130, y: ORIGIN.y }, 300);
    expect(element.style.transform).toBe("");
    releaseAt({ x: ORIGIN.x + 130, y: ORIGIN.y }, 400);
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "swipe");
    expect(element.getAttribute("data-state")).toBe("closed");
    expect(element.style.transform).toBe("");
  });
});