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

function translateOf(element: HTMLElement): { x: number; y: number } | undefined {
  const match = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\)/.exec(element.style.transform);
  return match === null ? undefined : { x: Number(match[1]), y: Number(match[2]) };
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
  row(view, "a").getBoundingClientRect = () => rect(0, 0, 160, 40);
  row(view, "b").getBoundingClientRect = () => rect(0, 50, 160, 40);
  row(view, "c").getBoundingClientRect = () => rect(250, 0, 160, 40);
  window.dispatchEvent(new Event("scroll"));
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

function dragBToRight(view: HTMLElement): HTMLElement {
  const element = row(view, "b");
  pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
  pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 1016 });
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

  it("drags across containers without changing host DOM order before commit", () => {
    const onBoardChange = vi.fn();
    const [board, setBoard] = createSignal<BoardInput>(BOARD);
    const view = renderView(() => (
      <SortableBoardStrictRoot containers={board()} label="Board" id="board" onBoardChange={onBoardChange}>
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
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
    expect(column(view, "right").getAttribute("data-drop-target")).toBe("");
    const overlay = document.querySelector<HTMLElement>("[data-drag-overlay]");
    expect(overlay).not.toBeNull();
    expect(overlay?.hasAttribute("data-id")).toBe(false);
    expect(translateOf(overlay as HTMLElement)).toEqual({ x: 280, y: -50 });
    expect(element.style.opacity).toBe("0");
    expect(translateOf(row(view, "c"))).toEqual({ x: 0, y: 50 });
    expect(idsIn(view, "left")).toEqual(["a", "b"]);
    expect(idsIn(view, "right")).toEqual(["c"]);

    pointer("pointerup", element, { clientX: 300, clientY: 10, timeStamp: 1048 });
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ]);
    expect(rootOf(view).getAttribute("data-state")).toBe("idle");
    expect(document.querySelector("[data-drag-overlay]")).toBeNull();
    expect(idsIn(view, "left")).toEqual(["a", "b"]);
    setBoard([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ]);
    expect(idsIn(view, "left")).toEqual(["a"]);
    expect(idsIn(view, "right")).toEqual(["b", "c"]);
  });


  it("shows multi-select cargo as one positioned group overlay and hides every travelling row", () => {
    const view = renderView(() => composition(BOARD, undefined, { multiSelect: true, selectedIds: ["b", "c"] }));
    stubLayout(view);
    const active = dragBToRight(view);

    const overlay = document.querySelector<HTMLElement>("[data-drag-overlay][data-drag-group]");
    expect(overlay).not.toBeNull();
    expect(document.querySelectorAll("[data-drag-overlay]")).toHaveLength(1);
    expect(translateOf(overlay as HTMLElement)).toEqual({ x: 280, y: -50 });
    expect(overlay?.style.left).toBe("0px");
    expect(overlay?.style.top).toBe("0px");
    expect(overlay?.style.width).toBe("410px");
    expect(overlay?.style.height).toBe("90px");
    const copies = [...(overlay?.querySelectorAll<HTMLElement>("[data-drag-overlay-item]") ?? [])];
    expect(copies).toHaveLength(2);
    expect(copies.map((copy) => [copy.style.left, copy.style.top])).toEqual([
      ["0px", "50px"],
      ["250px", "0px"],
    ]);
    expect(active.style.opacity).toBe("0");
    expect(row(view, "c").style.opacity).toBe("0");
    expect(row(view, "a").style.opacity).not.toBe("0");
  });

  it("performs capture and release effects on the pressed row", () => {
    const view = renderView(() => composition());
    stubLayout(view);
    const element = row(view, "b");
    const capture = vi.fn();
    const releaseCapture = vi.fn();
    element.setPointerCapture = capture as never;
    element.releasePointerCapture = releaseCapture as never;
    pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
    expect(capture).toHaveBeenCalledWith(1);
    pointer("pointerup", element, { clientX: 20, clientY: 60, timeStamp: 1016 });
    expect(releaseCapture).toHaveBeenCalledWith(1);
  });

  it("cancels a pointer drag with Escape and does not commit", () => {
    const onBoardChange = vi.fn();
    const view = renderView(() => composition(BOARD, onBoardChange));
    stubLayout(view);
    const element = dragBToRight(view);
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
    key(element, "Escape");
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
    pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 2016 });
    pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 2024 });
    expect(rootOf(view).getAttribute("data-state")).toBe("dragging");
  });

  it("announces board movement through the composed announcer", () => {
    const view = renderView(() => composition());
    stubLayout(view);
    dragBToRight(view);
    const announcer = view.querySelector('[data-part="announcer"]');
    expect(announcer?.textContent).toContain("b");
    expect(announcer?.textContent).toContain("right");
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
    row(view, "a").getBoundingClientRect = () => rect(0, 0, 160, 40);
    row(view, "b").getBoundingClientRect = () => rect(0, 50, 160, 40);
    row(view, "c").getBoundingClientRect = () => rect(0, 100, 160, 40);
    row(view, "d").getBoundingClientRect = () => rect(250, 0, 160, 40);
    row(view, "e").getBoundingClientRect = () => rect(250, 50, 160, 40);
    window.dispatchEvent(new Event("scroll"));
  }

  it("drags frozen cargo across composed containers and commits one board", () => {
    const onBoardChange = vi.fn();
    const view = renderView(() => multiBoard(onBoardChange));
    stubMultiLayout(view);
    const primary = row(view, "b");
    pointer("pointerdown", primary, { clientX: 20, clientY: 70, timeStamp: 1000 });
    pointer("pointermove", primary, { clientX: 300, clientY: 80, timeStamp: 1016 });
    pointer("pointermove", primary, { clientX: 300, clientY: 80, timeStamp: 1032 });

    const cargo = row(view, "d");
    expect(primary.getAttribute("data-active")).toBe("");
    expect(primary.getAttribute("data-dragging")).toBe("");
    expect(cargo.getAttribute("data-dragging")).toBe("");
    expect(cargo.getAttribute("data-active")).toBeNull();
    expect(cargo.style.transform).toBe(primary.style.transform);
    expect(cargo.style.transform).toContain("translate3d");

    pointer("pointerup", primary, { clientX: 300, clientY: 80, timeStamp: 1048 });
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
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(row(view, "c").getAttribute("data-dragging")).toBe("");
    expect(row(view, "d").getAttribute("data-dragging")).toBeNull();
  });
});
