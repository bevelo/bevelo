// The sortable composition on React: the host composes the rows, React
// normalizes DOM input and owns capture/focus/measurement, and the primitive
// answers with state plus declarative part attributes.


/** Freezes the vertical travel at the drag's origin. */
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SortableAnnouncer,
  SortableHandle,
  SortableInstructions,
  SortableItem,
  SortableRoot,
} from "../src/sortable-root";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

const ROW = 40;
const ITEMS = ["a", "b", "c"] as const;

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

function list(items: readonly string[] = ITEMS, onSortChange?: (ids: string[]) => void) {
  return (
    <SortableRoot items={items} label="Sections" id="sections" onSortChange={onSortChange}>
      <SortableInstructions />
      {items.map((id, index) => (
        <SortableItem index={index} itemId={id} key={id}>
          Row {id}
        </SortableItem>
      ))}
    </SortableRoot>
  );
}

function rootOf(view: HTMLElement): HTMLElement {
  const found = view.querySelector<HTMLElement>('[role="list"]');
  if (found === null) throw new Error("no list");
  return found;
}

function row(view: HTMLElement, id: string): HTMLElement {
  const found = view.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) throw new Error(`no row ${id}`);
  return found;
}

function idsIn(view: HTMLElement): string[] {
  return [...view.querySelectorAll("[data-id]")].map((node) => node.getAttribute("data-id") ?? "");
}

/** The translate the drag engine writes through its `--bevelo-drag-*` properties. */
function translateOf(element: HTMLElement): { x: number; y: number } | undefined {
  const x = element.style.getPropertyValue("--bevelo-drag-x");
  const y = element.style.getPropertyValue("--bevelo-drag-y");
  return x === "" && y === "" ? undefined : { x: parseFloat(x) || 0, y: parseFloat(y) || 0 };
}

/** The drag engine reads moves and writes its paint in animation frames. */
async function frames(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

function box(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, top: y, left: x, width, height, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

/** Declares the geometry jsdom lacks: rows painted with the engine's translate, and the list box. */
function stubRows(view: HTMLElement, ids: readonly string[], at: (index: number) => { x: number; y: number }, horizontal = false): void {
  const length = ids.length * ROW;
  rootOf(view).getBoundingClientRect = () => (horizontal ? box(0, 0, length, ROW) : box(0, 0, 160, length));
  for (const [index, id] of ids.entries()) {
    const element = row(view, id);
    element.getBoundingClientRect = () => {
      const by = translateOf(element) ?? { x: 0, y: 0 };
      const { x, y } = at(index);
      return box(x + by.x, y + by.y, horizontal ? ROW : 160, ROW);
    };
  }
}

function stubLayout(view: HTMLElement): void {
  stubRows(view, ITEMS, (index) => ({ x: 0, y: index * ROW }));
}

function stubHorizontalLayout(view: HTMLElement): void {
  stubRows(view, ITEMS, (index) => ({ x: index * ROW, y: 0 }), true);
}

function pointer(
  type: string,
  target: Element,
  at: { clientX: number; clientY: number; timeStamp?: number },
  init: PointerEventInit = {},
): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        button: 0,
        isPrimary: true,
        pointerType: "mouse",
        ...at,
        ...init,
      }),
    );
  });
}

function key(target: Element, name: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}

// Past c's midpoint (100): the press point stays under the pointer, so the pointer at 120
// puts the row's centre 20px past it.
function dragAToC(view: HTMLElement): HTMLElement {
  const element = row(view, "a");
  pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
  pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
  pointer("pointermove", element, { clientX: 20, clientY: 120, timeStamp: 1032 });
  return element;
}

describe("SortableRoot composition", () => {
  it("renders the root, instructions and host-positioned rows", () => {
    const view = render(list());
    const root = rootOf(view.container);
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("aria-describedby")).toBe("sections-instructions");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(view.container.querySelector("#sections-instructions")?.textContent).toContain("Space");
    expect(idsIn(view.container)).toEqual(["a", "b", "c"]);
    expect(row(view.container, "a").textContent).toBe("Row a");
    expect(row(view.container, "a").getAttribute("tabindex")).toBe("0");
    expect(row(view.container, "b").getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("lets the host choose the compositional markup", () => {
    const view = render(
      <SortableRoot items={["a"]} tag="ul">
        <SortableItem index={0} tag="li" className="row">
          Custom row
        </SortableItem>
      </SortableRoot>,
    );
    const root = rootOf(view.container);
    expect(root.tagName).toBe("UL");
    const item = row(view.container, "a");
    expect(item.tagName).toBe("LI");
    expect(item.className).toBe("row");
    expect(item.textContent).toBe("Custom row");
    view.unmount();
  });

  it("can project compact rows by the pointer instead of the preview centre", async () => {
    const onSortChange = vi.fn();
    const view = render(
      <SortableRoot items={ITEMS} hitPoint="pointer" label="Sections" onSortChange={onSortChange}>
        {ITEMS.map((id, index) => (
          <SortableItem index={index} itemId={id} key={id}>
            Row {id}
          </SortableItem>
        ))}
      </SortableRoot>,
    );
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 3, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 13, timeStamp: 1016 });
    // The preview centre is below the list here, while the pointer is inside c's lower half.
    pointer("pointermove", element, { clientX: 20, clientY: 115, timeStamp: 1032 });
    await frames();
    expect(row(view.container, "c").getAttribute("data-over")).toBe("");

    pointer("pointerup", element, { clientX: 20, clientY: 115, timeStamp: 1048 });
    expect(onSortChange).toHaveBeenCalledWith(["b", "c", "a"]);
    view.unmount();
  });

  it("drags with pointer facts and reports once", async () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = dragAToC(view.container);
    await frames();

    expect(element.getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "c").getAttribute("data-over")).toBe("");
    expect(translateOf(element)).toEqual({ x: 0, y: 100 });
    expect(translateOf(row(view.container, "b"))).toEqual({ x: 0, y: -40 });
    expect(idsIn(view.container)).toEqual(["a", "b", "c"]);

    pointer("pointerup", element, { clientX: 20, clientY: 120, timeStamp: 1048 });
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["b", "c", "a"]);
    expect(rootOf(view.container).getAttribute("data-state")).toBe("settling");
    expect(idsIn(view.container)).toEqual(["a", "b", "c"]);

    view.rerender(list(["b", "c", "a"], onSortChange));
    expect(idsIn(view.container)).toEqual(["b", "c", "a"]);
    await frames();
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(element.hasAttribute("data-dragging")).toBe(false);
    expect(translateOf(element)).toBeUndefined();
    view.unmount();
  });

  it("ignores a non-primary or non-left press before the gesture starts", () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20 }, { button: 2 });
    pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1016 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");

    pointer("pointerdown", element, { clientX: 20, clientY: 20 }, { isPrimary: false });
    pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1032 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(onSortChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("cancels without reporting and clears the prospective transforms", async () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = dragAToC(view.container);
    await frames();
    expect(translateOf(element)).toBeDefined();
    pointer("pointercancel", element, { clientX: 20, clientY: 120, timeStamp: 1048 });
    await frames();
    expect(onSortChange).not.toHaveBeenCalled();
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(translateOf(element)).toBeUndefined();
    view.unmount();
  });

  it("lifts, moves by the measured row pitch and drops from the keyboard", () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = row(view.container, "a");

    key(element, "ArrowDown");
    expect(document.activeElement).toBe(row(view.container, "b"));
    key(row(view.container, "b"), "ArrowUp");
    expect(document.activeElement).toBe(element);

    key(element, " ");
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    key(element, "ArrowDown");
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");
    key(element, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(rootOf(view.container).getAttribute("data-state")).not.toBe("dragging");
    view.unmount();
  });

  it("keeps the roving tab stop on the active row after a controlled reorder", () => {
    const onSortChange = vi.fn();
    const composition = (items: readonly string[]) => (
      <SortableRoot items={items} label="Sections" id="sections" onSortChange={onSortChange}>
        <SortableInstructions />
        {items.map((id) => (
          <SortableItem itemId={id} key={id}>
            Row {id}
          </SortableItem>
        ))}
      </SortableRoot>
    );
    const view = render(composition(ITEMS));
    stubLayout(view.container);
    const element = row(view.container, "a");

    element.focus();
    key(element, " ");
    key(element, "ArrowDown");
    key(element, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);

    view.rerender(composition(["b", "a", "c"]));
    expect(row(view.container, "a").getAttribute("tabindex")).toBe("0");
    expect(row(view.container, "b").getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("activates a long press once the hold time passes", async () => {
    const view = render(
      <SortableRoot
        items={ITEMS}
        label="Sections"
        id="sections"
        activationDistance={1000}
        activationDelayMs={20}
      >
        <SortableInstructions />
        {ITEMS.map((id, index) => (
          <SortableItem index={index} itemId={id} key={id}>Row {id}</SortableItem>
        ))}
      </SortableRoot>,
    );
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 35));
    });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    expect(element.getAttribute("data-dragging")).toBe("");
    view.unmount();
  });

  it("drags a horizontal composition with horizontal arrows", async () => {
    const onSortChange = vi.fn();
    const view = render(
      <SortableRoot
        items={ITEMS}
        orientation="horizontal"
        label="Sections"
        id="sections"
        onSortChange={onSortChange}
      >
        <SortableInstructions />
        {ITEMS.map((id, index) => (
          <SortableItem index={index} itemId={id} key={id}>Row {id}</SortableItem>
        ))}
      </SortableRoot>,
    );
    stubHorizontalLayout(view.container);
    const element = row(view.container, "a");
    key(element, " ");
    key(element, "ArrowRight");
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");
    await frames();
    expect(translateOf(element)).toEqual({ x: 40, y: 0 });
    key(element, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    view.unmount();
  });


  it("writes lift, move and drop announcements into the host-rendered live region", async () => {
    const view = render(
      <SortableRoot items={ITEMS} label="Sections" id="sections">
        <SortableInstructions />
        <SortableAnnouncer />
        {ITEMS.map((id, index) => (
          <SortableItem index={index} itemId={id} key={id}>Row {id}</SortableItem>
        ))}
      </SortableRoot>,
    );
    stubLayout(view.container);
    const announcer = view.container.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    expect(announcer?.textContent).toBe("Picked up a, position 1 of 3.");

    pointer("pointermove", element, { clientX: 20, clientY: 120, timeStamp: 1032 });
    await frames();
    expect(announcer?.textContent).toBe("a, moved position 3 of 3.");

    pointer("pointerup", element, { clientX: 20, clientY: 120, timeStamp: 1048 });
    expect(announcer?.textContent).toBe("a dropped, moved position 3 of 3.");
    view.unmount();
  });

  it("autoscrolls through adapter-owned timers and stops when the drop ends", async () => {
    const view = render(
      <SortableRoot items={ITEMS} label="Sections" id="sections" autoScroll>
        <SortableInstructions />
        {ITEMS.map((id, index) => (
          <SortableItem index={index} itemId={id} key={id}>Row {id}</SortableItem>
        ))}
      </SortableRoot>,
    );
    const root = rootOf(view.container);
    root.style.overflow = "auto";
    Object.defineProperty(root, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(root, "clientWidth", { configurable: true, value: 160 });
    Object.defineProperty(root, "scrollHeight", { configurable: true, value: 400 });
    root.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        width: 160,
        height: 100,
        right: 160,
        bottom: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    for (const [index, id] of ITEMS.entries()) {
      const element = row(view.container, id);
      element.getBoundingClientRect = () =>
        ({
          x: 0,
          y: index * ROW - root.scrollTop,
          top: index * ROW - root.scrollTop,
          left: 0,
          width: 160,
          height: ROW,
          right: 160,
          bottom: index * ROW + ROW - root.scrollTop,
          toJSON: () => ({}),
        }) as DOMRect;
    }
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });

    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    pointer("pointermove", element, { clientX: 20, clientY: 95, timeStamp: 1032 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");

    // A few frames: the engine reads the pointer in one and the scroll ramps in the next.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    expect(root.scrollTop).toBeGreaterThan(0);
    const stoppedAt = root.scrollTop;

    pointer("pointerup", element, { clientX: 20, clientY: 95, timeStamp: 1048 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(root.scrollTop).toBe(stoppedAt);
    view.unmount();
  });

  it("starts a pointer drag only from the composed handle when handleOnly is set", () => {
    const view = render(
      <SortableRoot items={ITEMS} label="Sections" id="sections" handleOnly>
        <SortableInstructions />
        {ITEMS.map((id, index) => (
          <SortableItem index={index} key={id}>
            <SortableHandle index={index} itemId={id}>Grip {id}</SortableHandle>
            Row {id}
          </SortableItem>
        ))}
      </SortableRoot>,
    );
    stubLayout(view.container);
    const root = rootOf(view.container);
    const element = row(view.container, "a");
    const handle = element.querySelector<HTMLElement>('[data-part="handle"]');
    expect(handle?.getAttribute("data-handle-for")).toBe("a");
    if (handle === null) throw new Error("missing handle");

    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    expect(root.getAttribute("data-state")).toBe("idle");
    pointer("pointerup", element, { clientX: 20, clientY: 30, timeStamp: 1032 });

    pointer("pointerdown", handle, { clientX: 20, clientY: 20, timeStamp: 1048 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1064 });
    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(element.getAttribute("data-dragging")).toBe("");
    view.unmount();
  });

});

describe("SortableRoot multi-select composition", () => {
  const GROUP_ITEMS = ["a", "b", "c", "d", "e"] as const;

  function groupList(onSortChange?: (ids: string[]) => void, onSelectionChange?: (ids: string[]) => void) {
    return (
      <SortableRoot
        items={GROUP_ITEMS}
        multiSelect
        selectedIds={["b", "d"]}
        label="Sections"
        id="sections"
        onSortChange={onSortChange}
        onSelectionChange={onSelectionChange}
      >
        <SortableInstructions />
        {GROUP_ITEMS.map((id, index) => (
          <SortableItem index={index} itemId={id} key={id}>Row {id}</SortableItem>
        ))}
      </SortableRoot>
    );
  }

  function stubGroupLayout(view: HTMLElement): void {
    stubRows(view, GROUP_ITEMS, (index) => ({ x: 0, y: index * ROW }));
  }

  it("drags the selected cargo through the same composed rows", async () => {
    const onSortChange = vi.fn();
    const view = render(groupList(onSortChange));
    stubGroupLayout(view.container);
    const primary = row(view.container, "b");
    pointer("pointerdown", primary, { clientX: 20, clientY: 60, timeStamp: 1000 });
    pointer("pointermove", primary, { clientX: 20, clientY: 70, timeStamp: 1016 });
    pointer("pointermove", primary, { clientX: 20, clientY: 120, timeStamp: 1032 });
    await frames();

    expect(primary.getAttribute("data-active")).toBe("");
    expect(primary.getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-active")).toBeNull();
    // The primary carries the selection: it follows the pointer, the rest of the cargo hides.
    expect(translateOf(primary)).toEqual({ x: 0, y: 60 });
    expect(row(view.container, "d").getAttribute("style")).toContain("visibility: hidden");
    expect(row(view.container, "c").getAttribute("data-over")).toBe("");

    pointer("pointerup", primary, { clientX: 20, clientY: 120, timeStamp: 1048 });
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["a", "c", "b", "d", "e"]);
    view.unmount();
  });

  it("routes selection collapse through the adapter as a plain fact", () => {
    const onSelectionChange = vi.fn();
    const view = render(groupList(undefined, onSelectionChange));
    stubGroupLayout(view.container);
    pointer("pointerdown", row(view.container, "c"), { clientX: 20, clientY: 100, timeStamp: 1000 });
    expect(onSelectionChange).not.toHaveBeenCalled();
    pointer("pointermove", row(view.container, "c"), { clientX: 20, clientY: 110, timeStamp: 1016 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(row(view.container, "c").getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-dragging")).toBeNull();
    view.unmount();
  });
});
