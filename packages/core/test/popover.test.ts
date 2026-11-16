import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { popover } from "../src/components/popover";
import { flush } from "../src/signal";
import { PRESENCE_TIMEOUT } from "../src/platform";

type Options = Parameters<typeof popover>[0];
type Instance = ReturnType<typeof popover>;

const settle = () => flush();

/**
 * Waits for a closing panel's deferred removal. The panel stays in the document
 * for the length of its exit; jsdom has no `getAnimations`, so the documented
 * fallback is a timer and the closed representation arrives one task after the
 * close's flush. Dismissal itself (role, focus, inertness) is still synchronous.
 */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  flush();
}

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = popover(options);
  instances.push(instance);
  return instance;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

function trigger(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "Open";
  document.body.append(button);
  return button;
}

function press(target: EventTarget, type = "pointerdown"): PointerEvent {
  const event = new PointerEvent(type, { bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function escape(): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
}

function button(label: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.textContent = label;
  return element;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  window.innerWidth = 1024;
  window.innerHeight = 768;
});

describe("popover rendering", () => {
  it("renders a content slot that survives the closed state", () => {
    const instance = mount();
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(slot).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.content).toBe(slot);

    instance.api.open();
    settle();
    expect(instance.slots?.content).toBe(slot);
  });

  it("renders a closed, hidden panel under the layer root with no dialog role", () => {
    const instance = mount({ label: "Filters" });
    const panel = instance.element;
    expect(panel.tagName).toBe("DIV");
    // The closed panel keeps its element but exposes nothing that would enter
    // the accessibility tree — not even the dialog role.
    expect(panel.hasAttribute("role")).toBe(false);
    expect(panel.hasAttribute("aria-label")).toBe(false);
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.getAttribute("aria-modal")).toBeNull();
    // The children are the two slots and nothing else: a closed panel renders
    // neither the host's content nor any chrome.
    expect(panel.children).toHaveLength(2);
    expect(panel.firstElementChild?.getAttribute("data-slot")).toBe("content");
    expect(panel.lastElementChild?.getAttribute("data-slot")).toBe("panel-content");
    expect(panel.firstElementChild?.childNodes).toHaveLength(0);
    expect(panel.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    expect(instance.api.isOpen()).toBe(false);
    expect(panel.style.position).toBe("fixed");
  });

  it("adds the dialog role and its name only while open", async () => {
    const instance = mount({ label: "Filters" });
    const panel = instance.element;

    instance.api.open();
    settle();
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Filters");
    expect(panel.hasAttribute("hidden")).toBe(false);

    instance.api.close();
    settle();
    // The dialog semantics are gone at once; the node stays for its exit.
    expect(panel.hasAttribute("role")).toBe(false);
    expect(panel.hasAttribute("aria-label")).toBe(false);
    expect(panel.hasAttribute("data-ending-style")).toBe(true);
    expect(panel.hasAttribute("hidden")).toBe(false);

    await settleExit();
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.hasAttribute("data-ending-style")).toBe(false);
  });

  it("loses the role, name and aria-modal again when a modal panel closes", async () => {
    const instance = mount({ open: false, modal: true, label: "Filters" });
    const panel = instance.element;
    // Even a modal popover claims nothing while it is closed: the label is the
    // one attribute a screen reader would still read out of the hidden node.
    expect(panel.hasAttribute("role")).toBe(false);
    expect(panel.hasAttribute("aria-label")).toBe(false);
    expect(panel.hasAttribute("aria-modal")).toBe(false);
    expect(panel.hasAttribute("hidden")).toBe(true);

    instance.update({ open: true, modal: true, label: "Filters" });
    settle();
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Filters");
    expect(panel.getAttribute("aria-modal")).toBe("true");

    instance.update({ open: false, modal: true, label: "Filters" });
    settle();
    await settleExit();
    expect(panel.hasAttribute("role")).toBe(false);
    expect(panel.hasAttribute("aria-label")).toBe(false);
    expect(panel.hasAttribute("aria-modal")).toBe(false);
    expect(panel.hasAttribute("hidden")).toBe(true);
    // The slots outlive the open period; the content inside them does not.
    expect(panel.children).toHaveLength(2);
    expect(panel.firstElementChild?.getAttribute("data-slot")).toBe("content");
    expect(panel.lastElementChild?.getAttribute("data-slot")).toBe("panel-content");
    expect(panel.firstElementChild?.childNodes).toHaveLength(0);
  });

  it("renders the panel, its content and a placement when defaultOpen is set", () => {
    const anchor = trigger();
    anchor.getBoundingClientRect = () => rect(100, 100, 80, 20);
    const instance = mount({
      defaultOpen: true,
      label: "Filters",
      anchor: () => anchor,
      children: [{ tag: "p", children: ["Content"] }],
    });
    const panel = instance.element;
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.textContent).toBe("Content");
    expect(panel.getAttribute("data-placement")).toBe("bottom");
    // jsdom reports a zero-sized panel, so the centred x is the anchor's
    // centre: 100 + (80 - 0) / 2.
    expect(panel.style.transform).toBe("translate(140px, 128px)");
    expect(instance.api.isOpen()).toBe(true);
  });
});

describe("popover api", () => {
  it("opens, closes and toggles, reporting each value once", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    const panel = instance.element;

    instance.api.open();
    settle();
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    instance.api.close();
    settle();
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);

    instance.api.toggle();
    settle();
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(onOpenChange).toHaveBeenCalledTimes(3);
  });

  it("is a no-op to open twice and to close when already closed", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    instance.api.close();
    instance.api.open();
    instance.api.open();
    settle();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });
});

describe("popover controlled value", () => {
  it("renders the host value and reports without applying a close", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, onOpenChange });
    instance.api.open();
    settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("follows the host value through update", () => {
    const instance = mount({ open: false });
    instance.update({ open: true });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    instance.update({ open: false });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });
});

describe("popover dismissal", () => {
  it("closes on Escape and claims the key", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ defaultOpen: true, onOpenChange });
    const event = escape();
    settle();
    expect(event.defaultPrevented).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("closes on a press outside the panel", () => {
    const instance = mount({ defaultOpen: true });
    press(document.body);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("leaves a press on the anchor to the host", () => {
    const anchor = trigger();
    const instance = mount({ defaultOpen: true, anchor: () => anchor });
    press(anchor);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");

    const outside = document.createElement("div");
    document.body.append(outside);
    press(outside);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("stops responding to dismissal after dispose", () => {
    const instance = mount({ defaultOpen: true });
    const panel = instance.element;
    instance.dispose();
    press(document.body);
    escape();
    settle();
    expect(panel.getAttribute("data-state")).toBe("open");
  });
});

describe("popover disabled", () => {
  it("refuses api opens, reports nothing, and says so in attributes", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ disabled: true, onOpenChange });
    const panel = instance.element;
    expect(panel.getAttribute("data-disabled")).toBe("");
    instance.api.open();
    instance.api.toggle();
    settle();
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes an open panel when it becomes disabled and stays shut", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ defaultOpen: true, onOpenChange });
    expect(instance.element.getAttribute("data-state")).toBe("open");
    instance.update({ defaultOpen: true, disabled: true, onOpenChange });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    instance.update({ defaultOpen: true, disabled: false, onOpenChange });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });
});

describe("popover modal", () => {
  it("moves focus into the panel and claims aria-modal", () => {
    const first = button("First");
    const instance = mount({
      defaultOpen: true,
      modal: true,
      label: "Filters",
      children: [{ tag: "button", children: ["First"] }],
    });
    settle();
    expect(instance.element.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(instance.element.querySelector("button"));
    expect(first.isConnected).toBe(false);
  });

  it("traps Tab inside the panel", () => {
    const instance = mount({
      defaultOpen: true,
      modal: true,
      children: [
        { tag: "button", children: ["First"] },
        { tag: "button", children: ["Second"] },
      ],
    });
    settle();
    const buttons = instance.element.querySelectorAll("button");
    const first = buttons[0] as HTMLButtonElement;
    const second = buttons[1] as HTMLButtonElement;
    second.focus();

    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it("makes the page inert, locks scroll and restores both on close", () => {
    const anchor = trigger();
    anchor.focus();
    const instance = mount({
      defaultOpen: true,
      modal: true,
      children: [{ tag: "button", children: ["First"] }],
    });
    settle();
    expect(anchor.hasAttribute("inert")).toBe(true);
    expect(document.documentElement.style.overflow).toBe("hidden");

    instance.api.close();
    settle();
    expect(anchor.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.activeElement).toBe(anchor);
  });

  it("does not trap focus or make the page inert when not modal", () => {
    const anchor = trigger();
    anchor.focus();
    const instance = mount({
      defaultOpen: true,
      children: [{ tag: "button", children: ["First"] }],
    });
    settle();
    expect(instance.element.hasAttribute("aria-modal")).toBe(false);
    expect(document.activeElement).toBe(anchor);
    expect(anchor.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
  });
});

describe("popover positioning", () => {
  it("positions the panel against the anchor and repositions on a prop change", () => {
    const anchor = trigger();
    anchor.getBoundingClientRect = () => rect(200, 100, 80, 20);
    const instance = mount({ anchor: () => anchor });
    const panel = instance.element;
    panel.getBoundingClientRect = () => rect(0, 0, 100, 50);

    instance.api.open();
    settle();
    expect(panel.getAttribute("data-placement")).toBe("bottom");
    expect(panel.style.transform).toBe("translate(190px, 128px)");

    instance.update({ anchor: () => anchor, placement: "top" });
    settle();
    expect(panel.getAttribute("data-placement")).toBe("top");
    expect(panel.style.transform).toBe("translate(190px, 42px)");
  });

  it("honours the offset prop", () => {
    const anchor = trigger();
    anchor.getBoundingClientRect = () => rect(200, 100, 80, 20);
    const instance = mount({ anchor: () => anchor, offset: 20 });
    instance.element.getBoundingClientRect = () => rect(0, 0, 100, 50);
    instance.api.open();
    settle();
    expect(instance.element.style.transform).toBe("translate(190px, 140px)");
  });

  it("skips positioning when the anchor is missing and clears it on close", () => {
    const anchor = trigger();
    anchor.getBoundingClientRect = () => rect(200, 100, 80, 20);
    const missing = mount({ anchor: () => undefined });
    missing.api.open();
    settle();
    expect(missing.element.hasAttribute("data-placement")).toBe(false);
    expect(missing.element.style.transform).toBe("");

    const instance = mount({ anchor: () => anchor });
    instance.element.getBoundingClientRect = () => rect(0, 0, 100, 50);
    instance.api.open();
    settle();
    expect(instance.element.hasAttribute("data-placement")).toBe(true);
    instance.api.close();
    settle();
    expect(instance.element.hasAttribute("data-placement")).toBe(false);
  });
});
