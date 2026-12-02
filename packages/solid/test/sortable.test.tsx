// The legacy `Sortable` on Solid's headless path. The primitive owns the machine,
// the sensors, the keyboard step and the ARIA wiring; Solid owns every element.
// These tests pin the view-based component's markup and the controlled contract,
// and drive the adapter's element seam (root attach + per-row refs) end to end.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { SortableItem } from "@bevelo/core";
import { Sortable } from "../src/sortable";
import type { SortableProps } from "../src/sortable";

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

let dispose: (() => void) | undefined;
let container: HTMLDivElement | undefined;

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

function translateOf(element: Element): { x: number; y: number } | undefined {
  const match = /translate(?:3d)?\((-?[\d.]+)px, (-?[\d.]+)px/.exec(
    (element as HTMLElement).style.transform,
  );
  if (match === null) return undefined;
  return { x: Number(match[1]), y: Number(match[2]) };
}

/** jsdom lays nothing out, so a test declares the geometry: 40px rows. */
function stubLayout(view: HTMLElement, size = 40): void {
  ITEMS.forEach((item, index) => {
    row(view, item.id).getBoundingClientRect = () =>
      ({
        x: 0,
        y: index * size,
        top: index * size,
        left: 0,
        width: 100,
        height: size,
        right: 100,
        bottom: index * size + size,
        toJSON: () => ({}),
      }) as DOMRect;
  });
}

function pointer(
  type: string,
  target: Element,
  at: { clientX: number; clientY: number },
  pointerId = 1,
): void {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, ...at }),
  );
}

function key(target: Element, name: string): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );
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
  pointer("pointermove", element, { clientX: 20, clientY: 30 + toIndex * 40 });
  return element;
}

const BASE: SortableProps = { items: ITEMS, reducedMotion: true };

describe("Sortable (Solid)", () => {
  it("renders the list, the instructions and one row per item", () => {
    const view = renderView(() => <Sortable {...BASE} label="Sections" />);
    const root = list(view);
    expect(view.firstElementChild).toBe(root);
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.hasAttribute("data-disabled")).toBe(false);
    expect(root.children).toHaveLength(5);
    expect(root.firstElementChild).toBe(instructions(view));

    expect(row(view, "a").getAttribute("role")).toBe("listitem");
    expect(row(view, "a").textContent).toBe("Alpha");
    expect(tabbable(view)).toHaveLength(1);
    expect(tabbable(view)[0]?.getAttribute("data-id")).toBe("a");
  });

  it("describes the list and every row with the instructions element", () => {
    const view = renderView(() => <Sortable {...BASE} id="sections" />);
    const element = instructions(view);
    expect(element.getAttribute("id")).toBe("sections-instructions");
    expect(element.textContent).toContain("Space");
    expect(element.getAttribute("style")).toContain("position: absolute");
    expect(list(view).getAttribute("aria-describedby")).toBe("sections-instructions");
    for (const item of ITEMS) {
      expect(row(view, item.id).getAttribute("aria-describedby")).toBe(
        "sections-instructions",
      );
    }
  });

  it("follows a host update to the keyboard instructions", () => {
    const [text, setText] = createSignal("Space lifts.");
    const view = renderView(() => <Sortable {...BASE} keyboardInstructions={text()} />);
    expect(instructions(view).textContent).toBe("Space lifts.");
    setText("Space lifts a section.");
    expect(instructions(view).textContent).toBe("Space lifts a section.");
  });

  it("moves the roving tab stop with the arrows", () => {
    const view = renderView(() => <Sortable {...BASE} />);
    key(row(view, "a"), "ArrowDown");
    expect(tabbable(view)[0]?.getAttribute("data-id")).toBe("b");
    expect(document.activeElement).toBe(row(view, "b"));
    key(row(view, "b"), "ArrowUp");
    expect(tabbable(view)[0]?.getAttribute("data-id")).toBe("a");
  });

  it("reorders on drop and reports the order once", () => {
    const onReorder = vi.fn();
    const view = renderView(() => <Sortable {...BASE} onReorder={onReorder} />);
    stubLayout(view);
    const element = dragPast(view, "a", "b");

    expect(element.getAttribute("data-dragging")).toBe("");
    expect(row(view, "b").getAttribute("data-over")).toBe("");
    expect(translateOf(element)).toEqual({ x: 0, y: 50 });
    expect(translateOf(row(view, "b"))).toEqual({ x: 0, y: -40 });

    pointer("pointerup", element, { clientX: 20, clientY: 70 });
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(list(view).getAttribute("data-state")).toBe("idle");
  });

  it("does not reorder the DOM until the host adopts the order", () => {
    const [items, setItems] = createSignal<readonly SortableItem[]>(ITEMS);
    const onReorder = vi.fn((ids: string[]) => {
      // Adopt inside the callback, as a host that owns the order does.
      setItems(reorder(ids));
    });
    const view = renderView(() => (
      <Sortable {...BASE} items={items()} onReorder={onReorder} />
    ));
    stubLayout(view);
    const element = dragPast(view, "a", "b");
    pointer("pointerup", element, { clientX: 20, clientY: 70 });

    const ids = (): string[] =>
      [...view.querySelectorAll("[data-id]")].map(
        (node) => node.getAttribute("data-id") ?? "",
      );
    expect(ids()).toEqual(["b", "a", "c"]);
    expect(translateOf(row(view, "b"))).toBeUndefined();
  });

  it("moves existing rows when the host adopts with the same item objects", () => {
    const [items, setItems] = createSignal<readonly SortableItem[]>(ITEMS);
    const byId = new Map(ITEMS.map((item) => [item.id, item]));
    const onReorder = vi.fn((ids: string[]) => {
      // The same objects: `<For>` moves the existing nodes instead of replacing
      // them, which is the path the primitive's id -> element map must survive.
      setItems(ids.map((id) => byId.get(id) ?? { id, label: id }));
    });
    const view = renderView(() => (
      <Sortable {...BASE} items={items()} onReorder={onReorder} />
    ));
    stubLayout(view);
    const before = row(view, "a");
    const element = dragPast(view, "a", "b");
    pointer("pointerup", element, { clientX: 20, clientY: 70 });

    const ids = [...view.querySelectorAll("[data-id]")].map(
      (node) => node.getAttribute("data-id") ?? "",
    );
    expect(ids).toEqual(["b", "a", "c"]);
    expect(row(view, "a")).toBe(before);
    expect(translateOf(row(view, "b"))).toBeUndefined();
  });

  it("lifts, moves and drops with the keyboard", () => {
    const onReorder = vi.fn();
    const view = renderView(() => <Sortable {...BASE} onReorder={onReorder} />);
    stubLayout(view);
    key(row(view, "a"), " ");
    expect(list(view).getAttribute("data-state")).toBe("dragging");
    expect(row(view, "a").getAttribute("data-dragging")).toBe("");

    key(row(view, "a"), "ArrowDown");
    expect(translateOf(row(view, "a"))).toEqual({ x: 0, y: 40 });
    expect(translateOf(row(view, "b"))).toEqual({ x: 0, y: -40 });
    expect(row(view, "b").getAttribute("data-over")).toBe("");

    key(row(view, "a"), " ");
    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(list(view).getAttribute("data-state")).toBe("idle");
  });

  it("cancels a pointer drag on Escape without reordering", () => {
    const onReorder = vi.fn();
    const view = renderView(() => <Sortable {...BASE} onReorder={onReorder} />);
    stubLayout(view);
    const element = dragPast(view, "a", "b");
    key(element, "Escape");
    expect(onReorder).not.toHaveBeenCalled();
    expect(list(view).getAttribute("data-state")).toBe("idle");
    expect(element.style.transform).toBe("");
  });

  it("forwards the host's element channels to the list", () => {
    let captured: HTMLElement | null = null;
    const view = renderView(() => (
      <Sortable
        {...BASE}
        ref={(node: HTMLElement | null) => {
          captured = node;
        }}
        class="sections"
        style={{ "max-height": "200px" }}
        data-testid="list"
        aria-orientation="vertical"
      />
    ));
    const root = list(view);
    expect(captured).toBe(root);
    expect(root.className).toBe("sections");
    expect(root.style.maxHeight).toBe("200px");
    expect(root.getAttribute("data-testid")).toBe("list");
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
  });

  it("replaces the list element with render while keeping the behaviour", () => {
    const view = renderView(() => (
      <Sortable
        {...BASE}
        render={(partProps, state) => (
          <section {...partProps} data-host-phase={state.phase} />
        )}
      />
    ));
    const root = view.querySelector<HTMLElement>("section");
    expect(root).not.toBeNull();
    expect(root?.getAttribute("role")).toBe("list");
    expect(root?.getAttribute("data-host-phase")).toBe("idle");
    expect(root?.querySelectorAll("[data-id]")).toHaveLength(3);
  });
});
