// `Sortable` on the headless path: the primitive owns the machine, the sensors,
// the keyboard step and the ARIA wiring; React owns every element. These tests
// pin the markup and the controlled contract, and exercise the adapter's element
// seam (root attach + per-row refs) end to end.

import { createRef } from "react";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Sortable } from "../src/sortable";
import type { SortableProps } from "../src/sortable";
import type { SortableItem } from "@bevelo/core";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no PointerEvent; the component reads pointerType/pointerId/isPrimary.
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

const ITEMS: readonly SortableItem[] = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
  { id: "c", label: "Gamma" },
];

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

function list(view: HTMLElement): HTMLElement {
  const found = view.querySelector<HTMLElement>('[role="list"]');
  if (found === null) throw new Error("no list");
  return found;
}

function row(view: HTMLElement, id: string): HTMLElement {
  const found = view.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) throw new Error(`no row "${id}"`);
  return found;
}

function instructions(view: HTMLElement): HTMLElement {
  const found = view.querySelector<HTMLElement>('[data-part="instructions"]');
  if (found === null) throw new Error("no instructions");
  return found;
}

function tabbable(view: HTMLElement): Element[] {
  return [...view.querySelectorAll('[tabindex="0"]')];
}

/** The translate the drag engine writes through its `--bevelo-drag-*` properties. */
function translateOf(element: Element): { x: number; y: number } | undefined {
  const style = (element as HTMLElement).style;
  const x = style.getPropertyValue("--bevelo-drag-x");
  const y = style.getPropertyValue("--bevelo-drag-y");
  if (x === "" && y === "") return undefined;
  return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 };
}

/** The drag engine reads moves and writes its paint in animation frames. */
async function frames(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

/** jsdom lays nothing out, so a test declares the geometry: 40px rows, painted with the engine's translate. */
function stubLayout(view: HTMLElement, size = 40): void {
  const height = ITEMS.length * size;
  list(view).getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, width: 100, height, right: 100, bottom: height, toJSON: () => ({}) }) as DOMRect;
  ITEMS.forEach((item, index) => {
    const element = row(view, item.id);
    element.getBoundingClientRect = () => {
      const by = translateOf(element) ?? { x: 0, y: 0 };
      const y = index * size + by.y;
      return { x: by.x, y, top: y, left: by.x, width: 100, height: size, right: 100 + by.x, bottom: y + size, toJSON: () => ({}) } as DOMRect;
    };
  });
}

function pointer(
  type: string,
  target: Element,
  at: { clientX: number; clientY: number },
  pointerId = 1,
): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, ...at }),
    );
  });
}

function key(target: Element, name: string): void {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    );
  });
}

function reorder(ids: readonly string[]): SortableItem[] {
  return ids.map((id) => ITEMS.find((entry) => entry.id === id) ?? { id, label: id });
}

/** Presses `fromId`, travels past the activation distance and over `toId`. */
function dragPast(view: HTMLElement, fromId: string, toId: string): HTMLElement {
  const element = row(view, fromId);
  const toIndex = ITEMS.findIndex((entry) => entry.id === toId);
  pointer("pointerdown", element, { clientX: 20, clientY: 20 });
  pointer("pointermove", element, { clientX: 20, clientY: 30 });
  // Past the target row's midpoint.
  pointer("pointermove", element, { clientX: 20, clientY: 40 + toIndex * 40 });
  return element;
}

const base = (extra: Partial<SortableProps> = {}): SortableProps => ({
  items: ITEMS,
  reducedMotion: true,
  ...extra,
});

describe("Sortable", () => {
  it("renders the list, the instructions and one row per item", () => {
    const view = render(<Sortable {...base({ label: "Sections" })} />);
    const root = list(view.container);
    expect(view.container.firstElementChild).toBe(root);
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.hasAttribute("data-disabled")).toBe(false);
    expect(root.children).toHaveLength(5);
    expect(root.firstElementChild).toBe(instructions(view.container));

    expect(row(view.container, "a").getAttribute("role")).toBe("listitem");
    expect(row(view.container, "a").textContent).toBe("Alpha");
    expect(row(view.container, "b").textContent).toBe("Beta");
    expect(tabbable(view.container)).toHaveLength(1);
    expect(tabbable(view.container)[0]?.getAttribute("data-id")).toBe("a");
    view.unmount();
  });

  it("renders rich row content and exposes handle props without primitive wiring", () => {
    const richItems = [
      { id: "a", label: "Alpha", detail: "first" },
      { id: "b", label: "Beta", detail: "second" },
      { id: "c", label: "Gamma", detail: "third" },
    ];
    const view = render(
      <Sortable
        items={richItems}
        handleOnly
        reducedMotion
        renderItem={(item, state, { handleProps }) => (
          <>
            <span {...handleProps} className="grip">
              grip
            </span>
            <span>{item.label}:{item.detail}:{String(state.index)}</span>
          </>
        )}
      />,
    );
    const handle = row(view.container, "a").querySelector<HTMLElement>('[data-part="handle"]');
    expect(handle).not.toBeNull();
    expect(handle?.getAttribute("data-handle-for")).toBe("a");
    expect(handle?.className).toBe("grip");
    expect(row(view.container, "a").textContent).toContain("Alpha:first:0");

    stubLayout(view.container);
    pointer("pointerdown", row(view.container, "a"), { clientX: 20, clientY: 20 });
    pointer("pointermove", row(view.container, "a"), { clientX: 20, clientY: 40 });
    expect(list(view.container).getAttribute("data-state")).toBe("idle");
    pointer("pointerup", row(view.container, "a"), { clientX: 20, clientY: 40 });

    pointer("pointerdown", handle!, { clientX: 20, clientY: 20 });
    pointer("pointermove", handle!, { clientX: 20, clientY: 40 });
    expect(list(view.container).getAttribute("data-state")).toBe("dragging");
    key(row(view.container, "a"), "Escape");
    view.unmount();
  });

  it("extends the hit frame for handles outside the list bounds", async () => {
    const onReorder = vi.fn();
    const view = render(
      <Sortable
        {...base({
          handleOnly: true,
          hitSlop: { left: 40 },
          onReorder,
        })}
        renderItem={(item, _state, { handleProps }) => (
          <>
            <span {...handleProps}>grip</span>
            {item.label}
          </>
        )}
      />,
    );
    stubLayout(view.container);
    const handle = row(view.container, "a").querySelector<HTMLElement>('[data-part="handle"]');
    expect(handle).not.toBeNull();
    pointer("pointerdown", handle!, { clientX: -32, clientY: 20 });
    pointer("pointermove", handle!, { clientX: -32, clientY: 30 });
    pointer("pointermove", handle!, { clientX: -32, clientY: 80 });
    await frames();
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");
    pointer("pointerup", handle!, { clientX: -32, clientY: 80 });
    await frames();
    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"], ["a"]);
    view.unmount();
  });

  it("applies itemClassName to generated rows", () => {
    const view = render(<Sortable {...base({ itemClassName: (item) => `row-${item.id}` })} />);
    expect(row(view.container, "a").className).toContain("row-a");
    expect(row(view.container, "b").className).toContain("row-b");
    view.unmount();
  });

  it("uses item labels in keyboard announcements", () => {
    const view = render(<Sortable {...base()} />);
    key(row(view.container, "a"), " ");
    expect(view.container.querySelector('[data-part="announcer"]')?.textContent).toContain("Picked up Alpha");
    key(row(view.container, "a"), "Escape");
    view.unmount();
  });

  it("describes the list and every row with the instructions element", () => {
    const view = render(<Sortable {...base({ id: "sections" })} />);
    const element = instructions(view.container);
    expect(element.getAttribute("id")).toBe("sections-instructions");
    expect(element.textContent).toContain("Space");
    expect(element.getAttribute("style")).toContain("position: absolute");
    expect(list(view.container).getAttribute("aria-describedby")).toBe(
      "sections-instructions",
    );
    for (const item of ITEMS) {
      expect(row(view.container, item.id).getAttribute("aria-describedby")).toBe(
        "sections-instructions",
      );
    }
    view.unmount();
  });

  it("lets the host word the instructions and follows an update", () => {
    const view = render(<Sortable {...base({ keyboardInstructions: "Space lifts." })} />);
    expect(instructions(view.container).textContent).toBe("Space lifts.");
    view.rerender(
      <Sortable {...base({ keyboardInstructions: "Space lifts a section." })} />,
    );
    expect(instructions(view.container).textContent).toBe("Space lifts a section.");
    view.unmount();
  });

  it("moves the roving tab stop with the arrows", () => {
    const view = render(<Sortable {...base()} />);
    key(row(view.container, "a"), "ArrowDown");
    expect(tabbable(view.container)[0]?.getAttribute("data-id")).toBe("b");
    expect(document.activeElement).toBe(row(view.container, "b"));
    key(row(view.container, "b"), "ArrowUp");
    expect(tabbable(view.container)[0]?.getAttribute("data-id")).toBe("a");
    view.unmount();
  });

  it("reorders on drop and reports the order once", async () => {
    const onReorder = vi.fn();
    const view = render(<Sortable {...base({ onReorder })} />);
    stubLayout(view.container);
    const element = dragPast(view.container, "a", "b");
    await frames();

    expect(element.getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");
    // The press point stays under the pointer.
    expect(translateOf(element)).toEqual({ x: 0, y: 60 });
    expect(translateOf(row(view.container, "b"))).toEqual({ x: 0, y: -40 });

    pointer("pointerup", element, { clientX: 20, clientY: 80 });
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"], ["a"]);
    expect(list(view.container).getAttribute("data-state")).not.toBe("dragging");
    view.unmount();
  });

  it("does not reorder the DOM until the host adopts the order", async () => {
    const onReorder = vi.fn();
    const view = render(<Sortable {...base({ onReorder })} />);
    stubLayout(view.container);
    const element = dragPast(view.container, "a", "b");
    await frames();
    pointer("pointerup", element, { clientX: 20, clientY: 80 });
    await frames();

    const ids = (): string[] =>
      [...view.container.querySelectorAll("[data-id]")].map(
        (node) => node.getAttribute("data-id") ?? "",
      );
    expect(ids()).toEqual(["a", "b", "c"]);
    // The prospective arrangement is held while the host owes the order.
    expect(translateOf(row(view.container, "b"))).toEqual({ x: 0, y: -40 });

    view.rerender(<Sortable {...base({ onReorder, items: reorder(["b", "a", "c"]) })} />);
    expect(ids()).toEqual(["b", "a", "c"]);
    await frames();
    expect(translateOf(row(view.container, "b"))).toBeUndefined();
    expect(list(view.container).getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("lifts, moves and drops with the keyboard", async () => {
    const onReorder = vi.fn();
    const view = render(<Sortable {...base({ onReorder })} />);
    stubLayout(view.container);
    key(row(view.container, "a"), " ");
    expect(list(view.container).getAttribute("data-state")).toBe("dragging");
    expect(row(view.container, "a").getAttribute("data-dragging")).toBe("");

    key(row(view.container, "a"), "ArrowDown");
    await frames();
    expect(translateOf(row(view.container, "a"))).toEqual({ x: 0, y: 40 });
    expect(translateOf(row(view.container, "b"))).toEqual({ x: 0, y: -40 });
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");

    key(row(view.container, "a"), " ");
    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"], ["a"]);
    expect(list(view.container).getAttribute("data-state")).not.toBe("dragging");

    view.rerender(<Sortable {...base({ onReorder, items: reorder(["b", "a", "c"]) })} />);
    expect(row(view.container, "a").getAttribute("tabindex")).toBe("0");
    expect(row(view.container, "b").getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("cancels a pointer drag on Escape without reordering", async () => {
    const onReorder = vi.fn();
    const view = render(<Sortable {...base({ onReorder })} />);
    stubLayout(view.container);
    const element = dragPast(view.container, "a", "b");
    await frames();
    key(element, "Escape");
    await frames();
    expect(onReorder).not.toHaveBeenCalled();
    expect(list(view.container).getAttribute("data-state")).toBe("idle");
    expect(translateOf(element)).toBeUndefined();
    expect(translateOf(row(view.container, "b"))).toBeUndefined();
    view.unmount();
  });

  it("refuses to drag while disabled", () => {
    const onReorder = vi.fn();
    const view = render(<Sortable {...base({ onReorder, disabled: true })} />);
    stubLayout(view.container);
    expect(list(view.container).getAttribute("data-disabled")).toBe("");
    expect(tabbable(view.container)).toHaveLength(0);
    dragPast(view.container, "a", "b");
    pointer("pointerup", row(view.container, "a"), { clientX: 20, clientY: 70 });
    expect(list(view.container).getAttribute("data-state")).toBe("idle");
    expect(onReorder).not.toHaveBeenCalled();
    view.unmount();
  });

  it("forwards the host's element channels to the list", () => {
    const ref = createRef<HTMLDivElement>();
    const view = render(
      <Sortable
        {...base()}
        ref={ref}
        className="sections"
        style={{ maxHeight: 200 }}
        data-testid="list"
        aria-orientation="vertical"
      />,
    );
    const root = list(view.container);
    expect(ref.current).toBe(root);
    expect(root.className).toBe("sections");
    expect(root.style.maxHeight).toBe("200px");
    expect(root.getAttribute("data-testid")).toBe("list");
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
    view.unmount();
  });

  it("replaces the list element with render while keeping the behaviour", () => {
    const view = render(
      <Sortable
        {...base({
          render: (partProps, state) => (
            <section {...partProps} data-host-phase={state.phase} />
          ),
        })}
      />,
    );
    const root = view.container.querySelector<HTMLElement>("section");
    expect(root).not.toBeNull();
    expect(root?.getAttribute("role")).toBe("list");
    expect(root?.getAttribute("data-host-phase")).toBe("idle");
    expect(root?.querySelectorAll("[data-id]")).toHaveLength(3);
    view.unmount();
  });
});
