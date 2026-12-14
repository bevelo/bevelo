// The strict sortable boundary on Solid: the host composes rows, Solid
// normalizes DOM input and owns capture/focus/measurement, and the primitive
// answers with state plus declarative part attributes.

import { For, createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SortableStrictAnnouncer,
  SortableStrictHandle,
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
} from "../src/sortable-strict";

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

function composition(
  items: readonly string[] = ITEMS,
  onSortChange?: (ids: string[]) => void,
): JSX.Element {
  return (
    <SortableStrictRoot items={items} label="Sections" id="sections" onSortChange={onSortChange}>
      <SortableStrictInstructions />
      {items.map((id, index) => (
        <SortableStrictItem index={index}>Row {id}</SortableStrictItem>
      ))}
    </SortableStrictRoot>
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
const frames = (ms = 40): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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

function pointerEvent(
  type: string,
  at: { clientX: number; clientY: number; timeStamp?: number },
  init: { button?: number; isPrimary?: boolean } = {},
): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    clientX: at.clientX,
    clientY: at.clientY,
  });
  for (const [property, value] of [
    ["pointerId", 1],
    ["isPrimary", init.isPrimary ?? true],
    ["pointerType", "mouse"],
    ["timeStamp", at.timeStamp ?? 1000],
  ] as const) {
    Object.defineProperty(event, property, { configurable: true, value });
  }
  return event as unknown as PointerEvent;
}

function pointer(
  type: string,
  target: Element,
  at: { clientX: number; clientY: number; timeStamp?: number },
  init: { button?: number; isPrimary?: boolean } = {},
): void {
  target.dispatchEvent(pointerEvent(type, at, init));
}

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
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

describe("Solid SortableStrict composition", () => {
  it("renders the root, instructions and host-positioned rows", () => {
    const view = renderView(() => composition());
    const root = rootOf(view);
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("aria-describedby")).toBe("sections-instructions");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(view.querySelector("#sections-instructions")?.textContent).toContain("Space");
    expect(idsIn(view)).toEqual(["a", "b", "c"]);
    expect(row(view, "a").textContent).toBe("Row a");
    expect(row(view, "a").getAttribute("tabindex")).toBe("0");
    expect(row(view, "b").getAttribute("tabindex")).toBe("-1");
  });

  it("lets the host choose the compositional markup", () => {
    const view = renderView(() => (
      <SortableStrictRoot items={["a"]} tag="ul">
        <SortableStrictItem index={0} tag="li" class="row">
          Custom row
        </SortableStrictItem>
      </SortableStrictRoot>
    ));
    expect(rootOf(view).tagName).toBe("UL");
    const item = row(view, "a");
    expect(item.tagName).toBe("LI");
    expect(item.className).toBe("row");
    expect(item.textContent).toBe("Custom row");
  });

  it("drags with pointer facts and reports once; the host then adopts the order", async () => {
    const onSortChange = vi.fn();
    const [items, setItems] = createSignal<readonly string[]>(ITEMS);
    const view = renderView(() => (
      <SortableStrictRoot items={items()} label="Sections" id="sections" onSortChange={onSortChange}>
        <SortableStrictInstructions />
        <For each={items()}>
          {(id, index) => <SortableStrictItem index={index()} itemId={id}>Row {id}</SortableStrictItem>}
        </For>
      </SortableStrictRoot>
    ));
    stubLayout(view);
    const element = dragAToC(view);
    await frames();
    expect(element.getAttribute("data-dragging")).toBe("");
    expect(row(view, "c").getAttribute("data-over")).toBe("");
    expect(translateOf(element)).toEqual({ x: 0, y: 100 });
    expect(translateOf(row(view, "b"))).toEqual({ x: 0, y: -40 });
    expect(idsIn(view)).toEqual(["a", "b", "c"]);

    pointer("pointerup", element, { clientX: 20, clientY: 120, timeStamp: 1048 });
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["b", "c", "a"]);
    expect(rootOf(view).getAttribute("data-state")).toBe("settling");
    expect(idsIn(view)).toEqual(["a", "b", "c"]);

    setItems(["b", "c", "a"]);
    expect(idsIn(view)).toEqual(["b", "c", "a"]);
    await frames();
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    expect(translateOf(row(view, "a"))).toBeUndefined();
  });

  it("ignores a non-primary or non-left press before the gesture starts", () => {
    const onSortChange = vi.fn();
    const view = renderView(() => composition(ITEMS, onSortChange));
    stubLayout(view);
    const element = row(view, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20 }, { button: 2 });
    pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1016 });
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    pointer("pointerdown", element, { clientX: 20, clientY: 20 }, { isPrimary: false });
    pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1032 });
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    expect(onSortChange).not.toHaveBeenCalled();
  });

  it("cancels without reporting and clears the prospective transforms", async () => {
    const onSortChange = vi.fn();
    const view = renderView(() => composition(ITEMS, onSortChange));
    stubLayout(view);
    const element = dragAToC(view);
    await frames();
    expect(translateOf(element)).toBeDefined();
    pointer("pointercancel", element, { clientX: 20, clientY: 120, timeStamp: 1048 });
    await frames();
    expect(onSortChange).not.toHaveBeenCalled();
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    expect(translateOf(element)).toBeUndefined();
  });

  it("lifts, moves by the measured row pitch and drops from the keyboard", () => {
    const onSortChange = vi.fn();
    const view = renderView(() => composition(ITEMS, onSortChange));
    stubLayout(view);
    const element = row(view, "a");
    key(element, "ArrowDown");
    expect(document.activeElement).toBe(row(view, "b"));
    key(row(view, "b"), "ArrowUp");
    expect(document.activeElement).toBe(element);
    key(element, " ");
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
    key(element, "ArrowDown");
    expect(row(view, "b").getAttribute("data-over")).toBe("");
    key(element, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(rootOf(view).getAttribute("data-state")).not.toBe("dragging");
  });

  it("activates a long press once the hold time passes", async () => {
    const view = renderView(() => (
      <SortableStrictRoot
        items={ITEMS}
        label="Sections"
        id="sections"
        activationDistance={1000}
        activationDelayMs={20}
      >
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>
    ));
    stubLayout(view);
    const element = row(view, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    await new Promise((resolve) => setTimeout(resolve, 35));
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
    expect(element.getAttribute("data-dragging")).toBe("");
  });

  it("drags a horizontal composition with horizontal arrows", async () => {
    const onSortChange = vi.fn();
    const view = renderView(() => (
      <SortableStrictRoot
        items={ITEMS}
        orientation="horizontal"
        label="Sections"
        id="sections"
        onSortChange={onSortChange}
      >
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>
    ));
    stubHorizontalLayout(view);
    const element = row(view, "a");
    key(element, " ");
    key(element, "ArrowRight");
    expect(row(view, "b").getAttribute("data-over")).toBe("");
    await frames();
    expect(translateOf(element)).toEqual({ x: 40, y: 0 });
    key(element, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
  });

  it("glides a keyboard drop into place and reports it at the drop", async () => {
    const onSortChange = vi.fn();
    const view = renderView(() => (
      <SortableStrictRoot
        items={ITEMS}
        label="Sections"
        id="sections"
        settleDurationMs={20}
        onSortChange={onSortChange}
      >
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>
    ));
    stubLayout(view);
    const element = row(view, "a");
    key(element, " ");
    key(element, "ArrowDown");
    key(element, "Enter");
    expect(rootOf(view).getAttribute("data-state")).toBe("settling");
    // The commit is a fact of the drop, not of the settle.
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
  });


  it("writes lift, move and drop announcements into the host-rendered live region", async () => {
    const view = renderView(() => (
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections">
        <SortableStrictInstructions />
        <SortableStrictAnnouncer />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>
    ));
    stubLayout(view);
    const announcer = view.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");
    const element = row(view, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    expect(announcer?.textContent).toBe("Picked up a, position 1 of 3.");

    pointer("pointermove", element, { clientX: 20, clientY: 120, timeStamp: 1032 });
    await frames();
    expect(announcer?.textContent).toBe("a, moved position 3 of 3.");

    pointer("pointerup", element, { clientX: 20, clientY: 120, timeStamp: 1048 });
    expect(announcer?.textContent).toBe("a dropped, moved position 3 of 3.");
  });

  it("autoscrolls through adapter-owned timers and stops when the drop ends", async () => {
    const view = renderView(() => (
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections" autoScroll>
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>
    ));
    const root = rootOf(view);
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
      const element = row(view, id);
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
    window.dispatchEvent(new Event("scroll"));

    const element = row(view, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    pointer("pointermove", element, { clientX: 20, clientY: 95, timeStamp: 1032 });
    expect(root.getAttribute("data-state")).toBe("dragging");

    // A few frames: the engine reads the pointer in one and the scroll ramps in the next.
    for (let frame = 0; frame < 8; frame += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(root.scrollTop).toBeGreaterThan(0);
    const stoppedAt = root.scrollTop;

    pointer("pointerup", element, { clientX: 20, clientY: 95, timeStamp: 1048 });
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(root.scrollTop).toBe(stoppedAt);
  });

  it("starts a pointer drag only from the composed handle when handleOnly is set", () => {
    const view = renderView(() => (
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections" handleOnly>
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index}>
            <SortableStrictHandle index={index}>Grip {id}</SortableStrictHandle>
            Row {id}
          </SortableStrictItem>
        ))}
      </SortableStrictRoot>
    ));
    stubLayout(view);
    const root = rootOf(view);
    const element = row(view, "a");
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
  });

});

describe("SortableStrict multi-select composition", () => {
  const GROUP_ITEMS = ["a", "b", "c", "d", "e"] as const;

  function groupList(onSortChange?: (ids: string[]) => void, onSelectionChange?: (ids: string[]) => void): JSX.Element {
    return (
      <SortableStrictRoot
        items={GROUP_ITEMS}
        multiSelect
        selectedIds={["b", "d"]}
        label="Sections"
        id="sections"
        onSortChange={onSortChange}
        onSelectionChange={onSelectionChange}
      >
        <SortableStrictInstructions />
        {GROUP_ITEMS.map((id, index) => (
          <SortableStrictItem index={index}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>
    );
  }

  function stubGroupLayout(view: HTMLElement): void {
    stubRows(view, GROUP_ITEMS, (index) => ({ x: 0, y: index * ROW }));
  }

  it("drags the selected cargo through the same composed rows", async () => {
    const onSortChange = vi.fn();
    const view = renderView(() => groupList(onSortChange));
    stubGroupLayout(view);
    const primary = row(view, "b");
    pointer("pointerdown", primary, { clientX: 20, clientY: 60, timeStamp: 1000 });
    pointer("pointermove", primary, { clientX: 20, clientY: 70, timeStamp: 1016 });
    pointer("pointermove", primary, { clientX: 20, clientY: 120, timeStamp: 1032 });
    await frames();

    expect(primary.getAttribute("data-active")).toBe("");
    expect(primary.getAttribute("data-dragging")).toBe("");
    expect(row(view, "d").getAttribute("data-dragging")).toBe("");
    expect(row(view, "d").getAttribute("data-active")).toBeNull();
    // The primary carries the selection: it follows the pointer, the rest of the cargo hides.
    expect(translateOf(primary)).toEqual({ x: 0, y: 60 });
    expect(row(view, "d").getAttribute("style")).toContain("visibility: hidden");
    expect(row(view, "c").getAttribute("data-over")).toBe("");

    pointer("pointerup", primary, { clientX: 20, clientY: 120, timeStamp: 1048 });
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["a", "c", "b", "d", "e"]);
  });

  it("routes selection collapse through the adapter as a plain fact", () => {
    const onSelectionChange = vi.fn();
    const view = renderView(() => groupList(undefined, onSelectionChange));
    stubGroupLayout(view);
    pointer("pointerdown", row(view, "c"), { clientX: 20, clientY: 100, timeStamp: 1000 });
    expect(onSelectionChange).not.toHaveBeenCalled();
    pointer("pointermove", row(view, "c"), { clientX: 20, clientY: 110, timeStamp: 1016 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(row(view, "c").getAttribute("data-dragging")).toBe("");
    expect(row(view, "d").getAttribute("data-dragging")).toBeNull();
  });
});
