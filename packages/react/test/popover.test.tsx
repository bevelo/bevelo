// The data-driven popover on the headless path: the primitive owns the open
// value and the panel's attributes, React owns the element. These tests pin the
// contract — the closed hidden panel, the dialog
// semantics that exist only while open, the anchor-press exemption, the
// controlled value and the host channels.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@bevelo/core";
import { Popover } from "../src/popover-surface";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom in this environment ships no PointerEvent, and the dismissals listen for
// `pointerdown`.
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

const live: Array<() => void> = [];

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  let mounted = true;
  live.push(() => {
    if (mounted) {
      mounted = false;
      act(() => root.unmount());
    }
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      if (mounted) {
        mounted = false;
        act(() => root.unmount());
      }
      container.remove();
    },
  };
}

afterEach(() => {
  // Unmount every root a test left mounted: a live root can schedule work that
  // outlives the test and commits into a torn-down document.
  while (live.length > 0) {
    live.pop()?.();
  }
  // The layer root is cached per document and reused, so clearing body alone
  // would leave a previous test's panel in the next test's document.
  for (const root of document.querySelectorAll("[data-ui-layer-root]")) {
    root.replaceChildren();
  }
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
});

const panel = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-slot="popover-content"]');

const press = (target: EventTarget): void => {
  act(() => {
    target.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
    );
  });
};

const escape = (): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  act(() => {
    document.body.dispatchEvent(event);
  });
  return event;
};

const trigger = (): HTMLButtonElement => {
  const button = document.createElement("button");
  button.textContent = "Open";
  document.body.append(button);
  return button;
};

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

describe("React Popover", () => {
  it("renders a closed, hidden panel under the layer root with no dialog role", () => {
    render(<Popover label="Filters" />);
    const element = panel();
    expect(element).not.toBeNull();
    expect(element?.tagName).toBe("DIV");
    expect(element?.hasAttribute("role")).toBe(false);
    expect(element?.hasAttribute("aria-label")).toBe(false);
    expect(element?.getAttribute("data-state")).toBe("closed");
    expect(element?.hasAttribute("hidden")).toBe(true);
    expect(element?.getAttribute("data-disabled")).toBeNull();
    // The two slots and nothing else: a closed panel renders no content.
    expect(element?.children).toHaveLength(2);
    expect(element?.firstElementChild?.getAttribute("data-slot")).toBe("content");
    expect(element?.lastElementChild?.getAttribute("data-slot")).toBe("panel-content");
    expect(element?.parentElement?.hasAttribute("data-ui-layer-root")).toBe(true);
  });

  it("renders React children into the content slot even while closed", () => {
    render(
      <Popover label="Filters">
        <p data-probe>Content</p>
      </Popover>,
    );
    const element = panel();
    expect(element?.querySelector("[data-probe]")?.textContent).toBe("Content");
    // The description channel is not used, so nothing renders after the slot.
    expect(element?.querySelector("[data-slot='content']")?.childElementCount).toBe(1);
  });

  it("adds the dialog role and its name only while open", () => {
    render(<Popover defaultOpen label="Filters" />);
    const element = panel();
    expect(element?.getAttribute("role")).toBe("dialog");
    expect(element?.getAttribute("aria-label")).toBe("Filters");
    expect(element?.hasAttribute("hidden")).toBe(false);
    expect(element?.getAttribute("data-state")).toBe("open");
  });

  it("renders description children while open and drops them while closed", () => {
    const children: Child[] = [{ tag: "p", children: ["Dispatched"] }];
    const view = render(<Popover open={false} label="Filters" children={children} />);
    expect(panel()?.textContent).toBe("");
    view.rerender(<Popover open label="Filters" children={children} />);
    expect(panel()?.textContent).toBe("Dispatched");
  });

  it("positions against the anchor and repositions on a prop change", () => {
    const anchor = trigger();
    anchor.getBoundingClientRect = () => rect(200, 100, 80, 20);
    const view = render(<Popover defaultOpen anchor={() => anchor} />);
    expect(panel()?.getAttribute("data-placement")).toBe("bottom");
    view.rerender(<Popover defaultOpen anchor={() => anchor} placement="top" />);
    expect(panel()?.getAttribute("data-placement")).toBe("top");
  });

  it("closes on Escape, claims the key and reports it", () => {
    const onOpenChange = vi.fn();
    render(<Popover defaultOpen onOpenChange={onOpenChange} />);
    const event = escape();
    expect(event.defaultPrevented).toBe(true);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("closes on a press outside the panel and leaves a press on the anchor to the host", () => {
    const anchor = trigger();
    render(<Popover defaultOpen anchor={() => anchor} />);
    press(anchor);
    expect(panel()?.getAttribute("data-state")).toBe("open");

    const outside = document.createElement("div");
    document.body.append(outside);
    press(outside);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("refuses to open while disabled and closes an open panel when disabled arrives", () => {
    const onOpenChange = vi.fn();
    const view = render(<Popover defaultOpen onOpenChange={onOpenChange} />);
    expect(panel()?.getAttribute("data-state")).toBe("open");

    view.rerender(<Popover defaultOpen disabled onOpenChange={onOpenChange} />);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(panel()?.getAttribute("data-disabled")).toBe("");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    // Lifting the veto does not reopen an uncontrolled panel: defaultOpen is an
    // initial state, not an intention the primitive keeps retrying.
    view.rerender(<Popover defaultOpen onOpenChange={onOpenChange} />);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("follows a controlled value and reports gestures without applying them", () => {
    const onOpenChange = vi.fn();
    const view = render(<Popover open={false} onOpenChange={onOpenChange} />);
    expect(panel()?.getAttribute("data-state")).toBe("closed");

    view.rerender(<Popover open onOpenChange={onOpenChange} />);
    expect(panel()?.getAttribute("data-state")).toBe("open");

    escape();
    // The panel reports the dismissal; the host's value is still open.
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(panel()?.getAttribute("data-state")).toBe("open");

    view.rerender(<Popover open={false} onOpenChange={onOpenChange} />);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });

  it("claims aria-modal, moves focus into the panel and restores it on close", () => {
    const anchor = trigger();
    anchor.focus();
    const view = render(
      <Popover defaultOpen modal label="Filters">
        <button type="button">First</button>
      </Popover>,
    );
    const element = panel();
    expect(element?.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(element?.querySelector("button"));
    expect(anchor.hasAttribute("inert")).toBe(true);

    view.rerender(
      <Popover open={false} modal label="Filters">
        <button type="button">First</button>
      </Popover>,
    );
    expect(anchor.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(anchor);
  });

  it("moves opening focus to a selector inside the panel", () => {
    render(
      <Popover defaultOpen modal initialFocus="#name" label="Filters">
        <input id="name" aria-label="Name" />
        <button type="button">Apply</button>
      </Popover>,
    );
    expect(document.activeElement).toBe(panel()?.querySelector("#name"));
  });

  it("moves closing focus to an explicit final focus element", () => {
    const anchor = trigger();
    anchor.focus();
    const target = document.createElement("button");
    target.textContent = "After";
    document.body.append(target);
    const view = render(
      <Popover defaultOpen modal finalFocus={target} label="Filters">
        <button type="button">First</button>
      </Popover>,
    );
    expect(document.activeElement).toBe(panel()?.querySelector("button"));

    view.rerender(
      <Popover open={false} modal finalFocus={target} label="Filters">
        <button type="button">First</button>
      </Popover>,
    );
    expect(document.activeElement).toBe(target);
  });

  it("does not claim aria-modal or make the page inert when not modal", () => {
    const anchor = trigger();
    anchor.focus();
    render(
      <Popover defaultOpen>
        <button type="button">First</button>
      </Popover>,
    );
    expect(panel()?.hasAttribute("aria-modal")).toBe(false);
    expect(anchor.hasAttribute("inert")).toBe(false);
  });

  it("hands ref the panel element, and the open prop drives the panel", () => {
    const ref = createRef<HTMLElement>();
    const view = render(<Popover ref={ref} open={false} />);
    expect(ref.current).not.toBeNull();
    expect(ref.current).toBe(panel());
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    view.rerender(<Popover ref={ref} open />);
    expect(panel()?.getAttribute("data-state")).toBe("open");
    view.rerender(<Popover ref={ref} open={false} />);
    expect(panel()?.getAttribute("data-state")).toBe("closed");
  });
});
