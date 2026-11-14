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
    expect(panel()?.getAttribute("aria-label")).toBe("Drawer");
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
    expect(document.activeElement).toBe(panel()?.querySelector("button"));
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