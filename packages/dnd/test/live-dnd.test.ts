/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop, trackFromRects } from "@bevelo/runtime";
import type { ManualFrameLoop, TrackSource } from "@bevelo/runtime";
import { createDnd } from "../src/live/dnd";
import { clonePreview } from "../src/live/preview";
import type { Dnd, DndOptions } from "../src/live/dnd";
import { flipSettle } from "../src/live/settle";
import type { SettleContext } from "../src/live/settle";
import type { DropResult, Operation } from "../src/pure/state";
import { outline } from "../src/pure/tree";

const ROW = 20;
const WIDTH = 100;

// jsdom has no PointerEvent and no layout: pointer fields go on a MouseEvent, and every
// rect below is declared from the element's place among its siblings.
function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [name, value] of [["pointerId", 1], ["isPrimary", true], ["pointerType", "mouse"]] as const) {
    Object.defineProperty(event, name, { value });
  }
  return event as unknown as PointerEvent;
}

function key(target: EventTarget, name: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

/** A column at viewport x `left`: rows stacked by their DOM order, shifted by the column's scroll. */
function column(id: string, keys: readonly string[], left = 0): { el: HTMLElement; rows: Map<string, HTMLElement> } {
  const el = document.createElement("ul");
  el.id = id;
  el.getBoundingClientRect = () => rect(left, 0, WIDTH, 400);
  const rows = new Map<string, HTMLElement>();
  for (const k of keys) {
    const row = document.createElement("li");
    row.textContent = k;
    row.tabIndex = 0;
    row.getBoundingClientRect = () => {
      const index = [...el.children].indexOf(row);
      return rect(left, index * ROW - el.scrollTop, WIDTH, ROW);
    };
    el.append(row);
    rows.set(k, row);
  }
  document.body.append(el);
  return { el, rows };
}

let frame: ManualFrameLoop;
let dnd: Dnd<Operation> | null = null;

function setup<Op extends Operation>(options: Partial<DndOptions<Op>> & { operations: readonly Op[] }) {
  frame = createManualFrameLoop();
  const drops: DropResult<Op>[] = [];
  const handle = createDnd<Op>({ onDrop: (result) => drops.push(result), frame, ...options });
  dnd = handle as unknown as Dnd<Operation>;
  return { dnd: handle, drops };
}

function register(handle: Dnd<Operation> | Dnd<"move"> | Dnd<"move" | "copy">, id: string, keys: readonly string[], left = 0) {
  const col = column(id, keys, left);
  const zone = (handle as Dnd<Operation>).zone({ id, items: keys });
  zone.attach(col.el);
  for (const [k, row] of col.rows) (handle as Dnd<Operation>).item(k, row);
  return { ...col, zone };
}

const tick = (ms = 16): void => frame.advance(ms);

/** Presses at a row centre and drags by (dx, dy) in two moves, a frame after each. */
function drag(row: HTMLElement, dx: number, dy: number): { x: number; y: number } {
  const box = row.getBoundingClientRect();
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  row.dispatchEvent(pointer("pointerdown", start.x, start.y));
  document.dispatchEvent(pointer("pointermove", start.x, start.y + 3));
  tick();
  const end = { x: start.x + dx, y: start.y + dy };
  document.dispatchEvent(pointer("pointermove", end.x, end.y));
  tick();
  return end;
}

const liveText = (): string => document.querySelector("[data-dnd-live]")?.textContent ?? "";

afterEach(() => {
  dnd?.dispose();
  dnd = null;
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("createDnd pointer drags", () => {
  it("starts a pointer drag from a handle nested inside its item", () => {
    const { dnd } = setup({ operations: ["move"] });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    const grip = document.createElement("span");
    a.append(grip);
    dnd.handle("a", grip);
    // The item's own capture listener runs first and refuses (the handle owns the press);
    // the handle's listener must still be able to take it.
    grip.dispatchEvent(pointer("pointerdown", 50, 10));
    document.dispatchEvent(pointer("pointermove", 50, 14));
    expect(dnd.state.get().phase).toBe("dragging");
    document.dispatchEvent(pointer("pointerup", 50, 14));
  });

  it("does not start a drag from the item body once a handle is registered", () => {
    const { dnd } = setup({ operations: ["move"] });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    const grip = document.createElement("span");
    a.append(grip);
    dnd.handle("a", grip);
    a.dispatchEvent(pointer("pointerdown", 50, 10));
    document.dispatchEvent(pointer("pointermove", 50, 30));
    expect(dnd.state.get().phase).toBe("idle");
    document.dispatchEvent(pointer("pointerup", 50, 30));
  });

  it("activates past the distance and drops a move by key", () => {
    const { dnd, drops } = setup({ operations: ["move"] });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    a.dispatchEvent(pointer("pointerdown", 50, 10));
    document.dispatchEvent(pointer("pointermove", 50, 11));
    expect(dnd.state.get().phase).toBe("idle");
    document.dispatchEvent(pointer("pointermove", 50, 14));
    expect(dnd.state.get().phase).toBe("dragging");
    document.dispatchEvent(pointer("pointermove", 50, 56));
    tick();
    document.dispatchEvent(pointer("pointerup", 50, 56));
    expect(drops).toEqual([{ operation: "move", zone: "list", ids: ["a"], from: [{ parentId: "list", before: "b" }], to: { parentId: "list", before: null }, depth: 0 }]);
  });

  it("shifts siblings, hides the source and shows a clone that goes after the drop", () => {
    const { dnd } = setup({ operations: ["move"], preview: clonePreview });
    const { el, rows, zone } = register(dnd, "list", ["a", "b", "c"]);
    drag(rows.get("a")!, 0, 45);
    expect(rows.get("a")!.style.visibility).toBe("hidden");
    expect(rows.get("b")!.style.transform).toBe("translate3d(0px, -20px, 0)");
    expect(document.querySelectorAll("[data-drag-preview]")).toHaveLength(1);
    document.dispatchEvent(pointer("pointerup", 50, 55));
    el.insertBefore(rows.get("a")!, rows.get("c")!);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    tick();
    expect(document.querySelector("[data-drag-preview]")).toBeNull();
    expect(rows.get("b")!.style.transform).toBe("");
    expect(rows.get("a")!.style.visibility).toBe("");
    expect(dnd.state.get().phase).toBe("idle");
  });

  it("moves across zones", () => {
    const { dnd, drops } = setup({ operations: ["move"] });
    const todo = register(dnd, "todo", ["a", "b"]);
    register(dnd, "done", ["x", "y"], 200);
    drag(todo.rows.get("a")!, 200, 20);
    document.dispatchEvent(pointer("pointerup", 250, 30));
    expect(drops[0]?.zone).toBe("done");
    expect(drops[0]?.to).toEqual({ parentId: "done", before: "y" });
  });

  it("copies while Alt is held, through the default policy", () => {
    const { dnd, drops } = setup({ operations: ["move", "copy"] });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    drag(rows.get("a")!, 0, 50);
    expect(dnd.state.get()).toMatchObject({ operation: "move" });
    key(document, "Alt", { altKey: true });
    expect(dnd.state.get()).toMatchObject({ operation: "copy" });
    document.dispatchEvent(pointer("pointerup", 50, 60));
    expect(drops[0]?.operation).toBe("copy");
  });

  it("drops nothing where the policy answers null", () => {
    const { dnd, drops } = setup({ operations: ["move"], policy: () => null });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    drag(rows.get("a")!, 0, 50);
    expect(dnd.state.get()).toMatchObject({ phase: "dragging", target: null });
    document.dispatchEvent(pointer("pointerup", 50, 60));
    expect(drops).toEqual([]);
  });

  it("carries the selection when the pressed item is in it", () => {
    const { dnd, drops } = setup({ operations: ["move"], selection: () => ["c", "a"] });
    const { rows } = register(dnd, "list", ["a", "b", "c", "d"]);
    drag(rows.get("a")!, 0, 70);
    document.dispatchEvent(pointer("pointerup", 50, 80));
    expect(drops[0]?.ids).toEqual(["a", "c"]);
  });

  it("indents a tree row by horizontal travel", () => {
    const { dnd } = setup({ operations: ["move"] });
    const col = column("doc", ["a", "b", "c"]);
    const depths = new Map([["a", 0], ["b", 0], ["c", 0]]);
    const zone = dnd.zone({ id: "doc", items: ["a", "b", "c"], tree: { indent: 24, outline, depthOf: (k) => depths.get(k) ?? 0 } });
    zone.attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    drag(col.rows.get("b")!, 26, 0);
    expect(dnd.state.get()).toMatchObject({ target: { kind: "gap", depth: 1, placement: { parentId: "a" } } });
  });

  it("autoscrolls near the zone edge and stops away from it", () => {
    const { dnd } = setup({ operations: ["move"] });
    const { el, rows } = register(dnd, "list", ["a", "b", "c"]);
    el.style.overflow = "auto";
    Object.defineProperty(el, "clientHeight", { value: 100 });
    Object.defineProperty(el, "clientWidth", { value: WIDTH });
    Object.defineProperty(el, "scrollHeight", { value: 1000 });
    el.getBoundingClientRect = () => rect(0, 0, WIDTH, 100);
    el.scrollBy = ((options: ScrollToOptions) => {
      el.scrollTop += options.top ?? 0;
    }) as Element["scrollBy"];
    drag(rows.get("a")!, 0, 85);
    tick(200);
    expect(el.scrollTop).toBeGreaterThan(0);
    document.dispatchEvent(pointer("pointermove", 50, 50));
    tick(32);
    const at = el.scrollTop;
    tick(200);
    expect(el.scrollTop).toBe(at);
  });

  it("notifies subscribers only when the state changes", () => {
    const { dnd } = setup({ operations: ["move"] });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const end = drag(rows.get("a")!, 0, 10);
    let calls = 0;
    dnd.state.subscribe(() => (calls += 1));
    tick(100);
    document.dispatchEvent(pointer("pointermove", end.x, end.y));
    tick();
    expect(calls).toBe(0);
    document.dispatchEvent(pointer("pointermove", end.x, end.y + 5));
    tick();
    expect(calls).toBe(1);
  });
});

describe("createDnd keyboard drags", () => {
  it("lifts, steps and drops with announcements", () => {
    const { dnd, drops } = setup({ operations: ["move"], label: (k) => "Card " + k });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    a.focus();
    key(a, " ");
    expect(dnd.state.get()).toMatchObject({ phase: "dragging", input: "keyboard" });
    tick();
    expect(liveText()).toBe("Picked up Card a, position 1 of 3.");
    key(a, "ArrowDown");
    key(a, "ArrowDown");
    tick();
    expect(liveText()).toBe("Card a, moved position 3 of 3.");
    key(a, " ");
    expect(drops[0]?.to).toEqual({ parentId: "list", before: null });
    tick();
    expect(liveText()).toBe("Card a dropped, moved position 3 of 3.");
  });

  it("cancels with Escape and calls no onDrop", () => {
    const { dnd, drops } = setup({ operations: ["move"] });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    key(a, "Enter");
    key(a, "ArrowDown");
    key(a, "Escape");
    tick();
    tick();
    expect(drops).toEqual([]);
    expect(dnd.state.get().phase).toBe("idle");
    expect(liveText()).toBe("Drag cancelled. a returned to its starting position.");
  });

  it("indents with the cross-axis arrow in a tree", () => {
    const { dnd, drops } = setup({ operations: ["move"] });
    const col = column("doc", ["a", "b"]);
    const zone = dnd.zone({ id: "doc", items: ["a", "b"], tree: { indent: 24, outline, depthOf: () => 0 } });
    zone.attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    const b = col.rows.get("b")!;
    key(b, " ");
    key(b, "ArrowRight");
    key(b, " ");
    expect(drops[0]).toMatchObject({ to: { parentId: "a", before: null }, depth: 1 });
  });
});

describe("createDnd drop sequence", () => {
  function settled() {
    const calls: SettleContext[] = [];
    const settle = (ctx: SettleContext): Promise<void> => {
      calls.push(ctx);
      return Promise.resolve();
    };
    return { calls, settle: flipSettle(settle) };
  }

  it("measures after the zone update that carries the app's commit", () => {
    vi.useFakeTimers();
    const { calls, settle } = settled();
    const { dnd } = setup({ operations: ["move"], settle });
    const { el, rows, zone } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    tick(48);
    expect(calls).toHaveLength(0);
    el.append(a);
    zone.update({ id: "list", items: ["b", "c", "a"] });
    tick();
    expect(calls).toHaveLength(1);
    const primary = calls[0]!.moves.find((move) => move.el === a);
    expect(primary?.to.y).toBe(40);
  });

  it("animates back when the commit never comes", () => {
    vi.useFakeTimers();
    const { calls, settle } = settled();
    const { dnd } = setup({ operations: ["move"], settle, commitTimeoutMs: 100 });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    key(a, " ");
    key(a, "ArrowDown");
    key(a, " ");
    tick(48);
    expect(calls).toHaveLength(0);
    vi.advanceTimersByTime(100);
    tick();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.moves.find((move) => move.el === a)?.to.y).toBe(0);
  });
});

describe("createDnd virtual zones", () => {
  it("hit-tests unmounted rows, reveals them and retains the dragged key", () => {
    vi.useFakeTimers();
    const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
    const released = vi.fn();
    const retain = vi.fn((_: readonly string[]) => released);
    const reveal = vi.fn();
    const track = trackFromRects(keys, (k) => rect(0, keys.indexOf(k) * ROW, WIDTH, ROW), "y", 1);
    const source: TrackSource = { track: () => track, origin: () => ({ x: 0, y: 0 }), retain, reveal };
    const { dnd, drops } = setup({ operations: ["move"] });
    const col = column("rows", keys.slice(0, 10));
    dnd.zone({ id: "rows", source }).attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    const first = col.rows.get("k0")!;
    key(first, " ");
    expect(retain).toHaveBeenCalledWith(["k0"]);
    for (let i = 0; i < 30; i += 1) key(first, "ArrowDown");
    tick();
    expect(reveal).toHaveBeenLastCalledWith(31);
    key(first, " ");
    expect(drops[0]?.to).toEqual({ parentId: "rows", before: "k31" });
    vi.advanceTimersByTime(250);
    tick();
    tick();
    expect(released).toHaveBeenCalledTimes(1);
  });
});
