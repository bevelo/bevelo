// useDnd, useDropZone and useDragItem on Svelte: a board of keyed columns whose rows register
// through {@attach}, reordered by pointer and keyboard, within a column and across two, with
// the app applying each drop to its $state and the engine waiting for that commit.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { boardZones, operations } from "@bevelo/dnd/dom";
import type { DndPlugins } from "@bevelo/dnd/dom";
import type { DropResult } from "@bevelo/dnd/state";
import BoardHarness from "./dnd-board-harness.svelte";

let app: Record<string, unknown> | undefined;
let frame: ManualFrameLoop;

afterEach(() => {
  if (app !== undefined) unmount(app);
  app = undefined;
  document.body.replaceChildren();
});

// jsdom has no PointerEvent: the pointer fields go on a MouseEvent.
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

/** Runs frames, flushing Svelte between them so a commit reaches the DOM and the zone. */
function tick(frames = 1): void {
  for (let i = 0; i < frames; i += 1) {
    flushSync();
    frame.advance(16);
  }
  flushSync();
}

function board(columns: Record<string, string[]>, props: { plugins?: DndPlugins } = {}) {
  frame = createManualFrameLoop();
  const drops: DropResult[] = [];
  const target = document.createElement("div");
  document.body.append(target);
  app = mount(BoardHarness, { target, props: { columns, frame, onDrop: (result: DropResult) => drops.push(result), ...props } });
  flushSync();
  const order = (zone: string): string[] =>
    [...target.querySelectorAll(`[data-zone="${zone}"] [data-key]`)].map((el) => el.getAttribute("data-key")!);
  const row = (k: string): HTMLElement => target.querySelector<HTMLElement>(`[data-key="${k}"]`)!;
  const zone = (id: string): HTMLElement => target.querySelector<HTMLElement>(`[data-zone="${id}"]`)!;
  return { drops, order, row, zone };
}

/** Presses at a row's centre and moves by (dx, dy), a frame after each move. */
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

describe("useDnd on Svelte", () => {
  it("reorders a list by pointer and settles once the app commits", () => {
    const { drops, order, row, zone } = board({ list: ["a", "b", "c"] });
    const end = drag(row("a"), 0, 38);
    expect(row("a").getAttribute("data-lifted")).toBe("true");
    expect(row("a").getAttribute("aria-pressed")).toBe("true");
    expect(zone("list").getAttribute("data-over")).toBe("true");
    expect(zone("list").getAttribute("data-operation")).toBe("move");
    // At pointer y=48 the preview spans 38..58; its leading edge has passed c's
    // midpoint (50), so the drop lands after c.
    expect(zone("list").getAttribute("data-gap")).toBe("2");
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    expect(drops).toEqual([
      { operation: "move", zone: "list", ids: ["a"], from: [{ parentId: "list", before: "b" }], to: { parentId: "list", before: null }, depth: 0 },
    ]);
    tick(3);
    expect(order("list")).toEqual(["b", "c", "a"]);
    expect(row("a").getAttribute("data-lifted")).toBe("false");
    expect(row("a").getAttribute("aria-pressed")).toBe("false");
    expect(row("b").style.transform).toBe("");
    expect(zone("list").getAttribute("data-over")).toBe("false");
  });

  it("reorders a list from the keyboard and announces the drop", () => {
    const { drops, order, row } = board({ list: ["a", "b", "c"] });
    expect(row("a").getAttribute("role")).toBe("button");
    expect(row("a").getAttribute("tabindex")).toBe("0");
    key(row("a"), " ");
    tick();
    expect(row("a").getAttribute("aria-pressed")).toBe("true");
    key(document, "ArrowDown");
    tick();
    key(document, "ArrowDown");
    tick();
    key(document, " ");
    expect(drops[0]).toMatchObject({ operation: "move", ids: ["a"], to: { parentId: "list", before: null } });
    tick(3);
    expect(order("list")).toEqual(["b", "c", "a"]);
    expect(document.querySelector("[data-dnd-live]")?.textContent ?? "").not.toBe("");
  });

  it("moves a row across two zones by pointer", () => {
    const { drops, order, row, zone } = board({ todo: ["a", "b"], done: ["x", "y"] });
    const end = drag(row("a"), 200, 20);
    expect(zone("done").getAttribute("data-over")).toBe("true");
    expect(zone("todo").getAttribute("data-over")).toBe("false");
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    expect(drops[0]).toMatchObject({ zone: "done", to: { parentId: "done", before: "y" } });
    tick(3);
    expect(order("todo")).toEqual(["b"]);
    expect(order("done")).toEqual(["x", "a", "y"]);
  });

  it("moves a row across two zones from the keyboard", () => {
    const { drops, order, row } = board({ todo: ["a", "b"], done: ["x", "y"] });
    key(row("b"), "Enter");
    tick();
    key(document, "ArrowRight");
    tick();
    key(document, "Enter");
    expect(drops[0]).toMatchObject({ operation: "move", zone: "done", ids: ["b"] });
    tick(3);
    expect(order("todo")).toEqual(["a"]);
    expect(order("done")).toContain("b");
  });

  it("copies through the default policy while Alt is held, and keeps the original", () => {
    const { drops, order, row, zone } = board({ todo: ["a", "b"], done: ["x"] }, { plugins: [boardZones(), operations(["move", "copy"])] });
    const end = drag(row("a"), 200, 20);
    expect(zone("done").getAttribute("data-operation")).toBe("move");
    key(document, "Alt", { altKey: true });
    tick();
    expect(zone("done").getAttribute("data-operation")).toBe("copy");
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    expect(drops[0]?.operation).toBe("copy");
    tick(3);
    expect(order("todo")).toEqual(["a", "b"]);
    expect(order("done")).toEqual(["x", "a-copy"]);
  });
});
