// The migrated drawer and sheet, on Solid.
//
// The Solid package had no `Sheet` wrapper at all (its sheet surface was only
// the generated `*-parts` file), so these tests are the first proof that the
// Solid adapter drives the dialog family's layer, the drawer's swipe and the
// sheet's detents. They also cover the composition surfaces, which moved from
// the generated description-based files onto the primitive.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setLayerRoot } from "@bevelo/core";
import { Drawer } from "../src/drawer";
import { DrawerClosePart, DrawerHandlePart, DrawerRootPart } from "../src/drawer-parts";
import { Sheet, SheetDrawer } from "../src/sheet";
import { SheetBodyPart, SheetClosePart, SheetRootPart } from "../src/sheet-parts";

// jsdom has no PointerEvent, and a press is a pointer press or it is not a drag.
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
let dispose: (() => void) | undefined;

function mount(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
  // The layer root is per document and cached; a test that leaves it behind
  // would hand the next one the previous panel.
  setLayerRoot(undefined);
});

function panel(slot = "drawer-content"): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  if (found === null) {
    throw new Error("no " + slot + " panel");
  }
  return found;
}

function pointer(
  type: string,
  init: { x?: number; y?: number; time: number },
): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.x ?? 0,
    clientY: init.y ?? 0,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
  });
  Object.defineProperty(event, "timeStamp", { value: init.time });
  return event;
}

function escape(): void {
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
}

describe("drawer on Solid", () => {
  it("renders the family's panel, its side, its size and its controls", () => {
    mount(() => (
      <Drawer open label="Filters" description="Narrow the list." side="left" size={320}>
        <p>Body copy</p>
      </Drawer>
    ));
    const root = panel();
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.getAttribute("data-state")).toBe("open");
    expect(root.hasAttribute("hidden")).toBe(false);
    expect(root.getAttribute("data-side")).toBe("left");
    expect(root.getAttribute("data-size")).toBe("320");
    expect(root.style.width).toBe("320px");
    expect(root.querySelector('[data-slot="drawer-title"]')?.textContent).toBe("Filters");
    expect(root.querySelector('[data-slot="drawer-description"]')?.textContent).toBe(
      "Narrow the list.",
    );
    expect(root.querySelector('[data-slot="content"]')?.textContent).toContain("Body copy");
    expect(root.querySelector('[data-slot="drawer-close"]')?.getAttribute("aria-label")).toBe(
      "Close",
    );
    expect(root.getAttribute("aria-labelledby")).toBe(
      root.querySelector('[data-slot="drawer-title"]')?.id,
    );
  });

  it("portals the panel and its backdrop into the layer root, backdrop first", () => {
    mount(() => <Drawer open label="Filters" />);
    const root = panel();
    // Solid's Portal mounts into a wrapper element inside the layer root, so the
    // panel is a descendant of the root rather than a direct child (React's
    // portal puts it directly in the root).
    const layer = document.querySelector<HTMLElement>("[data-ui-layer-root]");
    expect(layer).not.toBeNull();
    expect(layer?.contains(root)).toBe(true);
    const backdrop = layer?.querySelector<HTMLElement>("[data-dialog-backdrop]");
    expect(backdrop).not.toBeNull();
    if (backdrop === null || backdrop === undefined) {
      throw new Error("no backdrop");
    }
    // Layer stacking is document order: the backdrop must come before the panel.
    expect(
      backdrop.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("closes on Escape through the family's dismissal", () => {
    const onOpenChange = vi.fn();
    mount(() => <Drawer open label="Filters" onOpenChange={onOpenChange} />);
    escape();
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
  });

  it("swipes toward its own edge and reports the swipe", () => {
    const onOpenChange = vi.fn();
    mount(() => (
      <Drawer open label="Filters" side="right" dismissThreshold={96} onOpenChange={onOpenChange} />
    ));
    const root = panel();
    const grabber = root.querySelector<HTMLElement>('[data-slot="drawer-handle"]');
    if (grabber === null) {
      throw new Error("no grabber");
    }
    grabber.dispatchEvent(pointer("pointerdown", { x: 300, time: 0 }));
    grabber.dispatchEvent(pointer("pointermove", { x: 340, time: 16 }));
    expect(root.style.transform).toBe("translate(40px, 0px)");
    grabber.dispatchEvent(pointer("pointerup", { x: 420, time: 32 }));
    expect(onOpenChange).toHaveBeenCalledWith(false, "swipe");
  });

  it("is controlled: reports a request without writing the host's value", () => {
    const onOpenChange = vi.fn();
    const [open] = createSignal(true);
    mount(() => <Drawer open={open()} label="Filters" onOpenChange={onOpenChange} />);
    const root = panel();
    escape();
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    expect(root.getAttribute("data-state")).toBe("open");
  });

  it("keeps the inline size when the host also passes a style", () => {
    mount(() => <Drawer open label="Filters" size={320} style={{ color: "red" }} />);
    const root = panel();
    expect(root.style.width).toBe("320px");
    expect(root.style.color).toBe("red");
  });

  it("publishes the drawer's root and its own controls", () => {
    mount(() => (
      <DrawerRootPart open label="Filters">
        <DrawerHandlePart>grip</DrawerHandlePart>
        <DrawerClosePart>close</DrawerClosePart>
      </DrawerRootPart>
    ));
    const root = panel();
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.querySelector('[data-part="handle"]')?.textContent).toBe("grip");
    expect(root.querySelector('[data-part="close"]')?.textContent).toBe("close");
  });
});

describe("sheet on Solid", () => {
  it("measures its places and renders the body and controls", () => {
    mount(() => <Sheet open label="Filters" description="Narrow the list." detents={[0.5, 1]} />);
    const root = panel("sheet-content");
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.getAttribute("data-side")).toBe("bottom");
    expect(root.getAttribute("data-detent")).toBe("0.5");
    expect(root.style.height).toBe(String(window.innerHeight / 2) + "px");
    expect(root.querySelector('[data-slot="sheet-title"]')?.textContent).toBe("Filters");
    expect(root.querySelector('[data-slot="sheet-close"]')?.getAttribute("aria-label")).toBe("Close");
    expect(root.querySelector('[data-slot="sheet-grabber"]')).not.toBeNull();
    expect(root.querySelector('[data-part="body"]')).not.toBeNull();
  });

  it("dismisses a drag past its lowest place with the drag reason", () => {
    const onOpenChange = vi.fn();
    mount(() => <Sheet open label="Filters" onOpenChange={onOpenChange} />);
    const root = panel("sheet-content");
    const grabber = root.querySelector<HTMLElement>('[data-slot="sheet-grabber"]');
    if (grabber === null) {
      throw new Error("no grabber");
    }
    grabber.dispatchEvent(pointer("pointerdown", { y: 100, time: 0 }));
    grabber.dispatchEvent(pointer("pointermove", { y: 160, time: 16 }));
    grabber.dispatchEvent(pointer("pointermove", { y: 220, time: 32 }));
    grabber.dispatchEvent(pointer("pointerup", { y: 220, time: 48 }));
    expect(onOpenChange).toHaveBeenCalledWith(false, "drag");
  });

  it("reports a detent settle through onDetentChange", () => {
    const onDetentChange = vi.fn();
    mount(() => (
      <Sheet open label="Filters" detents={[0.5, 1]} onDetentChange={onDetentChange} />
    ));
    const root = panel("sheet-content");
    const grabber = root.querySelector<HTMLElement>('[data-slot="sheet-grabber"]');
    if (grabber === null) {
      throw new Error("no grabber");
    }
    // An upward flick from the half place expands to the largest one.
    grabber.dispatchEvent(pointer("pointerdown", { y: 400, time: 0 }));
    grabber.dispatchEvent(pointer("pointermove", { y: 350, time: 16 }));
    grabber.dispatchEvent(pointer("pointermove", { y: 300, time: 32 }));
    grabber.dispatchEvent(pointer("pointerup", { y: 300, time: 48 }));
    expect(onDetentChange).toHaveBeenCalledWith(1, 1);
    expect(root.style.height).toBe(String(window.innerHeight) + "px");
  });

  it("keeps the measured extent when the host also passes a style", () => {
    mount(() => <Sheet open label="Filters" detents={[0.5]} style={{ color: "red" }} />);
    const root = panel("sheet-content");
    expect(root.style.height).toBe(String(window.innerHeight / 2) + "px");
    expect(root.style.color).toBe("red");
  });

  it("keeps SheetDrawer on one side and one place", () => {
    mount(() => <SheetDrawer open label="Filters" detent={0.5} />);
    const root = panel("sheet-content");
    expect(root.getAttribute("data-side")).toBe("right");
    expect(root.style.width).toBe(String(window.innerWidth / 2) + "px");
    expect(root.getAttribute("data-detent")).toBe("0.5");
  });

  it("publishes the sheet's body and its controls", () => {
    mount(() => (
      <SheetRootPart open label="Filters">
        <SheetBodyPart>body</SheetBodyPart>
        <SheetClosePart>close</SheetClosePart>
      </SheetRootPart>
    ));
    const root = panel("sheet-content");
    expect(root.querySelector('[data-part="body"]')?.textContent).toBe("body");
    expect(root.querySelector('[data-part="close"]')?.textContent).toBe("close");
  });
});
