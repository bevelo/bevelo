// The multi-container sortable composition on React: the host composes the
// board, React normalizes DOM input and owns capture/focus/measurement, and the
// primitive answers with pure board state plus declarative part attributes.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SortableBoardAnnouncer,
  SortableBoardContainer,
  SortableBoardEmpty,
  SortableBoardHandle,
  SortableBoardInstructions,
  SortableBoardItem,
  SortableBoardRoot,
} from "../src/sortable-board";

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

const BOARD = [
  { id: "left", items: ["a", "b"] },
  { id: "right", items: ["c"] },
] as const;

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

type BoardInput = readonly { readonly id: string; readonly items: readonly string[] }[];

function board(
  input: BoardInput = BOARD,
  onBoardChange?: (containers: readonly { readonly id: string; readonly items: readonly string[] }[]) => void,
  options: { handleOnly?: boolean; settleDurationMs?: number; multiSelect?: boolean; selectedIds?: readonly string[]; hitPoint?: "preview-center" | "pointer"; onBoardCommit?: (change: { readonly containers: BoardInput; readonly activeIds: readonly string[] }) => void } = {},
) {
  return (
    <SortableBoardRoot
      containers={input}
      label="Board"
      id="board"
      onBoardChange={onBoardChange}
      {...options}
    >
      <SortableBoardInstructions />
      <SortableBoardAnnouncer />
      {input.map((column) => (
        <SortableBoardContainer containerId={column.id} key={column.id}>
          <SortableBoardEmpty containerId={column.id}>Empty</SortableBoardEmpty>
          {column.items.map((id, index) => (
            <SortableBoardItem containerId={column.id} index={index} itemId={id} key={id}>
              {options.handleOnly === true ? (
                <SortableBoardHandle containerId={column.id} index={index} itemId={id}>Grip</SortableBoardHandle>
              ) : null}
              Card {id}
            </SortableBoardItem>
          ))}
        </SortableBoardContainer>
      ))}
    </SortableBoardRoot>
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
async function frames(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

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

// The card keeps its press point under the pointer into the right column, its centre level
// with the top of c.
function dragBToRight(view: HTMLElement): HTMLElement {
  const element = row(view, "b");
  pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
  pointer("pointermove", element, { clientX: 20, clientY: 70, timeStamp: 1016 });
  pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 1024 });
  return element;
}

describe("SortableBoard composition", () => {
  it("renders host-composed containers, rows and instructions", () => {
    const view = render(board());
    const root = rootOf(view.container);
    expect(root.getAttribute("aria-label")).toBe("Board");
    expect(root.getAttribute("aria-describedby")).toBe("board-instructions");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(view.container.querySelector("#board-instructions")?.textContent).toContain("Space");
    expect(idsIn(view.container, "left")).toEqual(["a", "b"]);
    expect(idsIn(view.container, "right")).toEqual(["c"]);
    expect(row(view.container, "a").getAttribute("tabindex")).toBe("0");
    expect(row(view.container, "b").getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("lets the host choose compositional markup", () => {
    const view = render(
      <SortableBoardRoot containers={BOARD} tag="section">
        <SortableBoardContainer containerId="left" tag="ul">
          <SortableBoardItem containerId="left" index={0} tag="li" className="card">
            Custom
          </SortableBoardItem>
        </SortableBoardContainer>
      </SortableBoardRoot>,
    );
    expect(rootOf(view.container).tagName).toBe("SECTION");
    expect(column(view.container, "left").tagName).toBe("UL");
    expect(row(view.container, "a").tagName).toBe("LI");
    expect(row(view.container, "a").className).toBe("card");
    view.unmount();
  });

  it("drags across containers without changing host DOM order before commit", async () => {
    const onBoardChange = vi.fn();
    const onBoardCommit = vi.fn();
    const view = render(board(BOARD, onBoardChange, { onBoardCommit }));
    stubLayout(view.container);
    const element = dragBToRight(view.container);
    await frames();

    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    expect(column(view.container, "right").getAttribute("data-drop-target")).toBe("");
    // The lifted copy follows the pointer above the page; the card hides in its slot.
    const copy = document.querySelector<HTMLElement>("[data-drag-preview]");
    expect(copy).not.toBeNull();
    expect(copy?.getAttribute("aria-hidden")).toBe("true");
    expect(translateOf(copy as HTMLElement)).toEqual({ x: 280, y: -50 });
    expect(element.getAttribute("style")).toContain("visibility: hidden");
    expect(translateOf(row(view.container, "c"))?.y).toBeGreaterThan(0);
    expect(idsIn(view.container, "left")).toEqual(["a", "b"]);
    expect(idsIn(view.container, "right")).toEqual(["c"]);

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
    expect(rootOf(view.container).getAttribute("data-state")).toBe("settling");
    expect(idsIn(view.container, "left")).toEqual(["a", "b"]);
    view.rerender(board([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ], onBoardChange));
    expect(idsIn(view.container, "left")).toEqual(["a"]);
    expect(idsIn(view.container, "right")).toEqual(["b", "c"]);
    await frames();
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(document.querySelector("[data-drag-preview]")).toBeNull();
    view.unmount();
  });


  it("carries multi-select cargo under one lifted copy and hides every travelling row", async () => {
    const view = render(board(BOARD, undefined, { multiSelect: true, selectedIds: ["b", "c"] }));
    stubLayout(view.container);
    const active = dragBToRight(view.container);
    await frames();

    expect(document.querySelectorAll("[data-drag-preview]")).toHaveLength(1);
    expect(active.getAttribute("style")).toContain("visibility: hidden");
    expect(row(view.container, "c").getAttribute("style")).toContain("visibility: hidden");
    expect(row(view.container, "a").getAttribute("style")).not.toContain("visibility: hidden");
    view.unmount();
  });

  it("can project compact vertical containers by the pointer instead of the preview centre", async () => {
    const compact = [
      { id: "todo", items: ["a"] },
      { id: "done", items: ["b", "c"] },
    ] as const;
    const onBoardChange = vi.fn();
    const view = render(board(compact, onBoardChange, { hitPoint: "pointer" }));
    column(view.container, "todo").getBoundingClientRect = () => rect(0, 0, 200, 30);
    column(view.container, "done").getBoundingClientRect = () => rect(0, 30, 200, 60);
    row(view.container, "a").getBoundingClientRect = painted(row(view.container, "a"), 0, 0, 180, 30);
    row(view.container, "b").getBoundingClientRect = painted(row(view.container, "b"), 0, 30, 180, 30);
    row(view.container, "c").getBoundingClientRect = painted(row(view.container, "c"), 0, 60, 180, 30);

    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 3, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 13, timeStamp: 1016 });
    // The preview centre is below the final container here, while the pointer is
    // still inside the lower half of c. Pointer projection must reach the end slot.
    pointer("pointermove", element, { clientX: 30, clientY: 85, timeStamp: 1032 });
    await frames();
    expect(column(view.container, "done").getAttribute("data-drop-target")).toBe("");

    pointer("pointerup", element, { clientX: 30, clientY: 85, timeStamp: 1048 });
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "todo", items: [] },
      { id: "done", items: ["b", "c", "a"] },
    ]);
    view.unmount();
  });

  it("cancels a pointer drag with Escape and does not commit", async () => {
    const onBoardChange = vi.fn();
    const view = render(board(BOARD, onBoardChange));
    stubLayout(view.container);
    const element = dragBToRight(view.container);
    await frames();
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    key(element, "Escape");
    await frames();
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(translateOf(element)).toBeUndefined();
    expect(onBoardChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("uses handle-only activation from the adapter-normalized target fact", () => {
    const onBoardChange = vi.fn();
    const view = render(board(BOARD, onBoardChange, { handleOnly: true }));
    stubLayout(view.container);
    const element = row(view.container, "b");
    pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 1016 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");

    const handle = element.querySelector('[data-part="handle"]');
    expect(handle).not.toBeNull();
    expect(handle?.getAttribute("aria-hidden")).toBe("true");
    pointer("pointerdown", handle as Element, { clientX: 20, clientY: 60, timeStamp: 2000 });
    pointer("pointermove", element, { clientX: 20, clientY: 70, timeStamp: 2016 });
    pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 2024 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    view.unmount();
  });

  it("keeps an empty container placeholder inside the list semantics", () => {
    const view = render(board([{ id: "empty", items: [] }]));
    const empty = view.container.querySelector('[data-part="empty"]');
    expect(empty?.getAttribute("role")).toBe("listitem");
    view.unmount();
  });

  it("announces board movement through the composed announcer", async () => {
    const view = render(board());
    stubLayout(view.container);
    dragBToRight(view.container);
    await frames();
    const announcer = view.container.querySelector('[data-part="announcer"]');
    expect(announcer?.textContent).toBe("b, moved position 1 of 2.");
    view.unmount();
  });
});

describe("SortableBoard multi-select composition", () => {
  const MULTI_BOARD = [
    { id: "left", items: ["a", "b", "c"] },
    { id: "right", items: ["d", "e"] },
  ] as const;

  function multiBoard(onBoardChange?: (containers: readonly { readonly id: string; readonly items: readonly string[] }[]) => void, onSelectionChange?: (ids: string[]) => void) {
    return (
      <SortableBoardRoot
        containers={MULTI_BOARD}
        multiSelect
        selectedIds={["b", "d"]}
        dragOverlay={false}
        label="Board"
        id="board"
        onBoardChange={onBoardChange}
        onSelectionChange={onSelectionChange}
      >
        <SortableBoardInstructions />
        {MULTI_BOARD.map((column) => (
          <SortableBoardContainer containerId={column.id} key={column.id}>
            {column.items.map((id, index) => (
              <SortableBoardItem containerId={column.id} index={index} itemId={id} key={id}>Card {id}</SortableBoardItem>
            ))}
          </SortableBoardContainer>
        ))}
      </SortableBoardRoot>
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
    const view = render(multiBoard(onBoardChange));
    stubMultiLayout(view.container);
    const primary = row(view.container, "b");
    pointer("pointerdown", primary, { clientX: 20, clientY: 70, timeStamp: 1000 });
    pointer("pointermove", primary, { clientX: 20, clientY: 80, timeStamp: 1016 });
    pointer("pointermove", primary, { clientX: 300, clientY: 110, timeStamp: 1032 });
    await frames();

    const cargo = row(view.container, "d");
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
    view.unmount();
  });

  it("routes board selection collapse through the adapter as a plain fact", () => {
    const onSelectionChange = vi.fn();
    const view = render(multiBoard(undefined, onSelectionChange));
    stubMultiLayout(view.container);
    pointer("pointerdown", row(view.container, "c"), { clientX: 20, clientY: 120, timeStamp: 1000 });
    expect(onSelectionChange).not.toHaveBeenCalled();
    pointer("pointermove", row(view.container, "c"), { clientX: 20, clientY: 130, timeStamp: 1016 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(row(view.container, "c").getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-dragging")).toBeNull();
    view.unmount();
  });
});
