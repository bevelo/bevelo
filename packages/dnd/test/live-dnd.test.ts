/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop, trackFromRects } from "@bevelo/runtime";
import type { ManualFrameLoop, TrackSource } from "@bevelo/runtime";
import { createDnd } from "../src/live/dnd";
import type { Dnd, DndOptions, DndPlugins, OperationsOf } from "../src/live/dnd";
import { monitorDrag } from "../src/live/monitor";
import type { DragLifecycleEvent } from "../src/pure/lifecycle";
import { autoscroll, observeZones, selection, treeZones, virtualZones } from "../src/live/plugins";
import { clonePreview } from "../src/live/preview";
import type { PreviewStrategy } from "../src/live/preview";
import { createWriter, varsChannel } from "../src/live/writer";
import type { AnyZoneSpec } from "../src/live/zones";
import { boardZones, operations } from "../src/pure/plugins";
import { flipSettle } from "../src/live/settle";
import type { SettleContext } from "../src/live/settle";
import { noModifiers } from "../src/pure/state";
import type { DragState, DropResult, Operation } from "../src/pure/state";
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

/** The translate an element paints with: its inline transform, or the drag channel's custom properties. */
function painted(el: HTMLElement): { x: number; y: number } {
  const inline = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(el.style.transform);
  if (inline !== null) return { x: Number(inline[1]), y: Number(inline[2]) };
  const x = Number.parseFloat(el.style.getPropertyValue("--bevelo-drag-x"));
  const y = Number.parseFloat(el.style.getPropertyValue("--bevelo-drag-y"));
  return { x: Number.isNaN(x) ? 0 : x, y: Number.isNaN(y) ? 0 : y };
}

/** A column at viewport x `left`: rows stacked by their DOM order, shifted by the column's scroll and painted where they are translated. */
function column(id: string, keys: readonly string[], left = 0, width = WIDTH): { el: HTMLElement; rows: Map<string, HTMLElement> } {
  const el = document.createElement("ul");
  el.id = id;
  el.getBoundingClientRect = () => rect(left, 0, width, 400);
  const rows = new Map<string, HTMLElement>();
  for (const k of keys) {
    const row = document.createElement("li");
    row.textContent = k;
    row.tabIndex = 0;
    row.getBoundingClientRect = () => {
      const index = [...el.children].indexOf(row);
      const by = painted(row);
      return rect(left + by.x, index * ROW - el.scrollTop + by.y, width, ROW);
    };
    el.append(row);
    rows.set(k, row);
  }
  document.body.append(el);
  return { el, rows };
}

let frame: ManualFrameLoop;
type AnyDnd = Dnd<Operation, AnyZoneSpec>;
let dnd: AnyDnd | null = null;

function setup<const P extends DndPlugins = []>(options: Partial<DndOptions<OperationsOf<P>, P>> = {}) {
  frame = createManualFrameLoop();
  const drops: DropResult<OperationsOf<P>>[] = [];
  const handle = createDnd<P>({ onDrop: (result) => drops.push(result), frame, ...options });
  dnd = handle as unknown as AnyDnd;
  return { dnd: handle as unknown as AnyDnd, drops };
}

function register(handle: AnyDnd, id: string, keys: readonly string[], left = 0, width = WIDTH) {
  const col = column(id, keys, left, width);
  const zone = handle.zone({ id, items: keys });
  zone.attach(col.el);
  const unitems = new Map<string, () => void>();
  for (const [k, row] of col.rows) unitems.set(k, handle.item(k, row));
  return { ...col, zone, unitems };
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
    const { dnd } = setup();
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

  it("keeps a same-element rebind active when its old detach is deferred", () => {
    // The first unbind runs only when the drop settles; it must not remove the second binding.
    const { dnd } = setup();
    const { rows, zone, unitems } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;

    drag(a, 0, 45);
    document.dispatchEvent(pointer("pointerup", 50, 55));
    unitems.get("a")!();
    dnd.item("a", a);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    tick();
    expect(dnd.state.get().phase).toBe("idle");

    a.dispatchEvent(pointer("pointerdown", 50, 30));
    document.dispatchEvent(pointer("pointermove", 50, 34));
    expect(dnd.state.get().phase).toBe("dragging");
  });

  it("does not start a drag from the item body once a handle is registered", () => {
    const { dnd } = setup();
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
    const { dnd, drops } = setup();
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
    const { dnd } = setup({ preview: clonePreview });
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

  it("lets a host preview constrain its placement", () => {
    const constrained: PreviewStrategy = (_item, overlay) => ({
      el: overlay!,
      owned: false,
      constrain: (position) => ({ x: 12, y: Math.max(20, Math.min(80, position.y)) }),
    });
    const { dnd } = setup({ preview: constrained });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const overlay = document.createElement("div");
    overlay.getBoundingClientRect = () => {
      const by = painted(overlay);
      return rect(by.x, by.y, 20, 20);
    };
    document.body.append(overlay);
    dnd.overlay(overlay);
    drag(rows.get("a")!, 50, 140);
    expect(painted(overlay)).toEqual({ x: 12, y: 80 });
    document.dispatchEvent(pointer("pointercancel", 100, 150));
  });

  it("extends a zone hit frame by hitSlop without moving its track", () => {
    const { dnd, drops } = setup();
    const col = column("list", ["a", "b", "c"], 72);
    const scroller = document.createElement("div");
    scroller.style.overflowX = "auto";
    scroller.getBoundingClientRect = () => rect(72, 0, 400, 400);
    Object.defineProperties(scroller, {
      clientWidth: { value: 400 },
      clientHeight: { value: 400 },
    });
    document.body.append(scroller);
    scroller.append(col.el);
    const zone = dnd.zone({ id: "list", items: ["a", "b", "c"], hitSlop: { left: 56 } });
    zone.attach(col.el);
    for (const [key, row] of col.rows) dnd.item(key, row);

    const grip = document.createElement("span");
    document.body.append(grip);
    dnd.handle("a", grip);
    grip.dispatchEvent(pointer("pointerdown", 34, 10));
    document.dispatchEvent(pointer("pointermove", 34, 14));
    document.dispatchEvent(pointer("pointermove", 34, 56));
    tick();
    document.dispatchEvent(pointer("pointerup", 34, 56));

    expect(drops).toEqual([
      { operation: "move", zone: "list", ids: ["a"], from: [{ parentId: "list", before: "b" }], to: { parentId: "list", before: null }, depth: 0 },
    ]);
  });

  it("moves across zones", () => {
    const { dnd, drops } = setup({ plugins: [boardZones()] });
    const todo = register(dnd, "todo", ["a", "b"]);
    register(dnd, "done", ["x", "y"], 200);
    drag(todo.rows.get("a")!, 200, 20);
    document.dispatchEvent(pointer("pointerup", 250, 30));
    expect(drops[0]?.zone).toBe("done");
    expect(drops[0]?.to).toEqual({ parentId: "done", before: "y" });
  });

  it("carries registered item and zone identities into the drop result", () => {
    const { dnd, drops } = setup();
    const col = column("doc", ["a", "b", "c"]);
    const zoneEntity = { type: "document", scope: "page-1" } as const;
    const sourceEntity = { type: "block", scope: "page-1" } as const;
    const zone = dnd.zone({ id: "doc", items: ["a", "b", "c"], entity: zoneEntity });
    zone.attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row, k === "a" ? { entity: sourceEntity } : undefined);
    drag(col.rows.get("a")!, 0, 50);
    document.dispatchEvent(pointer("pointerup", 50, 60));
    expect(drops[0]).toMatchObject({ sourceEntity, targetZoneEntity: zoneEntity });
  });

  it("targets the smaller nested zone while dragging", () => {
    const { dnd } = setup({ plugins: [boardZones()] });
    register(dnd, "outer", ["o"], 0, 100);
    const inner = register(dnd, "inner", ["i"], 10, 40);
    const row = inner.rows.get("i")!;
    row.dispatchEvent(pointer("pointerdown", 30, 10));
    document.dispatchEvent(pointer("pointermove", 33, 10));
    tick();
    expect(dnd.state.get()).toMatchObject({ phase: "dragging", hit: { zoneId: "inner" } });
    document.dispatchEvent(pointer("pointercancel", 33, 10));
  });

  it("copies while Alt is held, through the default policy", () => {
    const { dnd, drops } = setup({ plugins: [operations(["move", "copy"])] });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    drag(rows.get("a")!, 0, 50);
    expect(dnd.state.get()).toMatchObject({ operation: "move" });
    key(document, "Alt", { altKey: true });
    expect(dnd.state.get()).toMatchObject({ operation: "copy" });
    document.dispatchEvent(pointer("pointerup", 50, 60));
    expect(drops[0]?.operation).toBe("copy");
  });

  it("drops nothing where the policy answers null", () => {
    const { dnd, drops } = setup({ policy: () => null });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    drag(rows.get("a")!, 0, 50);
    expect(dnd.state.get()).toMatchObject({ phase: "dragging", target: null });
    document.dispatchEvent(pointer("pointerup", 50, 60));
    expect(drops).toEqual([]);
  });

  it("carries the selection when the pressed item is in it", () => {
    const { dnd, drops } = setup({ plugins: [selection(() => ["c", "a"])] });
    const { rows } = register(dnd, "list", ["a", "b", "c", "d"]);
    drag(rows.get("a")!, 0, 70);
    document.dispatchEvent(pointer("pointerup", 50, 80));
    expect(drops[0]?.ids).toEqual(["a", "c"]);
  });

  it("indents a tree row by horizontal travel", () => {
    const { dnd } = setup({ plugins: [treeZones(outline)] });
    const col = column("doc", ["a", "b", "c"]);
    const depths = new Map([["a", 0], ["b", 0], ["c", 0]]);
    const zone = dnd.zone({ id: "doc", items: ["a", "b", "c"], tree: { indent: 24, depthOf: (k) => depths.get(k) ?? 0 } });
    zone.attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    drag(col.rows.get("b")!, 26, 0);
    expect(dnd.state.get()).toMatchObject({ target: { kind: "gap", depth: 1, placement: { parentId: "a" } } });
  });

  it("does not report a carried row to tree expansion", () => {
    const seen: (string | null)[] = [];
    const { dnd } = setup({ plugins: [treeZones(outline)] });
    const col = column("doc", ["a", "b", "c"]);
    const zone = dnd.zone({
      id: "doc",
      items: ["a", "b", "c"],
      tree: { indent: 24, depthOf: () => 0, expand: (key) => seen.push(key) },
    });
    zone.attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    drag(col.rows.get("b")!, 0, 4);
    expect(seen).not.toContain("b");
  });

  function scrolling(keys: readonly string[]) {
    const { dnd } = setup({ plugins: [autoscroll()] });
    const { el, rows } = register(dnd, "list", keys);
    el.style.overflow = "auto";
    Object.defineProperty(el, "clientHeight", { value: 100 });
    Object.defineProperty(el, "clientWidth", { value: WIDTH });
    Object.defineProperty(el, "scrollHeight", { value: 1000 });
    el.getBoundingClientRect = () => rect(0, 0, WIDTH, 100);
    el.scrollBy = ((options: ScrollToOptions) => {
      el.scrollTop += options.top ?? 0;
    }) as Element["scrollBy"];
    return { el, rows };
  }

  it("autoscrolls near the zone edge and stops away from it", () => {
    const { el, rows } = scrolling(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]);
    drag(rows.get("a")!, 0, 85);
    tick(200);
    expect(el.scrollTop).toBeGreaterThan(0);
    document.dispatchEvent(pointer("pointermove", 50, 50));
    tick(32);
    const at = el.scrollTop;
    tick(200);
    expect(el.scrollTop).toBe(at);
  });

  it("does not scroll into the room the preview makes past the end of every zone", () => {
    const { el, rows } = scrolling(["a", "b", "c"]);
    drag(rows.get("a")!, 0, 85);
    tick(400);
    expect(el.scrollTop).toBe(0);
  });

  it("notifies subscribers only when the state changes", () => {
    const { dnd } = setup();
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

describe("monitorDrag", () => {
  it("emits start, update, end and settled with the escape reason", () => {
    const { dnd } = setup();
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const events: DragLifecycleEvent[] = [];
    const stop = monitorDrag(dnd.state, (event) => events.push(event));
    const a = rows.get("a")!;
    key(a, "Enter");
    key(a, "ArrowDown");
    key(a, "Escape");
    tick();
    tick();
    stop();
    expect(events.map((event) => event.type)).toEqual(["start", "update", "end", "settled"]);
    expect(events[2]).toMatchObject({ state: { outcome: { type: "cancel", reason: "escape" } } });
    expect(events[3]).toMatchObject({ state: { outcome: { type: "cancel", reason: "escape" } } });
  });

  it("maps a native pointer cancellation to pointercancel for every subscriber", () => {
    const { dnd } = setup();
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const first: DragLifecycleEvent[] = [];
    const second: DragLifecycleEvent[] = [];
    monitorDrag(dnd.state, (event) => first.push(event));
    monitorDrag(dnd.state, (event) => second.push(event));
    const a = rows.get("a")!;
    a.dispatchEvent(pointer("pointerdown", 50, 10));
    document.dispatchEvent(pointer("pointermove", 50, 14));
    document.dispatchEvent(pointer("pointercancel", 50, 14));
    tick();
    tick();
    expect(first.map((event) => event.type)).toEqual(["start", "end", "settled"]);
    expect(second.map((event) => event.type)).toEqual(first.map((event) => event.type));
    expect(first[1]).toMatchObject({ state: { outcome: { type: "cancel", reason: "pointercancel" } } });
  });

  it("names a window blur cancellation", () => {
    const { dnd } = setup();
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const events: DragLifecycleEvent[] = [];
    monitorDrag(dnd.state, (event) => events.push(event));
    const a = rows.get("a")!;
    key(a, "Enter");
    window.dispatchEvent(new Event("blur"));
    tick();
    tick();
    expect(events.map((event) => event.type)).toEqual(["start", "end", "settled"]);
    expect(events[1]).toMatchObject({ state: { input: "keyboard", outcome: { type: "cancel", reason: "blur" } } });
  });

  it("does not replay a start to a monitor attached mid-drag", () => {
    const { dnd } = setup();
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    key(a, "Enter");
    const events: DragLifecycleEvent[] = [];
    const stop = monitorDrag(dnd.state, (event) => events.push(event));
    key(a, "ArrowDown");
    stop();
    expect(events.map((event) => event.type)).toEqual(["update"]);
    expect(dnd.state.get().phase).toBe("dragging");
    key(a, "Escape");
  });
});

describe("createDnd keyboard drags", () => {
  it("lets a composite handle choose its nested keyboard input", () => {
    const { dnd } = setup({
      keyboardActivation: (event) =>
        event.target instanceof HTMLElement && event.target.dataset["keyboardHandle"] !== undefined,
    });
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    dnd.handle("a", a);
    const grip = document.createElement("button");
    grip.dataset["keyboardHandle"] = "";
    const action = document.createElement("button");
    a.append(grip, action);

    key(action, " ");
    expect(dnd.state.get().phase).toBe("idle");
    key(grip, " ");
    expect(dnd.state.get()).toMatchObject({ phase: "dragging", input: "keyboard" });
    key(grip, "Escape");
  });

  it("keeps nested key input inactive without a composite keyboard policy", () => {
    const { dnd } = setup();
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    dnd.handle("a", a);
    const grip = document.createElement("button");
    a.append(grip);

    key(grip, " ");
    expect(dnd.state.get().phase).toBe("idle");
  });

  it("lifts, steps and drops with announcements", () => {
    const { dnd, drops } = setup({ label: (k) => "Card " + k });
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

  it("ignores lift keys bubbled out of nested cell content", () => {
    const { dnd } = setup();
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    const cell = document.createElement("div");
    cell.tabIndex = 0;
    a.append(cell);

    key(cell, " ");
    expect(dnd.state.get().phase).toBe("idle");

    key(a, " ");
    expect(dnd.state.get().phase).toBe("dragging");
    key(a, "Escape");
  });

  it("cancels with Escape and calls no onDrop", () => {
    const { dnd, drops } = setup();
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

  it("swallows the click of the release after Escape, and only that one", () => {
    vi.useFakeTimers();
    const { dnd } = setup();
    const { rows } = register(dnd, "list", ["a", "b", "c"]);
    const a = rows.get("a")!;
    let clicks = 0;
    a.addEventListener("click", () => (clicks += 1));
    const at = drag(a, 0, 40);
    key(a, "Escape");
    tick();
    vi.advanceTimersByTime(500);
    a.dispatchEvent(pointer("pointerup", at.x, at.y));
    a.click();
    expect(clicks).toBe(0);
    vi.advanceTimersByTime(1);
    a.click();
    expect(clicks).toBe(1);
  });

  it("indents with the cross-axis arrow in a tree", () => {
    const { dnd, drops } = setup({ plugins: [treeZones(outline)] });
    const col = column("doc", ["a", "b"]);
    const zone = dnd.zone({ id: "doc", items: ["a", "b"], tree: { indent: 24, depthOf: () => 0 } });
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
    const { dnd } = setup({ settle });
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
    const { dnd } = setup({ settle, commitTimeoutMs: 100 });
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
    const { dnd, drops } = setup({ plugins: [virtualZones()] });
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
    expect(released).not.toHaveBeenCalled();
    tick();
    expect(released).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenLastCalledWith(0);
  });

  it("reveals the primary at its committed index before releasing retention", () => {
    const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
    let order = [...keys];
    let version = 0;
    const events: string[] = [];
    const released = vi.fn(() => events.push("release"));
    const retain = vi.fn((_: readonly string[]) => released);
    const reveal = vi.fn((index: number) => events.push("reveal:" + String(index)));
    const source: TrackSource = {
      track: () => trackFromRects(order, (k) => rect(0, order.indexOf(k) * ROW, WIDTH, ROW), "y", version),
      origin: () => ({ x: 0, y: 0 }),
      retain,
      reveal,
    };
    const { dnd, drops } = setup({
      plugins: [virtualZones()],
      onDrop: (result) => {
        const without = order.filter((key) => key !== "k0");
        const before = result.to?.before ?? null;
        const at = before === null ? without.length : without.indexOf(before);
        order = [...without.slice(0, at), "k0", ...without.slice(at)];
        version += 1;
        drops.push(result);
      },
    });
    const col = column("rows", keys.slice(0, 10));
    dnd.zone({ id: "rows", source }).attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    const first = col.rows.get("k0")!;
    key(first, " ");
    key(first, "ArrowDown");
    tick();
    key(first, " ");
    expect(drops[0]?.to).toEqual({ parentId: "rows", before: "k2" });
    tick();
    expect(released).not.toHaveBeenCalled();
    tick();
    expect(reveal).toHaveBeenLastCalledWith(1);
    tick();
    expect(released).toHaveBeenCalledTimes(1);
    expect(events.lastIndexOf("reveal:1")).toBeLessThan(events.indexOf("release"));
  });

  it("keeps pointer teardown synchronous without revealing the primary", () => {
    const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
    const released = vi.fn();
    const retain = vi.fn((_: readonly string[]) => released);
    const reveal = vi.fn();
    const track = trackFromRects(keys, (k) => rect(0, keys.indexOf(k) * ROW, WIDTH, ROW), "y", 1);
    const source: TrackSource = { track: () => track, origin: () => ({ x: 0, y: 0 }), retain, reveal };
    const { dnd } = setup({ plugins: [virtualZones()] });
    const col = column("rows", keys.slice(0, 10));
    dnd.zone({ id: "rows", source }).attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    const first = col.rows.get("k0")!;
    first.dispatchEvent(pointer("pointerdown", 50, 10));
    document.dispatchEvent(pointer("pointermove", 50, 14));
    tick();
    expect(dnd.state.get().phase).toBe("dragging");
    dnd.cancel();
    tick();
    expect(released).toHaveBeenCalledTimes(1);
    expect(reveal).not.toHaveBeenCalled();
  });

  it("retains every carried key by default for compatibility", () => {
    const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
    const retain = vi.fn(() => () => {});
    const track = trackFromRects(keys, (k) => rect(0, keys.indexOf(k) * ROW, WIDTH, ROW), "y", 1);
    const source: TrackSource = { track: () => track, origin: () => ({ x: 0, y: 0 }), retain, reveal: () => {} };
    const { dnd } = setup({ plugins: [virtualZones(), selection(() => ["k0", "k2", "k4"])] });
    const col = column("rows", keys.slice(0, 10));
    dnd.zone({ id: "rows", source }).attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    key(col.rows.get("k0")!, " ");
    expect(retain).toHaveBeenCalledWith(["k0", "k2", "k4"]);
  });

  it("retains only the interaction primary while carrying a virtual selection", () => {
    const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
    const retain = vi.fn(() => () => {});
    const track = trackFromRects(keys, (k) => rect(0, keys.indexOf(k) * ROW, WIDTH, ROW), "y", 1);
    const source: TrackSource = { track: () => track, origin: () => ({ x: 0, y: 0 }), retain, reveal: () => {} };
    const { dnd, drops } = setup({ plugins: [virtualZones({ retain: "primary" }), selection(() => ["k0", "k2", "k4"])] });
    const col = column("rows", keys.slice(0, 10));
    dnd.zone({ id: "rows", source }).attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    const first = col.rows.get("k0")!;
    key(first, " ");
    expect(retain).toHaveBeenCalledWith(["k0"]);
    key(first, "ArrowDown");
    tick();
    key(first, " ");
    expect(drops[0]?.ids).toEqual(["k0", "k2", "k4"]);
  });

  it("flushes a pending keyboard reveal when the drop arrives in the same frame", () => {
    const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
    const reveal = vi.fn();
    const track = trackFromRects(keys, (k) => rect(0, keys.indexOf(k) * ROW, WIDTH, ROW), "y", 1);
    const source: TrackSource = { track: () => track, origin: () => ({ x: 0, y: 0 }), retain: () => () => {}, reveal };
    const { dnd, drops } = setup({ plugins: [virtualZones()] });
    const col = column("rows", keys.slice(0, 10));
    dnd.zone({ id: "rows", source }).attach(col.el);
    for (const [k, row] of col.rows) dnd.item(k, row);
    const first = col.rows.get("k0")!;
    key(first, " ");
    for (let i = 0; i < 30; i += 1) key(first, "ArrowDown");
    key(first, " ");
    expect(reveal).toHaveBeenLastCalledWith(31);
    expect(drops[0]?.to).toEqual({ parentId: "rows", before: "k31" });
  });
});

describe("createDnd plugins", () => {
  it("refuses a second zone without boardZones()", () => {
    const { dnd } = setup();
    register(dnd, "todo", ["a"]);
    expect(() => register(dnd, "done", ["x"], 200)).toThrow(/boardZones\(\)/);
  });

  it("does not autoscroll a pointer drag without autoscroll()", () => {
    const { dnd } = setup();
    const { el, rows } = register(dnd, "list", ["a", "b", "c"]);
    el.style.overflow = "auto";
    Object.defineProperty(el, "clientHeight", { value: 100 });
    Object.defineProperty(el, "scrollHeight", { value: 1000 });
    el.getBoundingClientRect = () => rect(0, 0, WIDTH, 100);
    el.scrollBy = ((options: ScrollToOptions) => {
      el.scrollTop += options.top ?? 0;
    }) as Element["scrollBy"];
    drag(rows.get("a")!, 0, 85);
    tick(200);
    expect(el.scrollTop).toBe(0);
  });

  it("re-measures a zone that resizes mid-drag with observeZones()", () => {
    const observed: (() => void)[] = [];
    class FakeObserver {
      constructor(private readonly report: () => void) {}
      observe(): void {
        observed.push(this.report);
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    const view = window as unknown as { ResizeObserver?: unknown };
    const previous = view.ResizeObserver;
    view.ResizeObserver = FakeObserver;
    try {
      const { dnd } = setup({ plugins: [observeZones()] });
      register(dnd, "list", ["a", "b"]);
      expect(observed).toHaveLength(1);
    } finally {
      view.ResizeObserver = previous;
    }
  });
});

describe("createDnd write channels", () => {
  it("writes shifts and hiding inline by default, and restores them", () => {
    const { dnd } = setup();
    const { el, rows, zone } = register(dnd, "list", ["a", "b", "c"]);
    rows.get("b")!.style.transform = "rotate(1deg)";
    drag(rows.get("a")!, 0, 45);
    expect(rows.get("b")!.style.transform).toBe("translate3d(0px, -20px, 0)");
    document.dispatchEvent(pointer("pointerup", 50, 55));
    el.insertBefore(rows.get("a")!, rows.get("c")!);
    zone.update({ id: "list", items: ["b", "a", "c"] });
    tick();
    tick();
    expect(rows.get("b")!.style.transform).toBe("rotate(1deg)");
  });

  it("writes only custom properties and a flag with varsChannel", () => {
    const { dnd, drops } = setup({ preview: clonePreview, channel: varsChannel });
    const { rows, zone } = register(dnd, "list", ["a", "b", "c"]);
    for (const row of rows.values()) row.style.transform = "scale(1)";
    drag(rows.get("a")!, 0, 45);
    const a = rows.get("a")!;
    const b = rows.get("b")!;
    expect(b.style.getPropertyValue("--bevelo-drag-y")).toBe("-20px");
    expect(b.style.getPropertyValue("--bevelo-drag-x")).toBe("0px");
    expect(a.hasAttribute("data-drag-hidden")).toBe(true);
    for (const row of rows.values()) {
      expect(row.style.transform).toBe("scale(1)");
      expect(row.style.visibility).toBe("");
    }
    // The layout rect subtracts the channel's own translate, so a re-measure mid-drag keeps the gap.
    const before = dnd.state.get();
    expect(before).toMatchObject({ target: { kind: "gap", index: 2 } });
    zone.update({ id: "list", items: ["a", "b", "c"] });
    tick();
    const after = dnd.state.get();
    expect(after).not.toBe(before);
    expect(after).toMatchObject({ target: { kind: "gap", index: 2 } });
    expect(after.phase === "dragging" && after.layout.zones[0]!.track.startOf(1)).toBe(ROW);
    document.dispatchEvent(pointer("pointerup", 50, 55));
    expect(drops[0]?.to).toEqual({ parentId: "list", before: null });
    zone.update({ id: "list", items: ["b", "c", "a"] });
    tick();
    tick();
    for (const row of rows.values()) {
      expect(row.style.getPropertyValue("--bevelo-drag-x")).toBe("");
      expect(row.style.getPropertyValue("--bevelo-drag-y")).toBe("");
      expect(row.hasAttribute("data-drag-hidden")).toBe(false);
    }
  });
});

describe("createDnd plugin types", () => {
  it("accepts a plugin's zone fields and operations only with that plugin", () => {
    const rules = { indent: 24, depthOf: () => 0 };
    const plain = createDnd({
      onDrop(result) {
        const move: "move" = result.operation;
        expect(move).toBe("move");
      },
    });
    // @ts-expect-error a tree spec needs treeZones()
    plain.zone({ id: "a", items: [], tree: rules }).dispose();
    // @ts-expect-error a source spec needs virtualZones()
    expect(() => plain.zone({ id: "b", source: null as unknown as TrackSource })).toBeTypeOf("function");
    plain.dispose();

    const full = createDnd({
      plugins: [treeZones(outline), virtualZones(), operations(["move", "copy"])],
      onDrop(result) {
        // @ts-expect-error a copy is possible once operations() allows it
        const move: "move" = result.operation;
        expect(move).toBeTruthy();
      },
    });
    full.zone({ id: "c", items: [], tree: rules }).dispose();
    full.zone({ id: "d", source: { track: () => trackFromRects([], () => undefined, "y", 0), origin: () => ({ x: 0, y: 0 }), retain: () => () => {}, reveal: () => {} } }).dispose();
    full.dispose();
  });
});

describe("varsChannel layout rects", () => {
  it("subtracts the painted translate while a transition carries it", () => {
    const writer = createWriter(varsChannel());
    const row = document.createElement("div");
    document.body.append(row);
    row.getBoundingClientRect = () => new DOMRect(10, 120, 100, 40);
    // The shift was cleared, but a stylesheet still transitions `translate` back: the
    // paint is 30px down, so the layout rect is 30px above it.
    writer.channel.move(row, null);
    row.getAnimations = () => [{} as Animation];
    row.style.translate = "0px 30px";
    expect(writer.rect(row)).toEqual({ x: 10, y: 90, width: 100, height: 40 });
    row.getAnimations = () => [];
    expect(writer.rect(row)).toEqual({ x: 10, y: 120, width: 100, height: 40 });
    row.remove();
  });
});


describe("drop target fact flags", () => {
  it("marks the facts key with its edge and reset clears both attributes", () => {
    const writer = createWriter(varsChannel());
    const target = document.createElement("div");
    document.body.append(target);
    const state: DragState = {
      phase: "dragging",
      input: "pointer",
      source: {
        ids: ["A"],
        carried: ["A"],
        primary: "A",
        from: [{ parentId: "z", before: "B" }],
        zoneId: "z",
        size: { width: 100, height: 20 },
        grab: { x: 0, y: 0 },
        depth: 0,
        height: 0,
      },
      pointer: { x: 0, y: 0 },
      modifiers: noModifiers,
      layout: { zones: [] },
      hit: null,
      depth: 0,
      operation: "move",
      target: {
        kind: "gap",
        zoneId: "z",
        placement: { parentId: null, before: null },
        index: 0,
        depth: 0,
        facts: { key: "B", edge: "beside-end" },
      },
    };

    const items = new Map([["B", { el: target }]]);
    writer.drag(state, items, new Map(), null, true);
    expect(target.getAttribute("data-drop-target")).toBe("");
    expect(target.getAttribute("data-drop-edge")).toBe("beside-end");

    const edged = {
      ...state,
      target: state.target?.kind === "gap" ? { ...state.target, facts: { key: "B", edge: "before" as const } } : state.target,
    };
    writer.drag(edged, items, new Map(), null, false);
    expect(target.getAttribute("data-drop-edge")).toBe("before");

    writer.drag({ ...edged, target: null }, items, new Map(), null, false);
    expect(target.hasAttribute("data-drop-target")).toBe(false);
    expect(target.hasAttribute("data-drop-edge")).toBe(false);

    writer.drag(state, items, new Map(), null, true);
    writer.reset();
    expect(target.hasAttribute("data-drop-target")).toBe(false);
    expect(target.hasAttribute("data-drop-edge")).toBe(false);
    target.remove();
  });
});
