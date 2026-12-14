// The strict multi-container sortable boundary on Solid: the host composes the
// board, Solid normalizes DOM input and owns capture/focus/measurement, and the
// primitive answers with pure board state plus declarative part attributes.

import { For, createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictHandle,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "../src/sortable-board-strict";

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

type BoardContainer = { readonly id: string; readonly items: readonly string[] };
type BoardInput = readonly BoardContainer[];

const BOARD: BoardInput = [
  { id: "left", items: ["a", "b"] },
  { id: "right", items: ["c"] },
];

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
  input: BoardInput = BOARD,
  onBoardChange?: (containers: readonly BoardContainer[]) => void,
  options: { handleOnly?: boolean; settleDurationMs?: number; multiSelect?: boolean; selectedIds?: readonly string[] } = {},
): JSX.Element {
  return (
    <SortableBoardStrictRoot
      containers={input}
      label="Board"
      id="board"
      onBoardChange={onBoardChange}
      {...options}
    >
      <SortableBoardStrictInstructions />
      <SortableBoardStrictAnnouncer />
      {input.map((column) => (
        <SortableBoardStrictContainer containerId={column.id}>
          {column.items.map((id, index) => (
            <SortableBoardStrictItem containerId={column.id} index={index}>
              {options.handleOnly === true ? (
                <SortableBoardStrictHandle containerId={column.id} index={index}>Grip</SortableBoardStrictHandle>
              ) : null}
              Card {id}
            </SortableBoardStrictItem>
          ))}
        </SortableBoardStrictContainer>
      ))}
    </SortableBoardStrictRoot>
  );
}

function rootOf(view: HTMLElement): HTMLElement {
  const found = view.querySelector<HTMLElement>('[data-state][aria-describedby]');
  if (found === null) throw new Error("no board root");
  return found;
}

function column(view: HTMLElement, id: string): HTMLElement {
  const found = view.querySelector<HTMLElement>(`[data-container-id="${id}"]`);
  if (found === null) throw new Error(`no container ${id}`);
  return found;
}

function row(view: HTMLElement, id: string): HTMLElement {
  const found = view.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) throw new Error(`no row ${id}`);
  return found;
}

function idsIn(view: HTMLElement, containerId: string): string[] {
  return [...column(view, containerId).querySelectorAll("[data-id]")].map((node) => node.getAttribute("data-id") ?? "");
}

/** The translate the drag engine writes through its `--bevelo-drag-*` properties. */
function translateOf(element: HTMLElement): { x: number; y: number } | undefined {
  const x = element.style.getPropertyValue("--bevelo-drag-x");
  const y = element.style.getPropertyValue("--bevelo-drag-y");
  return x === "" && y === "" ? undefined : { x: parseFloat(x) || 0, y: parseFloat(y) || 0 };
}

/** The drag engine reads moves and writes its paint in animation frames. */
const frames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 40));

/** A rect painted with the engine's translate, as a browser reports it. */
function painted(element: HTMLElement, x: number, y: number, width: number, height: number): () => DOMRect {
  return () => {
    const by = translateOf(element) ?? { x: 0, y: 0 };
    return rect(x + by.x, y + by.y, width, height);
  };
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    top: y,
    left: x,
    width,
    height,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

function stubLayout(view: HTMLElement): void {
  column(view, "left").getBoundingClientRect = () => rect(0, 0, 200, 200);
  column(view, "right").getBoundingClientRect = () => rect(250, 0, 200, 200);
  row(view, "a").getBoundingClientRect = painted(row(view, "a"), 0, 0, 160, 40);
  row(view, "b").getBoundingClientRect = painted(row(view, "b"), 0, 50, 160, 40);
  row(view, "c").getBoundingClientRect = painted(row(view, "c"), 250, 0, 160, 40);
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

// The card keeps its press point under the pointer into the right column, its centre level
// with the top of c.
function dragBToRight(view: HTMLElement): HTMLElement {
  const element = row(view, "b");
  pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
  pointer("pointermove", element, { clientX: 20, clientY: 70, timeStamp: 1016 });
  pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 1024 });
  return element;
}

describe("Solid SortableBoardStrict composition", () => {
  it("renders host-composed containers, rows and instructions", () => {
    const view = renderView(() => composition());
    const root = rootOf(view);
    expect(root.getAttribute("aria-label")).toBe("Board");
    expect(root.getAttribute("aria-describedby")).toBe("board-instructions");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(view.querySelector("#board-instructions")?.textContent).toContain("Space");
    expect(idsIn(view, "left")).toEqual(["a", "b"]);
    expect(idsIn(view, "right")).toEqual(["c"]);
    expect(row(view, "a").getAttribute("tabindex")).toBe("0");
    expect(row(view, "b").getAttribute("tabindex")).toBe("-1");
  });

  it("lets the host choose compositional markup", () => {
    const view = renderView(() => (
      <SortableBoardStrictRoot containers={BOARD} tag="section">
        <SortableBoardStrictContainer containerId="left" tag="ul">
          <SortableBoardStrictItem containerId="left" index={0} tag="li" class="card">
            Custom
          </SortableBoardStrictItem>
        </SortableBoardStrictContainer>
      </SortableBoardStrictRoot>
    ));
    expect(rootOf(view).tagName).toBe("SECTION");
    expect(column(view, "left").tagName).toBe("UL");
    expect(row(view, "a").tagName).toBe("LI");
    expect(row(view, "a").className).toBe("card");
  });

  it("drags across containers without changing host DOM order before commit", async () => {
    const onBoardChange = vi.fn();
    const onBoardCommit = vi.fn();
    const [board, setBoard] = createSignal<BoardInput>(BOARD);
    const view = renderView(() => (
      <SortableBoardStrictRoot containers={board()} label="Board" id="board" onBoardChange={onBoardChange} onBoardCommit={onBoardCommit}>
        <SortableBoardStrictInstructions />
        <For each={board()}>
          {(column) => (
            <SortableBoardStrictContainer containerId={column.id}>
              <For each={column.items}>
                {(id, index) => (
                  <SortableBoardStrictItem containerId={column.id} index={index()}>
                    Card {id}
                  </SortableBoardStrictItem>
                )}
              </For>
            </SortableBoardStrictContainer>
          )}
        </For>
      </SortableBoardStrictRoot>
    ));
    stubLayout(view);
    const element = dragBToRight(view);
    await frames();
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
    expect(column(view, "right").getAttribute("data-drop-target")).toBe("");
    // The lifted copy follows the pointer above the page; the card hides in its slot.
    const copy = document.querySelector<HTMLElement>("[data-drag-preview]");
    expect(copy).not.toBeNull();
    expect(translateOf(copy as HTMLElement)).toEqual({ x: 280, y: -50 });
    expect(element.getAttribute("style")).toContain("visibility: hidden");
    expect(translateOf(row(view, "c"))?.y).toBeGreaterThan(0);
    expect(idsIn(view, "left")).toEqual(["a", "b"]);
    expect(idsIn(view, "right")).toEqual(["c"]);

    pointer("pointerup", element, { clientX: 300, clientY: 10, timeStamp: 1048 });
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ]);
    expect(onBoardCommit).toHaveBeenCalledWith({
      containers: [
        { id: "left", items: ["a"] },
        { id: "right", items: ["b", "c"] },
      ],
      activeIds: ["b"],
    });
    expect(rootOf(view).getAttribute("data-state")).toBe("settling");
    expect(idsIn(view, "left")).toEqual(["a", "b"]);
    setBoard([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ]);
    expect(idsIn(view, "left")).toEqual(["a"]);
    expect(idsIn(view, "right")).toEqual(["b", "c"]);
    await frames();
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    expect(document.querySelector("[data-drag-preview]")).toBeNull();
  });


  it("carries multi-select cargo under one lifted copy and hides every travelling row", async () => {
    const view = renderView(() => composition(BOARD, undefined, { multiSelect: true, selectedIds: ["b", "c"] }));
    stubLayout(view);
    const active = dragBToRight(view);
    await frames();

    expect(document.querySelectorAll("[data-drag-preview]")).toHaveLength(1);
    expect(active.getAttribute("style")).toContain("visibility: hidden");
    expect(row(view, "c").getAttribute("style")).toContain("visibility: hidden");
    expect(row(view, "a").getAttribute("style")).not.toContain("visibility: hidden");
  });

  it("cancels a pointer drag with Escape and does not commit", async () => {
    const onBoardChange = vi.fn();
    const view = renderView(() => composition(BOARD, onBoardChange));
    stubLayout(view);
    const element = dragBToRight(view);
    await frames();
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
    key(element, "Escape");
    await frames();
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    expect(translateOf(element)).toBeUndefined();
    expect(onBoardChange).not.toHaveBeenCalled();
  });

  it("uses handle-only activation from the adapter-normalized target fact", () => {
    const onBoardChange = vi.fn();
    const view = renderView(() => composition(BOARD, onBoardChange, { handleOnly: true }));
    stubLayout(view);
    const element = row(view, "b");
    pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 1016 });
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");

    const handle = element.querySelector('[data-part="handle"]');
    expect(handle).not.toBeNull();
    pointer("pointerdown", handle as Element, { clientX: 20, clientY: 60, timeStamp: 2000 });
    pointer("pointermove", element, { clientX: 20, clientY: 70, timeStamp: 2016 });
    pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 2024 });
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
  });

  it("announces board movement through the composed announcer", async () => {
    const view = renderView(() => composition());
    stubLayout(view);
    dragBToRight(view);
    await frames();
    const announcer = view.querySelector('[data-part="announcer"]');
    expect(announcer?.textContent).toBe("b, moved position 1 of 2.");
  });
});

describe("SortableBoardStrict multi-select composition", () => {
  const MULTI_BOARD: BoardInput = [
    { id: "left", items: ["a", "b", "c"] },
    { id: "right", items: ["d", "e"] },
  ];

  function multiBoard(onBoardChange?: (containers: readonly BoardContainer[]) => void, onSelectionChange?: (ids: string[]) => void): JSX.Element {
    return (
      <SortableBoardStrictRoot
        containers={MULTI_BOARD}
        multiSelect
        selectedIds={["b", "d"]}
        dragOverlay={false}
        label="Board"
        id="board"
        onBoardChange={onBoardChange}
        onSelectionChange={onSelectionChange}
      >
        <SortableBoardStrictInstructions />
        {MULTI_BOARD.map((column) => (
          <SortableBoardStrictContainer containerId={column.id}>
            {column.items.map((id, index) => (
              <SortableBoardStrictItem containerId={column.id} index={index}>Card {id}</SortableBoardStrictItem>
            ))}
          </SortableBoardStrictContainer>
        ))}
      </SortableBoardStrictRoot>
    );
  }

  function stubMultiLayout(view: HTMLElement): void {
    column(view, "left").getBoundingClientRect = () => rect(0, 0, 200, 220);
    column(view, "right").getBoundingClientRect = () => rect(250, 0, 200, 220);
    row(view, "a").getBoundingClientRect = painted(row(view, "a"), 0, 0, 160, 40);
    row(view, "b").getBoundingClientRect = painted(row(view, "b"), 0, 50, 160, 40);
    row(view, "c").getBoundingClientRect = painted(row(view, "c"), 0, 100, 160, 40);
    row(view, "d").getBoundingClientRect = painted(row(view, "d"), 250, 0, 160, 40);
    row(view, "e").getBoundingClientRect = painted(row(view, "e"), 250, 50, 160, 40);
  }

  it("drags the selection across composed containers and commits one board", async () => {
    const onBoardChange = vi.fn();
    const view = renderView(() => multiBoard(onBoardChange));
    stubMultiLayout(view);
    const primary = row(view, "b");
    pointer("pointerdown", primary, { clientX: 20, clientY: 70, timeStamp: 1000 });
    pointer("pointermove", primary, { clientX: 20, clientY: 80, timeStamp: 1016 });
    pointer("pointermove", primary, { clientX: 300, clientY: 110, timeStamp: 1032 });
    await frames();

    const cargo = row(view, "d");
    expect(primary.getAttribute("data-active")).toBe("");
    expect(primary.getAttribute("data-dragging")).toBe("");
    expect(cargo.getAttribute("data-dragging")).toBe("");
    expect(cargo.getAttribute("data-active")).toBeNull();
    // Without the lifted copy the primary moves itself and the rest of the cargo hides.
    expect(translateOf(primary)).toEqual({ x: 280, y: 40 });
    expect(cargo.getAttribute("style")).toContain("visibility: hidden");

    pointer("pointerup", primary, { clientX: 300, clientY: 110, timeStamp: 1048 });
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a", "c"] },
      { id: "right", items: ["e", "b", "d"] },
    ]);
  });

  it("routes board selection collapse through the adapter as a plain fact", () => {
    const onSelectionChange = vi.fn();
    const view = renderView(() => multiBoard(undefined, onSelectionChange));
    stubMultiLayout(view);
    pointer("pointerdown", row(view, "c"), { clientX: 20, clientY: 120, timeStamp: 1000 });
    expect(onSelectionChange).not.toHaveBeenCalled();
    pointer("pointermove", row(view, "c"), { clientX: 20, clientY: 130, timeStamp: 1016 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(row(view, "c").getAttribute("data-dragging")).toBe("");
    expect(row(view, "d").getAttribute("data-dragging")).toBeNull();
  });
});
