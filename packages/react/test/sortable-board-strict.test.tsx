// The strict multi-container sortable boundary on React: the host composes the
// board, React normalizes DOM input and owns capture/focus/measurement, and the
// primitive answers with pure board state plus declarative part attributes.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictHandle,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "../src/sortable-board-strict";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
  options: { handleOnly?: boolean; settleDurationMs?: number; multiSelect?: boolean; selectedIds?: readonly string[] } = {},
) {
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
        <SortableBoardStrictContainer containerId={column.id} key={column.id}>
          {column.items.map((id, index) => (
            <SortableBoardStrictItem containerId={column.id} index={index} key={id}>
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
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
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

function dragBToRight(view: HTMLElement): HTMLElement {
  const element = row(view, "b");
  pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
  pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 1016 });
  pointer("pointermove", element, { clientX: 300, clientY: 10, timeStamp: 1024 });
  return element;
}

describe("SortableBoardStrict composition", () => {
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
      <SortableBoardStrictRoot containers={BOARD} tag="section">
        <SortableBoardStrictContainer containerId="left" tag="ul">
          <SortableBoardStrictItem containerId="left" index={0} tag="li" className="card">
            Custom
          </SortableBoardStrictItem>
        </SortableBoardStrictContainer>
      </SortableBoardStrictRoot>,
    );
    expect(rootOf(view.container).tagName).toBe("SECTION");
    expect(column(view.container, "left").tagName).toBe("UL");
    expect(row(view.container, "a").tagName).toBe("LI");
    expect(row(view.container, "a").className).toBe("card");
    view.unmount();
  });

  it("drags across containers without changing host DOM order before commit", () => {
    const onBoardChange = vi.fn();
    const view = render(board(BOARD, onBoardChange));
    stubLayout(view.container);
    const element = dragBToRight(view.container);

    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    expect(column(view.container, "right").getAttribute("data-drop-target")).toBe("");
    const overlay = document.querySelector<HTMLElement>("[data-drag-overlay]");
    expect(overlay).not.toBeNull();
    expect(overlay?.hasAttribute("data-id")).toBe(false);
    expect(translateOf(overlay as HTMLElement)).toEqual({ x: 280, y: -50 });
    expect(element.style.opacity).toBe("0");
    expect(translateOf(row(view.container, "c"))).toEqual({ x: 0, y: 50 });
    expect(idsIn(view.container, "left")).toEqual(["a", "b"]);
    expect(idsIn(view.container, "right")).toEqual(["c"]);

    pointer("pointerup", element, { clientX: 300, clientY: 10, timeStamp: 1048 });
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ]);
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(document.querySelector("[data-drag-overlay]")).toBeNull();
    expect(idsIn(view.container, "left")).toEqual(["a", "b"]);
    view.rerender(board([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ], onBoardChange));
    expect(idsIn(view.container, "left")).toEqual(["a"]);
    expect(idsIn(view.container, "right")).toEqual(["b", "c"]);
    view.unmount();
  });


  it("shows multi-select cargo as one positioned group overlay and hides every travelling row", () => {
    const view = render(board(BOARD, undefined, { multiSelect: true, selectedIds: ["b", "c"] }));
    stubLayout(view.container);
    const active = dragBToRight(view.container);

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
    expect(row(view.container, "c").style.opacity).toBe("0");
    expect(row(view.container, "a").style.opacity).not.toBe("0");
    view.unmount();
  });

  it("performs capture and release effects on the pressed row", () => {
    const view = render(board());
    stubLayout(view.container);
    const element = row(view.container, "b");
    const capture = vi.fn();
    const releaseCapture = vi.fn();
    element.setPointerCapture = capture as never;
    element.releasePointerCapture = releaseCapture as never;
    pointer("pointerdown", element, { clientX: 20, clientY: 60, timeStamp: 1000 });
    expect(capture).toHaveBeenCalledWith(1);
    pointer("pointerup", element, { clientX: 20, clientY: 60, timeStamp: 1016 });
    expect(releaseCapture).toHaveBeenCalledWith(1);
    view.unmount();
  });

  it("cancels a pointer drag with Escape and does not commit", () => {
    const onBoardChange = vi.fn();
    const view = render(board(BOARD, onBoardChange));
    stubLayout(view.container);
    const element = dragBToRight(view.container);
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    key(element, "Escape");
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
    pointer("pointerdown", handle as Element, { clientX: 20, clientY: 60, timeStamp: 2000 });
    pointer("pointermove", element, { clientX: 300, clientY: 20, timeStamp: 2016 });
    pointer("pointermove", element, { clientX: 300, clientY: 20, timeStamp: 2024 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    view.unmount();
  });

  it("defers a timed drop to the adapter-owned settle timer", () => {
    vi.useFakeTimers();
    try {
      const onBoardChange = vi.fn();
      const view = render(board(BOARD, onBoardChange, { settleDurationMs: 80 }));
      stubLayout(view.container);
      const element = dragBToRight(view.container);
      pointer("pointerup", element, { clientX: 300, clientY: 10, timeStamp: 1048 });
      expect(rootOf(view.container).getAttribute("data-state")).toBe("settling");
      expect(onBoardChange).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(80);
      });
      expect(onBoardChange).toHaveBeenCalledTimes(1);
      expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("announces board movement through the composed announcer", () => {
    const view = render(board());
    stubLayout(view.container);
    dragBToRight(view.container);
    const announcer = view.container.querySelector('[data-part="announcer"]');
    expect(announcer?.textContent).toContain("b");
    expect(announcer?.textContent).toContain("right");
    view.unmount();
  });
});

describe("SortableBoardStrict multi-select composition", () => {
  const MULTI_BOARD = [
    { id: "left", items: ["a", "b", "c"] },
    { id: "right", items: ["d", "e"] },
  ] as const;

  function multiBoard(onBoardChange?: (containers: readonly { readonly id: string; readonly items: readonly string[] }[]) => void, onSelectionChange?: (ids: string[]) => void) {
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
          <SortableBoardStrictContainer containerId={column.id} key={column.id}>
            {column.items.map((id, index) => (
              <SortableBoardStrictItem containerId={column.id} index={index} key={id}>Card {id}</SortableBoardStrictItem>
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
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
  }

  it("drags frozen cargo across composed containers and commits one board", () => {
    const onBoardChange = vi.fn();
    const view = render(multiBoard(onBoardChange));
    stubMultiLayout(view.container);
    const primary = row(view.container, "b");
    pointer("pointerdown", primary, { clientX: 20, clientY: 70, timeStamp: 1000 });
    pointer("pointermove", primary, { clientX: 300, clientY: 80, timeStamp: 1016 });
    pointer("pointermove", primary, { clientX: 300, clientY: 80, timeStamp: 1032 });

    const cargo = row(view.container, "d");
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
    view.unmount();
  });

  it("routes board selection collapse through the adapter as a plain fact", () => {
    const onSelectionChange = vi.fn();
    const view = render(multiBoard(undefined, onSelectionChange));
    stubMultiLayout(view.container);
    pointer("pointerdown", row(view.container, "c"), { clientX: 20, clientY: 120, timeStamp: 1000 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(row(view.container, "c").getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-dragging")).toBeNull();
    view.unmount();
  });
});
