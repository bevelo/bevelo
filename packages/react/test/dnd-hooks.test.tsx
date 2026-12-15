// The dnd hooks in a real React tree: pointer and keyboard reorders that land through the
// app's own state, a move across two zones, Alt turning a drag into a copy through the
// policy, and StrictMode's double mount leaving one registration behind. jsdom has no
// layout, so every rect is declared from an element's place among its siblings.

import { StrictMode, act, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { applyBoardDrop, applyListDrop } from "@bevelo/dnd/apply";
import { overlayPreview } from "@bevelo/dnd/dom";
import { boardZones, operations } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDragOverlay, useDragState, useDropZone } from "../src/dnd";
import type { Dnd } from "../src/dnd";

const ROW = 20;
const WIDTH = 100;

function box(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

const original = Element.prototype.getBoundingClientRect;

beforeAll(() => {
  // A zone is a column at its data-left; an item is a row stacked by its DOM order,
  // painted where its transform puts it.
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const zone = this.closest("[data-left]");
    const left = Number(zone?.getAttribute("data-left") ?? 0);
    if (this.hasAttribute("data-left")) return box(left, 0, WIDTH, 400);
    if (this.hasAttribute("data-card") && zone !== null) {
      const index = [...zone.children].indexOf(this);
      const [x = 0, y = 0] = ((this as HTMLElement).style.transform.match(/-?[\d.]+(?=px)/g) ?? []).map(Number);
      return box(left + x, index * ROW + y, WIDTH, ROW);
    }
    return box(0, 0, 0, 0);
  };
});

afterAll(() => {
  Element.prototype.getBoundingClientRect = original;
});

function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [name, value] of [["pointerId", 1], ["isPrimary", true], ["pointerType", "mouse"]] as const) {
    Object.defineProperty(event, name, { value });
  }
  return event as unknown as PointerEvent;
}

function key(target: EventTarget, name: string, init: KeyboardEventInit = {}): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
  });
}

let frame: ManualFrameLoop;
let root: Root | null = null;
let container: HTMLElement;

const tick = (frames = 2): void => {
  for (let i = 0; i < frames; i += 1) {
    act(() => {
      frame.request();
      frame.advance(16);
    });
  }
};

function mount(element: JSX.Element, strict = false): void {
  frame = createManualFrameLoop();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(strict ? <StrictMode>{element}</StrictMode> : element));
}

const card = (id: string): HTMLElement => container.querySelector<HTMLElement>(`[data-card="${id}"]`)!;
const order = (zone: string): string[] =>
  [...container.querySelectorAll(`[data-zone="${zone}"] [data-card]`)].map((el) => el.getAttribute("data-card")!);

/** Presses at a card's centre and drags it by (dx, dy), a frame after each move. */
function drag(id: string, dx: number, dy: number): { x: number; y: number } {
  const rect = card(id).getBoundingClientRect();
  const start = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  act(() => {
    card(id).dispatchEvent(pointer("pointerdown", start.x, start.y));
    document.dispatchEvent(pointer("pointermove", start.x, start.y + 3));
  });
  tick(1);
  const end = { x: start.x + dx, y: start.y + dy };
  act(() => {
    document.dispatchEvent(pointer("pointermove", end.x, end.y));
  });
  tick(1);
  return end;
}

function release(at: { x: number; y: number }): void {
  act(() => {
    document.dispatchEvent(pointer("pointerup", at.x, at.y));
  });
  tick(3);
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

type Op = "move" | "copy";

function Card({ dnd, id, renders }: { dnd: Dnd<Op>; id: string; renders?: Map<string, number> | undefined }): JSX.Element {
  const item = useDragItem(dnd, id);
  renders?.set(id, (renders.get(id) ?? 0) + 1);
  return (
    <li ref={item.ref} {...item.attrs} data-card={id} data-dragging={item.dragging || undefined}>
      {id}
    </li>
  );
}

function Zone({ dnd, id, cards, left, renders }: { dnd: Dnd<Op>; id: string; cards: readonly string[]; left: number; renders?: Map<string, number> | undefined }): JSX.Element {
  const zone = useDropZone(dnd, { id, items: cards });
  return (
    <ul ref={zone.ref} data-zone={id} data-left={left} data-over={zone.over || undefined} data-op={zone.operation ?? undefined}>
      {cards.map((c) => (
        <Card key={c} dnd={dnd} id={c} renders={renders} />
      ))}
    </ul>
  );
}

function List({ onDrop, renders }: { onDrop?: () => void; renders?: Map<string, number> | undefined }): JSX.Element {
  const [cards, setCards] = useState(["a", "b", "c"]);
  const dnd = useDnd({
    frame,
    onDrop: (result) => {
      onDrop?.();
      setCards((current) => applyListDrop(current, result, { key: (c) => c }));
    },
  });
  return <Zone dnd={dnd} id="list" cards={cards} left={0} renders={renders} />;
}

function Board(): JSX.Element {
  const [columns, setColumns] = useState<Record<"todo" | "done", string[]>>({ todo: ["a", "b"], done: ["x", "y"] });
  const dnd = useDnd({
    plugins: [boardZones(), operations(["move", "copy"])],
    frame,
    policy: ({ modifiers }) => (modifiers.alt ? "copy" : "move"),
    onDrop: (result) =>
      setColumns((current) => applyBoardDrop(current, result, { key: (c) => c, copy: (c) => c + "+" })),
  });
  return (
    <>
      <Zone dnd={dnd} id="todo" cards={columns.todo} left={0} />
      <Zone dnd={dnd} id="done" cards={columns.done} left={200} />
    </>
  );
}

describe("useDnd in a list", () => {
  it("reorders by pointer through the app's state and settles", () => {
    mount(<List />);
    release(drag("a", 0, 20));
    expect(order("list")).toEqual(["b", "a", "c"]);
    expect(card("a").style.visibility).toBe("");
    expect(card("b").style.transform).toBe("");
    expect(card("a").hasAttribute("data-dragging")).toBe(false);
  });

  it("reorders by keyboard, with the handle attributes following the lift", () => {
    mount(<List />);
    const a = card("a");
    expect(a.getAttribute("role")).toBe("button");
    expect(a.getAttribute("aria-pressed")).toBe("false");
    a.focus();
    key(a, " ");
    tick();
    expect(card("a").getAttribute("aria-pressed")).toBe("true");
    expect(card("a").hasAttribute("data-dragging")).toBe(true);
    key(a, "ArrowDown");
    key(a, "ArrowDown");
    key(a, " ");
    tick(3);
    expect(order("list")).toEqual(["b", "c", "a"]);
    expect(card("a").getAttribute("aria-pressed")).toBe("false");
  });

  it("renders an item only when its own flags change, not on pointer moves", () => {
    const renders = new Map<string, number>();
    mount(<List renders={renders} />);
    const end = drag("a", 0, 10);
    const before = new Map(renders);
    for (let i = 1; i <= 5; i += 1) {
      act(() => {
        document.dispatchEvent(pointer("pointermove", end.x, end.y + i));
      });
      tick(1);
    }
    expect(renders.get("b")).toBe(before.get("b"));
    expect(renders.get("a")).toBe(before.get("a"));
  });

  function Gap({ read, renders }: { read: boolean; renders: number[] }): JSX.Element {
    const dnd = useDnd({ frame, onDrop: () => {} });
    const zone = useDropZone(dnd, { id: "list", items: ["a", "b", "c", "d"] });
    renders.push(read ? (zone.placeholder?.index ?? -1) : 0);
    return (
      <ul ref={zone.ref} data-zone="list" data-left={0}>
        {["a", "b", "c", "d"].map((c) => (
          <Card key={c} dnd={dnd} id={c} />
        ))}
      </ul>
    );
  }

  /** Drags `a` down one row at a time, so the gap moves on each step. */
  function sweep(): void {
    const end = drag("a", 0, 12);
    for (const y of [20, 40, 60]) {
      act(() => {
        document.dispatchEvent(pointer("pointermove", end.x, end.y - 12 + y));
      });
      tick(1);
    }
  }

  it("does not render the zone's owner while the gap moves when it reads no zone field", () => {
    const renders: number[] = [];
    mount(<Gap read={false} renders={renders} />);
    const mounted = renders.length;
    sweep();
    expect(renders.length).toBe(mounted);
  });

  it("renders the zone's owner on each gap move once it reads the placeholder", () => {
    const renders: number[] = [];
    mount(<Gap read renders={renders} />);
    sweep();
    expect(new Set(renders.filter((index) => index >= 0)).size).toBeGreaterThanOrEqual(3);
    expect(renders.at(-1)).toBe(3);
  });
});

describe("useDnd across two zones", () => {
  it("moves a card into the other column", () => {
    mount(<Board />);
    release(drag("a", 200, 20));
    expect(order("todo")).toEqual(["b"]);
    expect(order("done")).toEqual(["x", "a", "y"]);
  });

  it("moves a card into the other column by keyboard", () => {
    mount(<Board />);
    const a = card("a");
    key(a, "Enter");
    key(a, "ArrowRight");
    key(a, "Enter");
    tick(3);
    expect(order("todo")).toEqual(["b"]);
    expect(order("done")).toContain("a");
  });

  it("copies while Alt is held, through the policy, and the zone reads the operation", () => {
    mount(<Board />);
    const end = drag("a", 200, 20);
    const done = container.querySelector('[data-zone="done"]')!;
    expect(done.getAttribute("data-over")).toBe("true");
    expect(done.getAttribute("data-op")).toBe("move");
    key(document, "Alt", { altKey: true });
    expect(done.getAttribute("data-op")).toBe("copy");
    release(end);
    expect(order("todo")).toEqual(["a", "b"]);
    expect(order("done")).toEqual(["x", "a+", "y"]);
  });
});

describe("StrictMode", () => {
  it("registers once across the double mount and disposes on unmount", async () => {
    const onDrop = vi.fn();
    mount(<List onDrop={onDrop} />, true);
    expect(document.querySelectorAll("[data-dnd-live]")).toHaveLength(1);
    release(drag("a", 0, 20));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(order("list")).toEqual(["b", "a", "c"]);
    key(card("c"), " ");
    key(card("c"), "ArrowUp");
    key(card("c"), " ");
    tick(3);
    expect(onDrop).toHaveBeenCalledTimes(2);
    expect(order("list")).toEqual(["b", "c", "a"]);
    act(() => root!.unmount());
    root = null;
    await Promise.resolve();
    expect(document.querySelectorAll("[data-dnd-live]")).toHaveLength(0);
  });
});

describe("useDragOverlay and useDragState", () => {
  it("moves the registered overlay and reads the source while dragging", () => {
    function Overlaid(): JSX.Element {
      const [cards, setCards] = useState(["a", "b", "c"]);
      const dnd = useDnd({
        frame,
        preview: overlayPreview,
        onDrop: (result) => setCards((current) => applyListDrop(current, result, { key: (c) => c })),
      });
      const overlay = useDragOverlay(dnd);
      const phase = useDragState(dnd, (state) => state.phase);
      return (
        <>
          <Zone dnd={dnd} id="list" cards={cards} left={0} />
          <div ref={overlay.ref} data-overlay={overlay.source?.primary ?? ""} data-op={overlay.operation ?? ""} />
          <p data-phase={phase} />
        </>
      );
    }
    mount(<Overlaid />);
    const end = drag("a", 0, 45);
    const overlay = container.querySelector<HTMLElement>("[data-overlay]")!;
    expect(overlay.getAttribute("data-overlay")).toBe("a");
    expect(overlay.getAttribute("data-op")).toBe("move");
    expect(overlay.style.transform).not.toBe("");
    expect(card("a").style.visibility).toBe("hidden");
    expect(container.querySelector("[data-phase]")!.getAttribute("data-phase")).toBe("dragging");
    release(end);
    expect(container.querySelector("[data-phase]")!.getAttribute("data-phase")).toBe("idle");
    expect(overlay.getAttribute("data-overlay")).toBe("");
  });
});
