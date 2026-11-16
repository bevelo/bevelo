import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { alertDialog } from "../src/components/alert-dialog";
import { flush } from "../src/signal";
import { layerRoot, layers, setInertOuter, setLayerRoot } from "../src/platform";

type Instance = ReturnType<typeof alertDialog>;

const instances: Instance[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    if (instance) {
      instance.dispose();
    }
  }
  layerRoot().replaceChildren();
  setInertOuter(false);
  setLayerRoot(undefined);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  document.body.style.paddingRight = "";
});

function mount(options: Parameters<typeof alertDialog>[0] = {}): Instance {
  // The component's root is portalled into the layer root at creation; the
  // host must not re-parent it (render.ts documents this for portalled roots).
  const instance = alertDialog(options);
  instances.push(instance);
  return instance;
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="alertdialog"]');
}

function control(part: "confirm" | "cancel"): HTMLButtonElement | null {
  return panel()?.querySelector<HTMLButtonElement>(`[data-part="${part}"]`) ?? null;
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

describe("alert-dialog contract", () => {
  it("renders an alertdialog with the decision's two buttons", () => {
    mount({ defaultOpen: true });
    flush();
    const element = panel();
    expect(element?.getAttribute("role")).toBe("alertdialog");
    const title = element?.querySelector<HTMLElement>('[data-part="title"]');
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("Alert");
    expect(element?.getAttribute("aria-labelledby")).toBe(title?.id);
    expect(element?.getAttribute("aria-modal")).toBe("true");
    expect(element?.hasAttribute("data-dismissible")).toBe(false);
    expect(control("cancel")?.textContent).toBe("Cancel");
    expect(control("confirm")?.textContent).toBe("Confirm");
  });

  it("renders the labels the host gives the decision", () => {
    mount({ defaultOpen: true, confirmLabel: "Delete", cancelLabel: "Keep" });
    flush();
    expect(control("confirm")?.textContent).toBe("Delete");
    expect(control("cancel")?.textContent).toBe("Keep");
  });

  it("confirms, then closes", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, onConfirm, onCancel, onOpenChange });
    flush();
    control("confirm")?.click();
    flush();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "imperative");
  });

  it("cancels, then closes, reporting the cancellation once", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, onConfirm, onCancel, onOpenChange });
    flush();
    control("cancel")?.click();
    flush();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "close-press");
  });

  it("puts focus on the first control, which is Cancel", () => {
    mount({ defaultOpen: true });
    flush();
    expect(document.activeElement).toBe(control("cancel"));
  });

  it("describes itself when a description is given", () => {
    mount({ defaultOpen: true, description: "This cannot be undone." });
    flush();
    const describedBy = panel()?.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? "")?.textContent).toBe("This cannot be undone.");
  });
});

describe("alert-dialog dismissal", () => {
  it("defers Escape and outside presses by default", () => {
    const onCancel = vi.fn();
    mount({ defaultOpen: true, onCancel });
    flush();
    const escape = key(document, "Escape");
    const outside = document.createElement("div");
    document.body.append(outside);
    const press = pointer(outside);
    flush();
    expect(escape.defaultPrevented).toBe(false);
    expect(press.defaultPrevented).toBe(false);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("treats Escape as a cancellation when the host makes it dismissible", () => {
    const onCancel = vi.fn();
    mount({ defaultOpen: true, dismissible: true, onCancel });
    flush();
    const event = key(document, "Escape");
    flush();
    expect(event.defaultPrevented).toBe(true);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("treats a backdrop press as a cancellation when dismissible", () => {
    const onCancel = vi.fn();
    mount({ defaultOpen: true, dismissible: true, onCancel });
    flush();
    const backdrop = document.querySelector("[data-dialog-backdrop]");
    pointer(backdrop ?? document.body);
    flush();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("alert-dialog layer and focus", () => {
  it("pushes a modal layer and releases it on close", () => {
    const app = document.createElement("div");
    document.body.append(app);
    const instance = mount({ defaultOpen: true });
    flush();
    expect(layers()).toContain(panel());
    expect(app.hasAttribute("inert")).toBe(true);
    instance.api.close();
    flush();
    expect(layers()).toHaveLength(0);
    expect(app.hasAttribute("inert")).toBe(false);
  });

  it("restores focus to whatever opened it", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const instance = mount();
    flush();
    instance.api.open();
    flush();
    expect(document.activeElement).not.toBe(opener);
    instance.api.close();
    flush();
    expect(document.activeElement).toBe(opener);
  });

  it("reports through onOpenChange when opened by the api", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    flush();
    instance.api.open();
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(true, "imperative");
  });
});
