// The item on the headless path: the primitive owns the row's hooks and the
// swipe behaviour; React owns every element. These tests pin the markup the
// view-based component produced, the two children channels, and the gesture
// binding.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@bevelo/core";
import { Item, createItemController } from "../src/item";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no PointerEvent; the swipe gesture reads pointerId and coordinates,
// so the tests need the real constructor name (the same polyfill @bevelo/core's
// test setup installs).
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
if (typeof Element !== "undefined" && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** jsdom reports zero widths; the gesture measures, so the test answers. */
function width(element: Element, value: number): void {
  element.getBoundingClientRect = () =>
    ({
      width: value,
      height: 40,
      top: 0,
      left: 0,
      right: value,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

const rowOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>("[data-part=swipe-row]");
  if (found === null) {
    throw new Error("no swipe row");
  }
  return found;
};

const frameOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>("[data-part=swipe-content]");
  if (found === null) {
    throw new Error("no swipe frame");
  }
  return found;
};

describe("Item", () => {
  it("renders a plain row with a leading region, a title, a description and trailing content", () => {
    const view = render(
      <Item
        title="Two-factor authentication"
        description="Ask for a code at each sign-in."
        meta="On"
        leading={<span data-slot="lead">L</span>}
        trailing={<button type="button">Open</button>}
      />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("data-slot")).toBe("item");
    expect(root.getAttribute("data-size")).toBe("md");
    expect(root.getAttribute("data-variant")).toBe("default");
    expect(root.hasAttribute("role")).toBe(false);
    expect(root.hasAttribute("data-selected")).toBe(false);

    const content = root.querySelector("[data-slot=item-content]") as HTMLElement;
    expect(content.children[0]?.getAttribute("data-slot")).toBe("content");
    expect(content.children[1]?.getAttribute("data-slot")).toBe("item-title");
    expect(content.children[1]?.textContent).toBe("Two-factor authentication");
    expect(content.children[2]?.getAttribute("data-slot")).toBe("item-description");

    const leading = root.querySelector("[data-slot=item-leading]");
    expect(leading?.querySelector("[data-slot=lead]")).not.toBeNull();
    const trailing = root.querySelector("[data-slot=item-trailing]");
    expect(trailing?.querySelector("[data-slot=item-meta]")?.textContent).toBe("On");
    expect(trailing?.querySelector("button")?.textContent).toBe("Open");
    view.unmount();
  });

  it("puts React children in the content slot and description children after the description", () => {
    const view = render(
      <Item title="Ada" description="Mathematician">
        <p data-slot="extra">Extra</p>
      </Item>,
    );
    const content = view.container.querySelector("[data-slot=item-content]") as HTMLElement;
    expect(content.querySelector('[data-slot="content"]')?.querySelector("p[data-slot=extra]")).not.toBeNull();
    view.unmount();

    const described: readonly Child[] = [{ tag: "em", attrs: { "data-slot": "note" }, children: ["more"] }];
    const second = render(<Item title="Ada" description="Mathematician" children={described} />);
    const region = second.container.querySelector("[data-slot=item-content]") as HTMLElement;
    expect(region.querySelector("[data-slot=content]")?.childElementCount).toBe(0);
    expect(region.querySelector("em[data-slot=note]")?.textContent).toBe("more");
    // The description is still before the description children.
    expect(region.children[2]?.getAttribute("data-slot")).toBe("item-description");
    expect(region.children[3]?.tagName).toBe("EM");
    second.unmount();
  });

  it("renders description lists in the leading and trailing regions", () => {
    const view = render(
      <Item
        leading={[{ tag: "span", attrs: { "data-slot": "icon" }, children: ["L"] }]}
        trailing={[{ tag: "span", attrs: { "data-slot": "chevron" }, children: ["›"] }]}
      />,
    );
    expect(view.container.querySelector("[data-slot=item-leading] [data-slot=icon]")).not.toBeNull();
    expect(
      view.container.querySelector("[data-slot=item-trailing] [data-slot=chevron]"),
    ).not.toBeNull();
    view.unmount();
  });

  it("reports selection, disability, size and variant as styling facts", () => {
    const view = render(<Item selected disabled size="sm" variant="muted" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.hasAttribute("data-selected")).toBe(true);
    expect(root.hasAttribute("data-disabled")).toBe(true);
    expect(root.getAttribute("data-size")).toBe("sm");
    expect(root.getAttribute("data-variant")).toBe("muted");
    view.unmount();
  });

  it("is a flat row without actions and a swipe row with them", () => {
    const view = render(<Item title="Ada" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.hasAttribute("data-swipe")).toBe(false);
    expect(root.querySelector("[data-part=swipe-row]")).toBeNull();
    view.unmount();

    const actions: readonly Child[] = [{ tag: "button", children: ["Delete"] }];
    const swipe = render(<Item title="Ada" actionsEnd={actions} />);
    const swipeRoot = swipe.container.firstElementChild as HTMLElement;
    expect(swipeRoot.hasAttribute("data-swipe")).toBe(true);
    const row = rowOf(swipe.container);
    expect(row.querySelector("[data-part=swipe-content] [data-slot=item-content]")).not.toBeNull();
    expect(row.querySelector('[data-part="swipe-actions"][data-side="end"]')?.textContent).toBe(
      "Delete",
    );
    swipe.unmount();
  });

  it("opens the tray with the arrow keys and closes it with Escape", async () => {
    const view = render(
      <Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} />,
    );
    const row = rowOf(view.container);
    const frame = frameOf(view.container);
    width(row, 200);
    width(row.querySelector("[data-part=swipe-actions]") as Element, 80);

    act(() => {
      frame.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    await act(settle);
    expect(row.getAttribute("data-swipe-open")).toBe("end");
    expect(row.style.getPropertyValue("--swipe-rest")).toBe("-80px");

    act(() => {
      row.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    await act(settle);
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
    view.unmount();
  });

  it("binds when actions appear on update", async () => {
    const view = render(<Item title="Ada" />);
    view.rerender(<Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} />);
    const row = rowOf(view.container);
    const frame = frameOf(view.container);
    width(row, 200);
    width(row.querySelector("[data-part=swipe-actions]") as Element, 80);

    act(() => {
      frame.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    await act(settle);
    expect(row.getAttribute("data-swipe-open")).toBe("end");
    view.unmount();
  });

  it("exposes the row through the ref and the behaviour through a controller", () => {
    const ref = createRef<HTMLElement>();
    const swipe = createItemController();
    const view = render(<Item ref={ref} controller={swipe} title="Ada" actionsEnd={["Delete"]} />);
    expect(ref.current).toBe(view.container.firstElementChild);
    // A verb on the attached api reaches the live behaviour instead of throwing
    // the controller's "not mounted" error.
    expect(() => swipe.close()).not.toThrow();
    view.unmount();
    expect(() => swipe.close()).toThrow(/not mounted/);
  });

  it("runs onFullSwipe on a full drag", async () => {
    const onFullSwipe = vi.fn(() => true);
    const view = render(
      <Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} onFullSwipe={onFullSwipe} />,
    );
    const row = rowOf(view.container);
    const frame = frameOf(view.container);
    width(row, 200);
    width(row.querySelector("[data-part=swipe-actions]") as Element, 80);

    const pointer = (target: EventTarget, type: string, clientX: number): void => {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY: 10,
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
        }),
      );
    };
    act(() => {
      pointer(frame, "pointerdown", 300);
      pointer(document.body, "pointermove", 100);
      pointer(document.body, "pointerup", 100);
    });
    await act(settle);
    expect(onFullSwipe).toHaveBeenCalledWith("", "end", expect.anything());
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
    view.unmount();
  });

  it("writes the host's channels onto the row", () => {
    const view = render(<Item className="row" style={{ padding: 4 }} data-testid="row" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.className).toBe("row");
    expect(root.style.padding).toBe("4px");
    expect(root.getAttribute("data-testid")).toBe("row");
    view.unmount();
  });
});

describe("Item server render", () => {
  it("renders the flat row on the server", () => {
    const html = renderToStaticMarkup(<Item title="Ada" description="Mathematician" meta="2m" />);
    expect(html).toContain('data-slot="item"');
    expect(html).toContain('data-slot="item-title"');
    expect(html).toContain('data-slot="item-description"');
    expect(html).toContain('data-slot="item-meta"');
    expect(html).not.toContain("data-part=\"swipe-row\"");
  });

  it("renders the swipe structure on the server", () => {
    const html = renderToStaticMarkup(
      <Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} />,
    );
    expect(html).toContain('data-part="swipe-row"');
    expect(html).toContain('data-part="swipe-content"');
    expect(html).toContain('data-side="end"');
    expect(html).toContain("Delete");
  });
});
