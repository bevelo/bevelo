// The sheet and its drawer reading, proven where the behaviour is.
//
// A sheet is two things at once: the dialog family's panel (layer, focus trap,
// inertness, Escape, focus hand-back) and the popups foundation's geometry
// (detents, the drag's rubber band, the release and the scroll hand-off). These
// tests drive the gestures the component owns and check the family facts the
// component reuses, because a sheet that re-implemented either half would pass
// one set of tests and fail the other.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Button } from "../src/button";
import { SheetDrawer } from "../src/drawer";
import { Sheet } from "../src/sheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no PointerEvent, and the sheet ignores a plain MouseEvent (a press
// is a pointer press or it is not a drag), so the tests bring their own.
if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "touch";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}
if (typeof Element !== "undefined" && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
}

let container: HTMLDivElement | undefined;
let active: { unmount(): void } | undefined;

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const view = {
    container,
    async rerender(next: ReactNode) {
      await act(async () => {
        root.render(next);
      });
      await settle();
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
      if (active === view) {
        active = undefined;
      }
    },
  };
  active = view;
  return view;
}

/** The panel the family portalled into the layer root. */
function panel(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[data-slot="sheet-content"]');
  if (found === null) {
    throw new Error("no sheet panel");
  }
  return found;
}

/** A pointer event with the timestamp a gesture's velocity is measured from. */
function pointer(
  type: string,
  init: { y: number; time: number; x?: number },
): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.x ?? 0,
    clientY: init.y,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
  });
  Object.defineProperty(event, "timeStamp", { value: init.time });
  return event;
}

/** One gesture: down on the grabber, the moves given, and up where it ended. */
async function drag(
  target: Element,
  points: readonly number[],
  options: { stepMs?: number; startY?: number } = {},
): Promise<void> {
  const step = options.stepMs ?? 16;
  let time = 0;
  await act(async () => {
    target.dispatchEvent(pointer("pointerdown", { y: options.startY ?? 100, time }));
  });
  for (const y of points) {
    time += step;
    await act(async () => {
      target.dispatchEvent(pointer("pointermove", { y, time }));
    });
  }
  time += step;
  const last = points[points.length - 1] ?? options.startY ?? 100;
  await act(async () => {
    target.dispatchEvent(pointer("pointerup", { y: last, time }));
  });
  await settle();
}

/** Escape on the document: the platform's dismissal sees it wherever it happens. */
async function escape(): Promise<void> {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => {
    document.body.dispatchEvent(event);
  });
  await settle();
}

function grabber(): HTMLElement {
  const found = panel().querySelector<HTMLElement>('[data-slot="sheet-grabber"]');
  if (found === null) {
    throw new Error("no grabber");
  }
  return found;
}

afterEach(() => {
  // A test that fails before its own unmount must not leave an open sheet in the
  // document: the next test would find the previous panel first.
  active?.unmount();
  active = undefined;
  document.body.innerHTML = "";
});

describe("sheet", () => {
  it("opens as the dialog family's panel, with its header, body and controls", () => {
    const ref = { current: null as null | { element: HTMLElement; api: { close(): void } } };
    const view = render(
      <Sheet ref={ref} open label="Filters" description="Narrow the list.">
        <p>Body copy</p>
      </Sheet>,
    );
    const root = panel();
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.getAttribute("data-side")).toBe("bottom");
    expect(root.getAttribute("data-state")).toBe("open");
    expect(root.getAttribute("data-detent")).toBe("content");
    expect(root.querySelector('[data-slot="sheet-title"]')?.textContent).toBe("Filters");
    expect(root.querySelector('[data-slot="sheet-description"]')?.textContent).toBe(
      "Narrow the list.",
    );
    expect(root.querySelector('[data-part="body"]')?.textContent).toContain("Body copy");
    expect(root.querySelector('[data-slot="sheet-close"]')?.getAttribute("aria-label")).toBe("Close");
    expect(root.querySelector('[data-slot="sheet-grabber"]')?.getAttribute("aria-label")).toBe(
      "Drag to close",
    );
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    expect(root.getAttribute("aria-labelledby")).toBe(
      root.querySelector('[data-slot="sheet-title"]')?.id,
    );
    expect(ref.current?.element).toBe(root);
    view.unmount();
  });

  it("closes on Escape, through the family's dismissal", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Sheet open label="Filters" onOpenChange={onOpenChange} />,
    );
    await escape();
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    view.unmount();
  });

  it("dismisses when a drag carries it past its lowest place", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Sheet open label="Filters" onOpenChange={onOpenChange} />,
    );
    const root = panel();
    await drag(grabber(), [160, 220]);
    expect(root.style.height).toBe(String(window.innerHeight - 120) + "px");
    expect(onOpenChange).toHaveBeenCalledWith(false, "drag");
    view.unmount();
  });

  it("snaps back when a short drag does not commit", async () => {
    const onOpenChange = vi.fn();
    const onDetentChange = vi.fn();
    const view = render(
      <Sheet
        open
        label="Filters"
        onOpenChange={onOpenChange}
        onDetentChange={onDetentChange}
      />,
    );
    const root = panel();
    await drag(grabber(), [110], { stepMs: 200 });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onDetentChange).not.toHaveBeenCalled();
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    expect(root.hasAttribute("data-dragging")).toBe(false);
    view.unmount();
  });

  it("settles on the next place from a fast flick", async () => {
    const onDetentChange = vi.fn();
    const view = render(
      <Sheet
        open
        label="Filters"
        detents={[0.5, 1]}
        onDetentChange={onDetentChange}
      />,
    );
    const root = panel();
    expect(root.style.height).toBe(String(window.innerHeight / 2) + "px");
    await drag(grabber(), [350, 300], { startY: 400 });
    expect(onDetentChange).toHaveBeenCalledWith(1, 1);
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    expect(root.getAttribute("data-detent")).toBe("1");
    view.unmount();
  });

  it("hands a pull to the scroll body before moving the sheet", async () => {
    const view = render(
      <Sheet open label="Filters">
        <p>Long content</p>
      </Sheet>,
    );
    const root = panel();
    const body = root.querySelector<HTMLElement>('[data-part="body"]');
    if (body === null) {
      throw new Error("no body");
    }
    let scrollTop = 60;
    Object.defineProperty(body, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (next: number) => {
        scrollTop = Math.max(0, next);
      },
    });
    Object.defineProperty(body, "scrollHeight", { configurable: true, get: () => 900 });
    Object.defineProperty(body, "clientHeight", { configurable: true, get: () => 300 });
    const height = root.style.height;
    await drag(body, [320], { startY: 300 });
    // The first 20px went to the body: it scrolled back toward its top and the
    // sheet did not move.
    expect(scrollTop).toBe(40);
    expect(root.style.height).toBe(height);
    // The next 40px finish that: the body reaches its top and the sheet has not
    // moved yet, because the pull was exactly what the body had left.
    await drag(body, [340], { startY: 300 });
    expect(scrollTop).toBe(0);
    expect(root.style.height).toBe(height);
    // Past the top there is nothing left to scroll, so the pull is the sheet's.
    await drag(body, [400], { startY: 340 });
    expect(root.style.height).toBe(String(window.innerHeight - 60) + "px");
    view.unmount();
  });

  it("portals a kit component into the content slot inside the body region", () => {
    // React content that is not description-shaped goes through the adapter's
    // portal, into the core definition's content slot - which the sheet renders
    // inside its body, so the frame that owns the scroll is also the frame a kit
    // component lives in.
    const view = render(
      <Sheet open label="Filters">
        <Button label="Apply" />
      </Sheet>,
    );
    const root = panel();
    const body = root.querySelector<HTMLElement>('[data-part="body"]');
    if (body === null) {
      throw new Error("no body");
    }
    const slot = body.querySelector<HTMLElement>('[data-slot="content"]');
    expect(slot).not.toBeNull();
    expect(slot?.querySelector("button")?.textContent).toContain("Apply");
    view.unmount();
  });

  it("opens from the closed state through its api, and closes from its button", async () => {
    const ref = createRef<{ api: { open(): void; close(): void; isOpen(): boolean } }>();
    const onOpenChange = vi.fn();
    const view = render(<Sheet ref={ref} label="Filters" onOpenChange={onOpenChange}><p>Body</p></Sheet>);
    // A closed panel is still in the document (its exit has to be able to play);
    // "closed" is the state attribute and the hidden element, not absence.
    const root = panel();
    expect(root.getAttribute("data-state")).toBe("closed");
    expect(root.hasAttribute("hidden")).toBe(true);
    await act(async () => {
      ref.current?.api.open();
    });
    await settle();
    expect(root.getAttribute("data-state")).toBe("open");
    expect(root.hasAttribute("hidden")).toBe(false);
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
    const close = root.querySelector('[data-slot="sheet-close"]');
    if (close === null) {
      throw new Error("no close button");
    }
    await act(async () => {
      close.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    await settle();
    expect(onOpenChange).toHaveBeenCalledWith(false, "close-press");
    view.unmount();
  });
});

describe("drawer", () => {
  it("is the sheet with a side and one place", () => {
    const view = render(<SheetDrawer open label="Filters" />);
    const root = panel();
    expect(root.getAttribute("data-side")).toBe("right");
    expect(root.style.width).toBe(String(window.innerWidth) + "px");
    expect(root.style.height).toBe("");
    expect(root.getAttribute("data-detent")).toBe("content");
    // One place and a way to close is still draggable, so the affordance is there.
    expect(root.querySelector('[data-slot="sheet-grabber"]')).not.toBeNull();
    view.unmount();
  });

  it("takes the one detent it is given", () => {
    const view = render(<SheetDrawer open label="Filters" detent={0.5} />);
    const root = panel();
    expect(root.style.width).toBe(String(window.innerWidth / 2) + "px");
    expect(root.getAttribute("data-detent")).toBe("0.5");
    view.unmount();
  });
});
