import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { dialog } from "../src/components/dialog";
import type { Child } from "../src/render";
import { flush } from "../src/signal";
import { layerRoot, layers, PRESENCE_TIMEOUT, setInertOuter, setLayerRoot } from "../src/platform";

type Instance = ReturnType<typeof dialog>;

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

function mount(options: Parameters<typeof dialog>[0] = {}): Instance {
  // The component's root is portalled into the layer root at creation; the
  // host must not re-parent it (render.ts documents this for portalled roots).
  const instance = dialog(options);
  instances.push(instance);
  return instance;
}

/**
 * Waits for a closing layer's deferred removal.
 *
 * A closing dialog stays in the document for the length of its exit; jsdom has
 * no `getAnimations`, so the documented fallback is a timer and the closed
 * representation arrives one task after the close's flush rather than in it.
 * This is the timing-sensitive half of the exit contract — dismissal itself
 * (focus, inertness, scroll lock, `data-state`) is still synchronous.
 */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  flush();
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

function backdrop(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-dialog-backdrop]");
}

function key(target: EventTarget, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });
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

function trigger(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "open";
  document.body.append(button);
  return button;
}

const button = (text: string): Child => ({ tag: "button", attrs: { type: "button" }, children: [text] });

describe("dialog rendering", () => {
  it("renders a content slot inside the panel", () => {
    const instance = mount({ defaultOpen: true });
    flush();
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(slot).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.content).toBe(slot);
  });

  it("renders a closed panel that is hidden, labelled and a focus landing site", () => {
    mount();
    flush();
    const element = panel();
    expect(element).not.toBeNull();
    expect(element?.getAttribute("role")).toBe("dialog");
    expect(element?.getAttribute("aria-modal")).toBe("true");
    expect(element?.getAttribute("aria-label")).toBe("Dialog");
    expect(element?.getAttribute("tabindex")).toBe("-1");
    expect(element?.getAttribute("data-state")).toBe("closed");
    expect(element?.hasAttribute("hidden")).toBe(true);
  });

  it("keeps the panel mounted while it closes, then hides it when the exit settles", async () => {
    const instance = mount({ defaultOpen: true });
    flush();
    instance.api.close();
    flush();
    // The closing panel is still painted: the stylesheet needs a node to animate
    // `[data-ending-style]` on, and the layer is already dismissed around it.
    expect(panel()).not.toBeNull();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(panel()?.hasAttribute("data-ending-style")).toBe(true);
    expect(panel()?.hasAttribute("inert")).toBe(true);
    expect(panel()?.hasAttribute("hidden")).toBe(false);

    await settleExit();
    expect(panel()).not.toBeNull();
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    expect(panel()?.hasAttribute("data-ending-style")).toBe(false);
    expect(panel()?.hasAttribute("inert")).toBe(false);
  });

  it("honours defaultOpen on mount", () => {
    mount({ defaultOpen: true });
    flush();
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    expect(panel()?.getAttribute("data-state")).toBe("open");
  });

  it("renders the description as the panel's described-by target", () => {
    mount({ description: "Unsaved changes will be lost." });
    flush();
    const element = panel();
    const describedBy = element?.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    const description = document.getElementById(describedBy ?? "");
    expect(description?.textContent).toBe("Unsaved changes will be lost.");
    expect(description?.getAttribute("data-part")).toBe("description");
  });

  it("renders host children inside the panel", () => {
    mount({ children: [button("Save")] });
    flush();
    expect(panel()?.textContent).toContain("Save");
  });

  it("carries the state a stylesheet needs", () => {
    const instance = mount({ defaultOpen: true });
    flush();
    const element = panel();
    expect(element?.getAttribute("data-role")).toBe("dialog");
    expect(element?.hasAttribute("data-modal")).toBe(true);
    expect(element?.hasAttribute("data-dismissible")).toBe(true);
    instance.update({ defaultOpen: true, dismissible: false });
    flush();
    expect(element?.hasAttribute("data-dismissible")).toBe(false);
  });
});

describe("dialog element identity", () => {
  it("exposes the panel itself as the component's root element", () => {
    const instance = mount({ defaultOpen: true });
    flush();
    expect(instance.element).toBe(panel());
    expect(instance.element.getAttribute("role")).toBe("dialog");
  });

  it("keeps the backdrop immediately beneath the panel in the layer root", () => {
    mount({ defaultOpen: true });
    flush();
    const element = panel();
    const behind = backdrop();
    expect(behind?.parentElement).toBe(layerRoot());
    expect(element?.previousElementSibling).toBe(behind);
  });

  it("removes its portalled nodes from the document on dispose", () => {
    const instance = mount({ defaultOpen: true });
    flush();
    instance.dispose();
    expect(panel()).toBeNull();
    expect(backdrop()).toBeNull();
  });
});

describe("dialog layer", () => {
  it("pushes a layer, inerting the page and locking scroll while open", () => {
    const app = document.createElement("div");
    document.body.append(app);
    const instance = mount();
    flush();
    expect(layers()).toHaveLength(0);
    instance.api.open();
    flush();
    const element = panel();
    expect(layers()).toContain(element);
    expect(app.hasAttribute("inert")).toBe(true);
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(backdrop()?.hasAttribute("hidden")).toBe(false);
  });

  it("releases the layer, the page and the scroll lock on close", async () => {
    const app = document.createElement("div");
    document.body.append(app);
    const instance = mount({ defaultOpen: true });
    flush();
    instance.api.close();
    flush();
    // The reader's side of the close is immediate; only the nodes' removal waits
    // for the exit, so the layer, inertness and scroll lock are already gone.
    expect(layers()).toHaveLength(0);
    expect(app.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
    expect(backdrop()?.hasAttribute("data-ending-style")).toBe(true);
    expect(backdrop()?.hasAttribute("hidden")).toBe(false);

    await settleExit();
    expect(backdrop()?.hasAttribute("hidden")).toBe(true);
    expect(backdrop()?.hasAttribute("data-ending-style")).toBe(false);
  });

  it("does not lock the page or render a backdrop when not modal", () => {
    const app = document.createElement("div");
    document.body.append(app);
    mount({ defaultOpen: true, modal: false });
    flush();
    expect(panel()?.hasAttribute("aria-modal")).toBe(false);
    expect(backdrop()).toBeNull();
    expect(app.hasAttribute("inert")).toBe(false);
    expect(layers()).toHaveLength(1);
  });

  it("swaps modality while open without losing the layer entry", () => {
    const app = document.createElement("div");
    document.body.append(app);
    const instance = mount({ defaultOpen: true });
    flush();
    expect(app.hasAttribute("inert")).toBe(true);
    instance.update({ defaultOpen: true, modal: false });
    flush();
    expect(app.hasAttribute("inert")).toBe(false);
    expect(layers()).toHaveLength(1);
    expect(backdrop()).toBeNull();
  });
});

describe("dialog dismissal", () => {
  it("closes on Escape and reports the reason", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, onOpenChange });
    flush();
    const event = key(document, "Escape");
    flush();
    expect(event.defaultPrevented).toBe(true);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "escape-key");
  });

  it("closes on a press outside the panel and swallows it", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, onOpenChange });
    flush();
    const outside = document.createElement("div");
    document.body.append(outside);
    const event = pointer(outside);
    flush();
    expect(event.defaultPrevented).toBe(true);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "outside-press");
  });

  it("does not dismiss for a press inside the panel", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, onOpenChange, children: [button("Save")] });
    flush();
    const inside = panel()?.querySelector("button");
    pointer(inside ?? panel() ?? document.body);
    flush();
    expect(panel()?.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes on a press on the backdrop", () => {
    mount({ defaultOpen: true });
    flush();
    pointer(backdrop() ?? document.body);
    flush();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("defers a press on the backdrop when not dismissible", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, dismissible: false, onOpenChange });
    flush();
    const event = pointer(backdrop() ?? document.body);
    flush();
    expect(event.defaultPrevented).toBe(false);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("defers Escape and outside presses when not dismissible", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, dismissible: false, onOpenChange });
    flush();
    const escape = key(document, "Escape");
    const outside = document.createElement("div");
    document.body.append(outside);
    const press = pointer(outside);
    flush();
    expect(escape.defaultPrevented).toBe(false);
    expect(press.defaultPrevented).toBe(false);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("dialog focus", () => {
  it("focuses the first control when initialFocus is first", () => {
    mount({ defaultOpen: true, initialFocus: "first", children: [button("One"), button("Two")] });
    flush();
    const first = panel()?.querySelector("button");
    expect(document.activeElement).toBe(first);
  });

  it("focuses the panel when initialFocus is panel", () => {
    mount({ defaultOpen: true, initialFocus: "panel", children: [button("One")] });
    flush();
    expect(document.activeElement).toBe(panel());
  });

  it("leaves focus alone when initialFocus is none", () => {
    const opener = trigger();
    opener.focus();
    mount({ defaultOpen: true, initialFocus: "none", children: [button("One")] });
    flush();
    expect(document.activeElement).toBe(opener);
  });

  it("restores focus to the element that had it", () => {
    const opener = trigger();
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

  it("does not take focus back from where the user moved it", () => {
    const opener = trigger();
    opener.focus();
    const elsewhere = trigger();
    const instance = mount({ defaultOpen: true, modal: false, children: [button("One")] });
    flush();
    // The panel took focus when it opened (initialFocus defaults to "first").
    expect(document.activeElement).toBe(panel()?.querySelector("button"));

    // The user deliberately moved on; closing is not a reason to undo that.
    // rememberFocus used to pull focus back to the opener regardless.
    elsewhere.focus();
    instance.api.close();
    flush();
    expect(document.activeElement).toBe(elsewhere);
  });

  it("lets focus fall to the document when the opener is gone", () => {
    const opener = trigger();
    opener.focus();
    const instance = mount({ defaultOpen: true, children: [button("One")] });
    flush();
    opener.remove();
    instance.api.close();
    flush();
    // Focus must not be forced onto a detached node: the restore decision asks
    // whether the opener still exists, and answers "body" when it does not.
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(document.activeElement).toBe(document.body);
  });

  it("traps Tab inside a modal panel", () => {
    mount({ defaultOpen: true, modal: true, children: [button("First"), button("Last")] });
    flush();
    const items = panel()?.querySelectorAll("button") ?? [];
    const first = items[0] as HTMLButtonElement;
    const last = items[1] as HTMLButtonElement;
    last.focus();
    const event = key(last, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it("does not trap Tab when not modal", () => {
    mount({ defaultOpen: true, modal: false, children: [button("First"), button("Last")] });
    flush();
    const items = panel()?.querySelectorAll("button") ?? [];
    const last = items[1] as HTMLButtonElement;
    last.focus();
    const event = key(last, "Tab");
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(last);
  });
});

describe("dialog nesting", () => {
  it("opens a second modal dialog over the first without bouncing focus", () => {
    // jsdom reports a listener's throw on window rather than throwing from the
    // dispatch, so a trap overflow would otherwise pass silently.
    const uncaught: string[] = [];
    const onError = (event: ErrorEvent): void => {
      uncaught.push(event.message);
      event.preventDefault();
    };
    window.addEventListener("error", onError);

    const app = document.createElement("div");
    document.body.append(app);
    const opener = trigger();
    opener.focus();

    const first = mount({ defaultOpen: true, children: [button("First action")] });
    flush();
    const firstPanel = panel();
    const firstAction = firstPanel?.querySelector("button") ?? null;

    const second = mount({ defaultOpen: true, children: [button("Second action")] });
    flush();
    window.removeEventListener("error", onError);

    const secondPanel = document.querySelectorAll<HTMLElement>('[role="dialog"]')[1];
    const secondAction = secondPanel?.querySelector("button") ?? null;

    // Opening the second modal used to make the two traps re-focus each other
    // until the stack overflowed.
    expect(uncaught).toEqual([]);
    expect(document.activeElement).toBe(secondAction);
    expect(app.hasAttribute("inert")).toBe(true);
    expect(layers()).toHaveLength(2);

    // Escape closes the top dialog only, and focus returns to the layer below.
    const escape = key(document, "Escape");
    flush();
    expect(escape.defaultPrevented).toBe(true);
    expect(secondPanel?.getAttribute("data-state")).toBe("closed");
    expect(secondPanel?.hasAttribute("data-ending-style")).toBe(true);
    expect(firstPanel?.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(firstAction);
    expect(app.hasAttribute("inert")).toBe(true);

    // Closing the last one restores the opener and gives the page back.
    first.api.close();
    flush();
    expect(document.activeElement).toBe(opener);
    expect(app.hasAttribute("inert")).toBe(false);
    expect(layers()).toEqual([]);
    expect(document.documentElement.style.overflow).toBe("");
    expect(uncaught).toEqual([]);
  });
});

describe("dialog api", () => {
  it("opens and closes, reporting through onOpenChange", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    flush();
    instance.api.open();
    flush();
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, "imperative");
    instance.api.toggle();
    flush();
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "imperative");
  });

  it("treats a controlled open prop as the truth and only reports requests", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, onOpenChange });
    flush();
    instance.api.open();
    flush();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(true, "imperative");
    instance.update({ open: true });
    flush();
    expect(panel()?.getAttribute("data-state")).toBe("open");
    instance.update({ open: false });
    flush();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("releases everything when disposed while open", () => {
    const opener = trigger();
    opener.focus();
    const app = document.createElement("div");
    document.body.append(app);
    const instance = mount({ defaultOpen: true });
    flush();
    expect(layers()).toHaveLength(1);
    instance.dispose();
    expect(layers()).toHaveLength(0);
    expect(app.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
  });
});