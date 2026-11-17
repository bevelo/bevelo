// The sheet, proven where the behaviour is: on the component, not through an
// adapter.
//
// A sheet is two things at once: the dialog family's panel (layer, focus trap,
// inertness, Escape, focus hand-back) and the popups foundation's geometry
// (detents, the drag's rubber band, the release and the scroll hand-off). The
// tests here drive the gestures the component owns and check the family facts it
// reuses, because a sheet that re-implemented either half would pass one set and
// fail the other. The React suite (packages/react/test/sheet.test.tsx) proves the
// same behaviour through the adapter; this one proves it is the component's.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sheet } from "../src/components/sheet";
import type { SheetDismissReason } from "../src/components/sheet";
import { flush } from "../src/signal";
import { layerRoot, layers, setInertOuter, setLayerRoot } from "../src/platform";

type Instance = ReturnType<typeof sheet>;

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

function mount(options: Parameters<typeof sheet>[0] = {}): Instance {
  // The panel is portalled into the layer root at creation; the host must not
  // re-parent it (render.ts documents this for portalled roots).
  const instance = sheet(options);
  instances.push(instance);
  return instance;
}

function panel(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[data-slot="sheet-content"]');
  if (found === null) {
    throw new Error("no sheet panel");
  }
  return found;
}

function grabber(): HTMLElement {
  const found = panel().querySelector<HTMLElement>('[data-slot="sheet-grabber"]');
  if (found === null) {
    throw new Error("no grabber");
  }
  return found;
}

function body(): HTMLElement {
  const found = panel().querySelector<HTMLElement>('[data-part="body"]');
  if (found === null) {
    throw new Error("no body");
  }
  return found;
}

/** jsdom has no timestamp option on events: the host's time is pinned after
 * construction, and the gesture reads event.timeStamp for its velocity. */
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
    pointerType: "touch",
    isPrimary: true,
    button: 0,
  });
  Object.defineProperty(event, "timeStamp", { value: time });
  return event;
}

/** One gesture: a press at `from`, the points given, a release at the last one. */
function drag(
  target: EventTarget,
  from: { x: number; y: number },
  points: readonly { x: number; y: number }[],
  options: { stepMs?: number; origin?: { x: number; y: number } } = {},
): void {
  const step = options.stepMs ?? 16;
  let time = 0;
  target.dispatchEvent(pointerAt("pointerdown", options.origin ?? from, 0));
  for (const point of points) {
    time += step;
    target.dispatchEvent(pointerAt("pointermove", point, time));
  }
  time += step;
  const last = points[points.length - 1] ?? from;
  target.dispatchEvent(pointerAt("pointerup", last, time));
  flush();
}

function escape(): void {
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  flush();
}

describe("sheet geometry", () => {
  it("opens as the dialog family's panel, with its header, body and controls", () => {
    mount({ defaultOpen: true, label: "Filters", description: "Narrow the list." });
    flush();
    const root = panel();
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.getAttribute("data-side")).toBe("bottom");
    expect(root.getAttribute("data-state")).toBe("open");
    expect(root.getAttribute("data-detent")).toBe("content");
    const title = root.querySelector<HTMLElement>('[data-slot="sheet-title"]');
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("Filters");
    expect(root.getAttribute("aria-labelledby")).toBe(title?.id);
    expect(root.querySelector('[data-slot="sheet-description"]')?.textContent).toBe(
      "Narrow the list.",
    );
    expect(root.querySelector('[data-slot="sheet-close"]')?.getAttribute("aria-label")).toBe(
      "Close",
    );
    expect(root.querySelector('[data-slot="sheet-grabber"]')?.getAttribute("aria-label")).toBe(
      "Drag to close",
    );
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    expect(root.style.width).toBe("");
    expect(layers()).toHaveLength(1);
  });

  it("marks the body as the panel's scroll region, around the content slot and the host's children", () => {
    mount({ defaultOpen: true, children: [{ tag: "p", children: ["Long content"] }] });
    flush();
    const root = panel();
    const region = body();
    expect(region.parentElement).toBe(root);
    // The adapter's target (the content slot) and the host's description
    // children are both inside the region the hand-off reads and a pull scrolls.
    expect(region.querySelector('[data-slot="content"]')).not.toBeNull();
    expect(region.textContent).toContain("Long content");
    const title = root.querySelector('[data-slot="sheet-title"]');
    expect(region.contains(title)).toBe(false);
  });

  it("anchors a horizontal side with an inline width instead of a height", () => {
    mount({ defaultOpen: true, side: "right" });
    flush();
    const root = panel();
    expect(root.getAttribute("data-side")).toBe("right");
    expect(root.style.width).toBe(String(window.innerWidth) + "px");
    expect(root.style.height).toBe("");
  });

  it("rests on the defaultDetent index, not only the first place", () => {
    mount({ defaultOpen: true, detents: [0.5, 1], defaultDetent: 1 });
    flush();
    const root = panel();
    expect(root.getAttribute("data-detent")).toBe("1");
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
  });

  it("hides the grabber when a drag could not do anything", () => {
    mount({ defaultOpen: true, detents: [1], dismissible: false });
    flush();
    expect(panel().querySelector('[data-slot="sheet-grabber"]')).toBeNull();
  });

  it("omits the backdrop and the modal attribute on a non-modal sheet", () => {
    mount({ defaultOpen: true, modal: false });
    flush();
    const root = panel();
    expect(root.hasAttribute("data-modal")).toBe(false);
    expect(document.querySelector('[data-slot="sheet-backdrop"]')).toBeNull();
  });
});

describe("sheet dismissal", () => {
  it("closes on Escape through the family's dismissal and reports the reason", () => {
    const onOpenChange = vi.fn();
    const onDismiss = vi.fn<(reason: SheetDismissReason) => void>();
    mount({ defaultOpen: true, onOpenChange, onDismiss });
    flush();
    escape();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "escape-key");
    expect(onDismiss).toHaveBeenLastCalledWith("escape-key");
    expect(panel().getAttribute("data-state")).toBe("closed");
  });

  it("closes from its own button with close-press", async () => {
    const onOpenChange = vi.fn();
    const onDismiss = vi.fn();
    mount({ defaultOpen: true, onOpenChange, onDismiss });
    flush();
    const close = panel().querySelector('[data-slot="sheet-close"]');
    if (close === null) {
      throw new Error("no close button");
    }
    close.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "close-press");
    expect(onDismiss).toHaveBeenLastCalledWith("close-press");
    expect(panel().getAttribute("data-state")).toBe("closed");
  });

  it("opens from the closed state through its api and reports imperative", () => {
    const onOpenChange = vi.fn();
    const onDismiss = vi.fn();
    const instance = mount({ onOpenChange, onDismiss });
    flush();
    // A closed panel is still in the document (its exit has to be able to play);
    // "closed" is the state attribute and the hidden element, not absence.
    expect(panel().getAttribute("data-state")).toBe("closed");
    expect(panel().hasAttribute("hidden")).toBe(true);
    instance.api.open();
    flush();
    expect(panel().getAttribute("data-state")).toBe("open");
    expect(panel().style.height).toBe(String(window.innerHeight) + "px");
    instance.api.close();
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "imperative");
    expect(onDismiss).toHaveBeenLastCalledWith("imperative");
  });

  it("reports a refused dismissal to no one when not dismissible", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, dismissible: false, detents: [0.5, 1], onOpenChange });
    flush();
    escape();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(panel().getAttribute("data-state")).toBe("open");
  });
});

describe("sheet drag", () => {
  it("dismisses when a drag carries it past its lowest place", () => {
    const onOpenChange = vi.fn();
    const onDismiss = vi.fn();
    mount({ defaultOpen: true, onOpenChange, onDismiss });
    flush();
    const root = panel();
    const handle = grabber();
    handle.dispatchEvent(pointerAt("pointerdown", { x: 100, y: 100 }, 0));
    handle.dispatchEvent(pointerAt("pointermove", { x: 100, y: 160 }, 60));
    handle.dispatchEvent(pointerAt("pointermove", { x: 100, y: 220 }, 120));
    // The gesture follows the finger: the panel's extent is its height, 120px
    // less than it was, and the stylesheet's transition is off while it does.
    expect(root.style.height).toBe(String(window.innerHeight - 120) + "px");
    expect(root.hasAttribute("data-dragging")).toBe(true);
    handle.dispatchEvent(pointerAt("pointerup", { x: 100, y: 220 }, 180));
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "drag");
    expect(onDismiss).toHaveBeenLastCalledWith("drag");
    expect(root.getAttribute("data-state")).toBe("closed");
    // Closed, the inline size and the follow's marker are dropped so the next
    // open measures the content it then has.
    expect(root.style.height).toBe("");
    expect(root.hasAttribute("data-dragging")).toBe(false);
  });

  it("snaps back when a short drag does not commit", () => {
    const onOpenChange = vi.fn();
    const onDetentChange = vi.fn();
    mount({ defaultOpen: true, onOpenChange, onDetentChange });
    flush();
    const root = panel();
    drag(grabber(), { x: 100, y: 100 }, [{ x: 100, y: 110 }], { stepMs: 200 });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onDetentChange).not.toHaveBeenCalled();
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    expect(root.hasAttribute("data-dragging")).toBe(false);
  });

  it("follows the finger with an inline size and marks the gesture live", () => {
    mount({ defaultOpen: true });
    flush();
    const root = panel();
    root.dispatchEvent(pointerAt("pointerdown", { x: 100, y: 100 }, 0));
    root.dispatchEvent(pointerAt("pointermove", { x: 100, y: 140 }, 100));
    // A move is a DOM write, not a render: no flush, and the follow's marker is
    // on the panel so the stylesheet can turn the size transition off.
    expect(root.style.height).toBe(String(window.innerHeight - 40) + "px");
    expect(root.hasAttribute("data-dragging")).toBe(true);
    root.dispatchEvent(pointerAt("pointercancel", { x: 100, y: 140 }, 120));
    flush();
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    expect(root.hasAttribute("data-dragging")).toBe(false);
  });

  it("settles on the next place from a fast flick and reports the detent", () => {
    const onDetentChange = vi.fn();
    mount({ defaultOpen: true, detents: [0.5, 1], onDetentChange });
    flush();
    const root = panel();
    expect(root.style.height).toBe(String(window.innerHeight / 2) + "px");
    drag(grabber(), { x: 100, y: 400 }, [{ x: 100, y: 350 }, { x: 100, y: 300 }]);
    expect(onDetentChange).toHaveBeenCalledWith(1, 1);
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    expect(root.getAttribute("data-detent")).toBe("1");
  });

  it("dismisses a right sheet with a drag toward its own edge", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, side: "right", onOpenChange });
    flush();
    drag(grabber(), { x: 300, y: 100 }, [{ x: 400, y: 100 }, { x: 460, y: 100 }]);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "drag");
  });

  it("does not move a sheet that has nowhere to be dragged", () => {
    mount({ defaultOpen: true, detents: [1], dismissible: false });
    flush();
    const root = panel();
    root.dispatchEvent(pointerAt("pointerdown", { x: 100, y: 100 }, 0));
    root.dispatchEvent(pointerAt("pointermove", { x: 100, y: 300 }, 100));
    expect(root.hasAttribute("data-dragging")).toBe(false);
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
  });

  it("dismisses a grabber press that did not travel", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, onOpenChange });
    flush();
    grabber().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "drag");
  });
});

describe("sheet scroll hand-off", () => {
  it("hands a pull to the scroll body before moving the sheet", () => {
    mount({ defaultOpen: true });
    flush();
    const root = panel();
    const region = body();
    let scrollTop = 60;
    Object.defineProperty(region, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (next: number) => {
        scrollTop = Math.max(0, next);
      },
    });
    Object.defineProperty(region, "scrollHeight", { configurable: true, get: () => 900 });
    Object.defineProperty(region, "clientHeight", { configurable: true, get: () => 300 });
    const height = root.style.height;
    // The first 20px went to the body: it scrolled back toward its top and the
    // sheet did not move. The samples are slow on purpose (200ms a point): a
    // release is judged by distance and by velocity, and this test is about the
    // body taking the pull before the sheet moves at all.
    drag(region, { x: 100, y: 300 }, [{ x: 100, y: 320 }], { stepMs: 200 });
    expect(scrollTop).toBe(40);
    expect(root.style.height).toBe(height);
    // The next 40px finish that: the body reaches its top and the sheet has not
    // moved yet, because the pull was exactly what the body had left.
    drag(region, { x: 100, y: 300 }, [{ x: 100, y: 340 }], { stepMs: 200 });
    expect(scrollTop).toBe(0);
    expect(root.style.height).toBe(height);
    // Past the top there is nothing left to scroll, so the pull is the sheet's.
    region.dispatchEvent(pointerAt("pointerdown", { x: 100, y: 340 }, 0));
    region.dispatchEvent(pointerAt("pointermove", { x: 100, y: 370 }, 100));
    expect(root.style.height).toBe(String(window.innerHeight - 30) + "px");
    // 30px does not commit, so letting go returns the sheet to the place it came
    // from - the release's decision, not the hand-off's.
    region.dispatchEvent(pointerAt("pointerup", { x: 100, y: 370 }, 200));
    flush();
    expect(root.style.height).toBe(height);
    expect(root.hasAttribute("data-dragging")).toBe(false);
  });

  it("grows the sheet before its body scrolls on a pull away from closing", () => {
    mount({ defaultOpen: true, detents: [0.5, 1] });
    flush();
    const root = panel();
    const region = body();
    let scrollTop = 0;
    Object.defineProperty(region, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (next: number) => {
        scrollTop = next;
      },
    });
    Object.defineProperty(region, "scrollHeight", { configurable: true, get: () => 2000 });
    Object.defineProperty(region, "clientHeight", { configurable: true, get: () => 300 });
    // Pulling up from the half place grows the sheet first (expandOnScroll), so
    // the body does not scroll while the sheet is still rising.
    drag(region, { x: 100, y: 300 }, [{ x: 100, y: 200 }]);
    expect(scrollTop).toBe(0);
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
  });

  it("scrolls the body first when expandOnScroll is false", () => {
    mount({ defaultOpen: true, detents: [0.5, 1], expandOnScroll: false });
    flush();
    const root = panel();
    const region = body();
    let scrollTop = 0;
    Object.defineProperty(region, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (next: number) => {
        scrollTop = next;
      },
    });
    Object.defineProperty(region, "scrollHeight", { configurable: true, get: () => 2000 });
    Object.defineProperty(region, "clientHeight", { configurable: true, get: () => 300 });
    const height = root.style.height;
    // Asserted mid-gesture: the release would settle the sheet on its largest
    // place, which is the other half of the behaviour (sheetExtent's, not the
    // hand-off's).
    region.dispatchEvent(pointerAt("pointerdown", { x: 100, y: 300 }, 0));
    region.dispatchEvent(pointerAt("pointermove", { x: 100, y: 200 }, 100));
    expect(scrollTop).toBe(100);
    expect(root.style.height).toBe(height);
    region.dispatchEvent(pointerAt("pointercancel", { x: 100, y: 200 }, 120));
    flush();
  });
});
