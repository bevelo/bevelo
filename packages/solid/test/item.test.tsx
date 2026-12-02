// The item on Solid's headless path: the primitive owns the row's hooks and the
// swipe behaviour; Solid owns every element. These tests pin the markup, the
// children channels and the gesture binding, including the reactive switch
// between the flat row and the swipe row.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { Child } from "@bevelo/core";
import { Item } from "../src/item";

// jsdom has no PointerEvent; the swipe gesture reads pointerId and coordinates.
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
  document.body.innerHTML = "";
  container = undefined;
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

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

describe("Solid Item", () => {
  it("renders a plain row with a leading region, a title, a description and trailing content", () => {
    const view = renderView(() => (
      <Item
        title="Two-factor authentication"
        description="Ask for a code at each sign-in."
        meta="On"
        leading={<span data-slot="lead">L</span>}
        trailing={<button type="button">Open</button>}
      />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("data-slot")).toBe("item");
    expect(root.getAttribute("data-size")).toBe("md");
    expect(root.hasAttribute("role")).toBe(false);

    const content = root.querySelector("[data-slot=item-content]") as HTMLElement;
    expect(content.children[0]?.getAttribute("data-slot")).toBe("content");
    expect(content.children[1]?.getAttribute("data-slot")).toBe("item-title");
    expect(content.children[2]?.getAttribute("data-slot")).toBe("item-description");
    expect(root.querySelector("[data-slot=item-leading] [data-slot=lead]")).not.toBeNull();
    expect(root.querySelector("[data-slot=item-trailing] [data-slot=item-meta]")?.textContent).toBe(
      "On",
    );
    expect(root.querySelector("[data-slot=item-trailing] button")?.textContent).toBe("Open");
  });

  it("puts Solid children in the content slot and description children after the description", () => {
    const first = renderView(() => (
      <Item title="Ada" description="Mathematician">
        <p data-slot="extra">Extra</p>
      </Item>
    ));
    expect(
      first.querySelector('[data-slot="content"] p[data-slot=extra]'),
    ).not.toBeNull();
    dispose?.();

    const described: readonly Child[] = [{ tag: "em", attrs: { "data-slot": "note" }, children: ["more"] }];
    const second = renderView(() => <Item title="Ada" description="Mathematician" children={described} />);
    const region = second.querySelector("[data-slot=item-content]") as HTMLElement;
    expect(region.children[2]?.getAttribute("data-slot")).toBe("item-description");
    expect(region.children[3]?.tagName).toBe("EM");
  });

  it("reports selection, disability, size and variant as styling facts", () => {
    const view = renderView(() => <Item selected disabled size="sm" variant="muted" />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.hasAttribute("data-selected")).toBe(true);
    expect(root.hasAttribute("data-disabled")).toBe(true);
    expect(root.getAttribute("data-size")).toBe("sm");
    expect(root.getAttribute("data-variant")).toBe("muted");
  });

  it("is a flat row without actions and a swipe row with them", () => {
    const flat = renderView(() => <Item title="Ada" />);
    const root = flat.firstElementChild as HTMLElement;
    expect(root.hasAttribute("data-swipe")).toBe(false);
    expect(root.querySelector("[data-part=swipe-row]")).toBeNull();
    dispose?.();

    const swipe = renderView(() => <Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} />);
    const swipeRoot = swipe.firstElementChild as HTMLElement;
    expect(swipeRoot.hasAttribute("data-swipe")).toBe(true);
    const row = rowOf(swipe);
    expect(row.querySelector("[data-part=swipe-content] [data-slot=item-content]")).not.toBeNull();
    expect(row.querySelector('[data-part="swipe-actions"][data-side="end"]')?.textContent).toBe(
      "Delete",
    );
  });

  it("opens the tray with the arrow keys and closes it with Escape", async () => {
    const view = renderView(() => (
      <Item title="Ada" actionsEnd={[{ tag: "button", children: ["Delete"] }]} />
    ));
    const row = rowOf(view);
    const frame = frameOf(view);
    width(row, 200);
    width(row.querySelector("[data-part=swipe-actions]") as Element, 80);

    key(frame, "ArrowRight");
    await settle();
    expect(row.getAttribute("data-swipe-open")).toBe("end");
    expect(row.style.getPropertyValue("--swipe-rest")).toBe("-80px");

    key(row, "Escape");
    await settle();
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
  });

  it("binds when actions appear on update and swaps the structure", async () => {
    const [actions, setActions] = createSignal<readonly Child[]>([]);
    const view = renderView(() => <Item title="Ada" actionsEnd={actions()} />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.querySelector("[data-part=swipe-row]")).toBeNull();

    setActions([{ tag: "button", children: ["Delete"] }]);
    const row = rowOf(view);
    const frame = frameOf(view);
    width(row, 200);
    width(row.querySelector("[data-part=swipe-actions]") as Element, 80);
    // The binding effect re-ran for the new structure.
    await settle();

    key(frame, "ArrowRight");
    await settle();
    expect(row.getAttribute("data-swipe-open")).toBe("end");

    // Removing the actions releases the bind with the structure.
    setActions([]);
    expect(root.querySelector("[data-part=swipe-row]")).toBeNull();
    setActions([{ tag: "button", children: ["Delete"] }]);
    const again = rowOf(view);
    const againFrame = frameOf(view);
    width(again, 200);
    width(again.querySelector("[data-part=swipe-actions]") as Element, 80);
    await settle();
    key(againFrame, "ArrowRight");
    await settle();
    expect(again.getAttribute("data-swipe-open")).toBe("end");
  });

  it("runs onFullSwipe on a full drag", async () => {
    const onFullSwipe = vi.fn(() => true);
    const view = renderView(() => (
      <Item
        title="Ada"
        actionsEnd={[{ tag: "button", children: ["Delete"] }]}
        onFullSwipe={onFullSwipe}
      />
    ));
    const row = rowOf(view);
    const frame = frameOf(view);
    width(row, 200);
    width(row.querySelector("[data-part=swipe-actions]") as Element, 80);
    await settle();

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
    pointer(frame, "pointerdown", 300);
    pointer(document.body, "pointermove", 100);
    pointer(document.body, "pointerup", 100);
    await settle();
    expect(onFullSwipe).toHaveBeenCalledWith("", "end", expect.anything());
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
  });

  it("writes the host's channels onto the row", () => {
    const view = renderView(() => <Item class="row" style={{ padding: "4px" }} data-testid="row" />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.className).toBe("row");
    expect(root.style.padding).toBe("4px");
    expect(root.getAttribute("data-testid")).toBe("row");
  });
});
