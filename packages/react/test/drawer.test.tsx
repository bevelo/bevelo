// The drawer, and the composition surface it publishes.
//
// The sheet suite (./sheet.test.tsx) already drives the dialog family's layer,
// detents and scroll hand-off through `Sheet`/`SheetDrawer`. What it does not
// cover is the drawer's own policy — the side, the inline size, the swipe
// toward its own edge — or the `*-parts` files, so those are here. The markup
// assertions are the component's contract: they would fail if the headless
// adapter dropped a slot, an aria id or a control.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerShortcut,
  DrawerTitle,
  DrawerTrigger,
  SheetDrawer,
  createDrawerController,
} from "../src/drawer";
import { DrawerClosePart, DrawerHandlePart, DrawerRootPart } from "../src/drawer-parts";
import { SheetBodyPart, SheetClosePart, SheetRootPart } from "../src/sheet-parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
// jsdom has no layout, and a sheet measures its panel to place its snap points.
// Only the panel is given a size, so every other element keeps jsdom's zero.
const panelSize = {
  configurable: true,
  get(this: HTMLElement) {
    return this.dataset["slot"] === "drawer-content" ? 400 : 0;
  },
};
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: panelSize,
  offsetHeight: panelSize,
  scrollWidth: panelSize,
  scrollHeight: panelSize,
});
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

/** The drawer's panel, portalled into the layer root. */
function panel(slot = "drawer-content"): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  if (found === null) {
    throw new Error("no " + slot + " panel");
  }
  return found;
}

function grabber(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-slot="drawer-handle"]');
  if (found === null) {
    throw new Error("no grabber");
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

/** One gesture on the grabber: down at `from`, moves to `to`, up there. */
async function swipe(target: Element, from: number, to: number, stepMs = 16): Promise<void> {
  let time = 0;
  await act(async () => {
    target.dispatchEvent(pointer("pointerdown", { x: from, time }));
  });
  time += stepMs;
  await act(async () => {
    target.dispatchEvent(pointer("pointermove", { x: to, time }));
  });
  time += stepMs;
  await act(async () => {
    target.dispatchEvent(pointer("pointerup", { x: to, time }));
  });
  await settle();
}

async function escape(): Promise<void> {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => {
    document.body.dispatchEvent(event);
  });
  await settle();
}

afterEach(() => {
  active?.unmount();
  active = undefined;
  document.body.innerHTML = "";
});

describe("drawer", () => {
  it("renders the family's panel, its side, its size and its controls", () => {
    const view = render(
      <Drawer open label="Filters" description="Narrow the list." side="left" size={320}>
        <p>Body copy</p>
      </Drawer>,
    );
    const root = panel();
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.getAttribute("data-slot")).toBe("drawer-content");
    expect(root.getAttribute("data-state")).toBe("open");
    expect(root.hasAttribute("hidden")).toBe(false);
    expect(root.getAttribute("data-side")).toBe("left");
    expect(root.getAttribute("data-size")).toBe("320");
    expect(root.style.width).toBe("320px");
    expect(root.style.height).toBe("");
    expect(root.querySelector('[data-slot="drawer-title"]')?.textContent).toBe("Filters");
    expect(root.querySelector('[data-slot="drawer-description"]')?.textContent).toBe(
      "Narrow the list.",
    );
    expect(root.querySelector('[data-slot="content"]')?.textContent).toContain("Body copy");
    expect(root.querySelector('[data-slot="drawer-handle"]')?.getAttribute("aria-label")).toBe(
      "Drag to close",
    );
    expect(root.querySelector('[data-slot="drawer-close"]')?.getAttribute("aria-label")).toBe(
      "Close",
    );
    expect(root.getAttribute("aria-labelledby")).toBe(
      root.querySelector('[data-slot="drawer-title"]')?.id,
    );
    expect(root.getAttribute("aria-describedby")).toBe(
      root.querySelector('[data-slot="drawer-description"]')?.id,
    );
    view.unmount();
  });

  it("keeps the inline size when the host also passes a style", () => {
    const view = render(
      <Drawer open label="Filters" side="right" size={320} style={{ color: "red" }} />,
    );
    const root = panel();
    expect(root.style.width).toBe("320px");
    expect(root.style.color).toBe("red");
    view.unmount();
  });

  it("portals the panel and its backdrop into the layer root, backdrop first", () => {
    const view = render(<Drawer open label="Filters" />);
    const root = panel();
    // The panel sits in the sheet's viewport, which the layer root holds beside the backdrop.
    const layer = root.closest("[data-ui-layer-root]");
    expect(layer).not.toBeNull();
    const backdrop = layer?.querySelector('[data-dialog-backdrop]');
    expect(backdrop).not.toBeNull();
    // Layer stacking is document order, so the backdrop must come before the panel.
    expect(backdrop?.compareDocumentPosition(root) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    view.unmount();
  });

  it("renders a closed, hidden panel when it is not open", () => {
    const view = render(<Drawer label="Filters" />);
    const root = panel();
    expect(root.getAttribute("data-state")).toBe("closed");
    expect(root.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("closes on Escape through the family's dismissal", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Drawer open label="Filters" onOpenChange={onOpenChange} />);
    await escape();
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    view.unmount();
  });

  it("dismisses when a swipe carries it toward its own edge", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Drawer open label="Filters" side="right" dismissThreshold={96} onOpenChange={onOpenChange} />,
    );
    const root = panel();
    await swipe(grabber(root), 300, 420);
    expect(onOpenChange).toHaveBeenCalledWith(false, "swipe");
    view.unmount();
  });

  it("follows the pointer while the swipe is live", async () => {
    const view = render(<Drawer open label="Filters" side="right" />);
    const root = panel();
    await act(async () => {
      grabber(root).dispatchEvent(pointer("pointerdown", { x: 300, time: 0 }));
    });
    await act(async () => {
      // A slow drag: a fast flick toward the edge is a dismissal request, not a drag.
      grabber(root).dispatchEvent(pointer("pointermove", { x: 340, time: 300 }));
    });
    // 40px toward a right-hand edge: the panel translates with the pointer.
    expect(root.style.translate).toBe("40px 0px");
    await act(async () => {
      grabber(root).dispatchEvent(pointer("pointerup", { x: 340, time: 320 }));
    });
    await settle();
    // A slow release short of the threshold snaps back to the content place: zero offset.
    expect(root.style.translate).toBe("0px 0px");
    view.unmount();
  });

  it("keeps the grabber, which moves between places, and does not close on a swipe when swipeToDismiss is false", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Drawer open label="Filters" swipeToDismiss={false} onOpenChange={onOpenChange} />,
    );
    const root = panel();
    expect(root.querySelector('[data-slot="drawer-handle"]')).not.toBeNull();
    await swipe(root, 300, 420);
    expect(onOpenChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("is controlled: reports a request without writing the host's value", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Drawer open label="Filters" onOpenChange={onOpenChange} />);
    const root = panel();
    // A closed panel binds no layer, so Escape is not a dismissal it hears; an
    // open one reports the request and leaves the value to the host.
    await escape();
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    expect(root.getAttribute("data-state")).toBe("open");
    view.unmount();
  });

  it("opens when its open prop turns on, and reports its close button's press", async () => {
    const ref = createRef<HTMLElement>();
    const onOpenChange = vi.fn();
    const view = render(<Drawer ref={ref} label="Filters" open={false} onOpenChange={onOpenChange} />);
    const root = panel();
    expect(root.getAttribute("data-state")).toBe("closed");
    expect(ref.current).toBe(root);
    await view.rerender(<Drawer ref={ref} label="Filters" open onOpenChange={onOpenChange} />);
    expect(root.getAttribute("data-state")).toBe("open");
    const close = root.querySelector('[data-slot="drawer-close"]');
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

  it("keeps SheetDrawer on the sheet family, with one side and one place", () => {
    const view = render(<SheetDrawer open label="Filters" detent={0.5} />);
    const root = panel("sheet-content");
    expect(root.getAttribute("data-side")).toBe("right");
    expect(root.style.width).toBe(String(window.innerWidth / 2) + "px");
    expect(root.getAttribute("data-detent")).toBe("0.5");
    view.unmount();
  });
});

describe("sheet controller", () => {
  it("sets the open sheet's place through its controller and reads it back", async () => {
    const controller = createDrawerController<unknown, string>();
    render(
      <Drawer controller={controller} snapPoints={[0.5, 1]}>
        <DrawerContent>
          <DrawerTitle>Filters</DrawerTitle>
        </DrawerContent>
      </Drawer>,
    );
    await act(async () => {
      controller.open();
    });
    await settle();
    expect(controller.getSnapPoint()).toBe(0.5);
    await act(async () => {
      controller.setSnapPoint(1);
    });
    await settle();
    expect(controller.getSnapPoint()).toBe(1);
    expect(panel().getAttribute("data-snap-point")).toBe("1");
  });
});

describe("composition surfaces", () => {
  it("publishes the drawer's root and its own controls", () => {
    const view = render(
      <DrawerRootPart open label="Filters">
        <DrawerHandlePart>grip</DrawerHandlePart>
        <DrawerClosePart>close</DrawerClosePart>
      </DrawerRootPart>,
    );
    const root = panel();
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.querySelector('[data-part="handle"]')?.textContent).toBe("grip");
    expect(root.querySelector('[data-part="close"]')?.textContent).toBe("close");
    view.unmount();
  });

  it("publishes the sheet's body and its controls", () => {
    const view = render(
      <SheetRootPart open label="Filters">
        <SheetBodyPart>body</SheetBodyPart>
        <SheetClosePart>close</SheetClosePart>
      </SheetRootPart>,
    );
    const root = panel("sheet-content");
    expect(root.querySelector('[data-part="body"]')?.textContent).toBe("body");
    expect(root.querySelector('[data-part="close"]')?.textContent).toBe("close");
    view.unmount();
  });

  it("opens from a controller with { payload } and resolves with the close part's value", async () => {
    const controller = createDrawerController<{ readonly file: string }, string>();
    const onOpenChange = vi.fn();
    render(
      <Drawer controller={controller} onOpenChange={onOpenChange}>
        <DrawerContent>
          <DrawerTitle>Share</DrawerTitle>
          <DrawerClose value="copy">Copy</DrawerClose>
        </DrawerContent>
      </Drawer>,
    );
    let pending!: ReturnType<typeof controller.open>;
    await act(async () => {
      pending = controller.open({ payload: { file: "roadmap" } });
    });
    await settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true, "imperative");
    expect(controller._getState().payload).toEqual({ file: "roadmap" });
    const copy = document.querySelector<HTMLButtonElement>('[data-part="close"]');
    await act(async () => {
      copy?.click();
    });
    await expect(pending).resolves.toMatchObject({ reason: "close-press", returnValue: "copy" });
  });
});

describe("drawer triggers", () => {
  const content = (
    <DrawerContent>
      {({ payload }) => (
        <>
          <DrawerTitle>Share</DrawerTitle>
          <output>{String(payload)}</output>
          <button type="button">Inside</button>
        </>
      )}
    </DrawerContent>
  );

  it("opens from a trigger elsewhere on the page with that trigger's payload, and returns focus to it", async () => {
    const controller = createDrawerController<string, string>();
    const onOpenChange = vi.fn();
    const view = render(
      <>
        <DrawerTrigger controller={controller} payload="a">
          First
        </DrawerTrigger>
        <DrawerTrigger controller={controller} payload="b">
          Second
        </DrawerTrigger>
        <Drawer controller={controller} onOpenChange={onOpenChange}>
          {content}
        </Drawer>
      </>,
    );
    const [first, second] = [...document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="dialog"]')];
    expect(second!.getAttribute("aria-expanded")).toBe("false");
    await act(async () => second!.click());
    await settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true, "trigger-press");
    expect(panel().querySelector("output")!.textContent).toBe("b");
    expect(second!.getAttribute("aria-expanded")).toBe("true");
    expect(first!.getAttribute("aria-expanded")).toBe("false");
    await act(async () => controller.close());
    await settle();
    expect(document.activeElement).toBe(second);
    view.unmount();
  });

  it("hands the content the payload a controller opens it with", async () => {
    const controller = createDrawerController<string, string>();
    const view = render(<Drawer controller={controller}>{content}</Drawer>);
    await act(async () => void controller.open({ payload: "roadmap" }));
    await settle();
    expect(panel().querySelector("output")!.textContent).toBe("roadmap");
    view.unmount();
  });

  it("presses the trigger with its shortcut, and reports it", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Drawer onOpenChange={onOpenChange}>
        <DrawerTrigger shortcut="alt+g">
          Goal <DrawerShortcut />
        </DrawerTrigger>
        {content}
      </Drawer>,
    );
    const trigger = document.querySelector<HTMLElement>('button[aria-haspopup="dialog"]')!;
    expect(trigger.getAttribute("aria-keyshortcuts")).toBe("Alt+G");
    expect(trigger.querySelector('[data-slot="drawer-shortcut"]')!.textContent).not.toBe("");
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "g", code: "KeyG", altKey: true, bubbles: true, cancelable: true }),
      );
    });
    expect(onOpenChange).toHaveBeenLastCalledWith(true, "shortcut");
    view.unmount();
  });

  it("needs a drawer around it or a controller", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<DrawerTrigger>Open</DrawerTrigger>)).toThrow("passed a controller");
    quiet.mockRestore();
  });
});
