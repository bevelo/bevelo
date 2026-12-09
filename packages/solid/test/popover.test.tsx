// The data-driven popover on Solid's headless path.
//
// The React suite is the fuller one; this file pins the Solid contract: the panel
// is portalled into the layer root, its attributes come from the primitive, the
// anchor-press exemption and the veto work through the same core helpers, and
// state/props are reactive (a signal change updates the element in place).

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import { Popover } from "../src/popover";
import type { PopoverHandle } from "../src/popover";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  for (const root of document.querySelectorAll("[data-ui-layer-root]")) {
    root.replaceChildren();
  }
  document.body.innerHTML = "";
  container = undefined;
});

const panel = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-slot="popover-content"]');

const press = (target: EventTarget): void => {
  target.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
  );
};

const escape = (): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
};

function trigger(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "Open";
  document.body.append(button);
  return button;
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

describe("Solid Popover", () => {
  it("renders a closed, hidden panel into the layer root with no dialog role", () => {
    renderView(() => <Popover label="Filters" />);
    const element = panel();
    expect(element).not.toBeNull();
    expect(element?.hasAttribute("role")).toBe(false);
    expect(element?.hasAttribute("aria-label")).toBe(false);
    expect(element?.getAttribute("data-state")).toBe("closed");
    expect(element?.hasAttribute("hidden")).toBe(true);
    expect(element?.children).toHaveLength(2);
    expect(element?.firstElementChild?.getAttribute("data-slot")).toBe("content");
    expect(element?.lastElementChild?.getAttribute("data-slot")).toBe("panel-content");
    expect(element?.closest("[data-ui-layer-root]")).not.toBeNull();
  });

  it("renders host children into the content slot even while closed", () => {
    renderView(() => (
      <Popover label="Filters">
        <p data-probe>Content</p>
      </Popover>
    ));
    expect(panel()?.querySelector("[data-probe]")?.textContent).toBe("Content");
  });

  it("adds the dialog role and its name only while open", () => {
    const [open, setOpen] = createSignal(false);
    renderView(() => <Popover open={open()} label="Filters" />);
    expect(panel()?.hasAttribute("role")).toBe(false);
    setOpen(true);
    expect(panel()?.getAttribute("role")).toBe("dialog");
    expect(panel()?.getAttribute("aria-label")).toBe("Filters");
    expect(panel()?.hasAttribute("hidden")).toBe(false);
  });

  it("positions against the anchor and follows a placement change", () => {
    const anchor = trigger();
    anchor.getBoundingClientRect = () => rect(200, 100, 80, 20);
    const [placement, setPlacement] = createSignal<"bottom" | "top">("bottom");
    renderView(() => <Popover defaultOpen anchor={() => anchor} placement={placement()} />);
    expect(panel()?.getAttribute("data-placement")).toBe("bottom");
    setPlacement("top");
    expect(panel()?.getAttribute("data-placement")).toBe("top");
  });

  it("closes on Escape, claims the key and reports it", () => {
    const onOpenChange = vi.fn();
    renderView(() => <Popover defaultOpen onOpenChange={onOpenChange} />);
    const event = escape();
    expect(event.defaultPrevented).toBe(true);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("reports when closing has completed", async () => {
    const onOpenChangeComplete = vi.fn();
    renderView(() => <Popover defaultOpen onOpenChangeComplete={onOpenChangeComplete} />);
    escape();
    expect(onOpenChangeComplete).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 30));
    expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
  });

  it("closes on a press outside and leaves a press on the anchor to the host", () => {
    const anchor = trigger();
    renderView(() => <Popover defaultOpen anchor={() => anchor} />);
    press(anchor);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    const outside = document.createElement("div");
    document.body.append(outside);
    press(outside);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("refuses to open while disabled and closes an open panel when the veto arrives", () => {
    const onOpenChange = vi.fn();
    const [disabled, setDisabled] = createSignal(false);
    renderView(() => (
      <Popover defaultOpen disabled={disabled()} onOpenChange={onOpenChange} />
    ));
    expect(panel()?.getAttribute("data-state")).toBe("open");
    setDisabled(true);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(panel()?.getAttribute("data-disabled")).toBe("");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    setDisabled(false);
    // An uncontrolled panel does not reopen: defaultOpen is an initial state.
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("follows a controlled value and reports gestures without applying them", () => {
    const onOpenChange = vi.fn();
    const [open, setOpen] = createSignal(false);
    renderView(() => <Popover open={open()} onOpenChange={onOpenChange} />);
    setOpen(true);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    escape();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    setOpen(false);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("claims aria-modal, moves focus into the panel and restores it on close", () => {
    const anchor = trigger();
    anchor.focus();
    const [open, setOpen] = createSignal(true);
    renderView(() => (
      <Popover open={open()} modal label="Filters">
        <button type="button">First</button>
      </Popover>
    ));
    expect(panel()?.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(panel()?.querySelector("button"));
    expect(anchor.hasAttribute("inert")).toBe(true);
    setOpen(false);
    expect(anchor.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(anchor);
  });

  it("passes explicit initial and final focus targets to the core binding", () => {
    const anchor = trigger();
    anchor.focus();
    const after = document.createElement("button");
    document.body.append(after);
    const [open, setOpen] = createSignal(true);
    renderView(() => (
      <Popover open={open()} modal initialFocus="#name" finalFocus={after} label="Filters">
        <input id="name" aria-label="Name" />
      </Popover>
    ));
    expect(document.activeElement).toBe(panel()?.querySelector("#name"));
    setOpen(false);
    expect(document.activeElement).toBe(after);
  });

  it("does not claim aria-modal or make the page inert when not modal", () => {
    const anchor = trigger();
    anchor.focus();
    renderView(() => (
      <Popover defaultOpen>
        <button type="button">First</button>
      </Popover>
    ));
    expect(panel()?.hasAttribute("aria-modal")).toBe(false);
    expect(anchor.hasAttribute("inert")).toBe(false);
  });

  it("hands the imperative api through ref", () => {
    const holder: { value: PopoverHandle | null } = { value: null };
    renderView(() => (
      <Popover
        ref={(value) => {
          holder.value = value;
        }}
      />
    ));
    expect(holder.value).not.toBeNull();
    const api = (holder.value as unknown as PopoverHandle).api;
    api.open();
    expect(panel()?.getAttribute("data-state")).toBe("open");
    expect(api.isOpen()).toBe(true);
    api.close();
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });
});
