// The shared sortable engine composing tree projection with a virtual source: keyboard
// movement steps through logical rows, the dragged row stays mounted outside the window,
// and the drop keeps tree parent identity. jsdom has no layout, so every rect is declared.

import { inPlacePreview, treeZones } from "@bevelo/dnd/dom";
import type { DropResult } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { createVirtualizer } from "@bevelo/virtual";
import type { Virtualizer } from "@bevelo/virtual";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createSortableEngine } from "../src/bindings/sortable-dnd";
import type { SortableEngine } from "../src/bindings/sortable-dnd";

interface LogicalRow {
  readonly id: string;
  readonly depth: number;
}

function logicalRows(): readonly LogicalRow[] {
  return Array.from({ length: 20 }, (_, root) => [
    { id: `root-${root}`, depth: 0 },
    ...Array.from({ length: 5 }, (_, child) => ({ id: `root-${root}-child-${child}`, depth: 1 })),
  ]).flat();
}

function rowHeight(row: LogicalRow | undefined): number {
  if (row === undefined) return 20;
  const numeric = [...row.id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return 18 + (numeric % 3) * 6;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

function key(target: EventTarget, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

function renderEngine() {
  const rows = logicalRows();
  const depthOf = new Map(rows.map((row) => [row.id, row.depth]));
  const frame: ManualFrameLoop = createManualFrameLoop();
  const scroller = document.createElement("div");
  const content = document.createElement("div");
  content.style.position = "relative";
  content.style.width = "300px";
  scroller.append(content);
  document.body.append(scroller);

  const backing = { top: 0 };
  Object.defineProperties(scroller, {
    scrollTop: { configurable: true, get: () => backing.top, set: (value: number) => { backing.top = value; } },
    scrollLeft: { configurable: true, get: () => 0, set: () => undefined },
    clientHeight: { configurable: true, get: () => 100 },
    clientWidth: { configurable: true, get: () => 300 },
    clientLeft: { configurable: true, get: () => 0 },
    scrollHeight: { configurable: true, get: () => virtualizer.get().total },
    scrollWidth: { configurable: true, get: () => 300 },
  });
  scroller.getBoundingClientRect = () => rect(0, 0, 300, 100);
  scroller.scrollTo = ((options: ScrollToOptions = {}) => {
    if (typeof options.top === "number") backing.top = options.top;
    scroller.dispatchEvent(new Event("scroll"));
  }) as typeof scroller.scrollTo;

  const virtualizer: Virtualizer = createVirtualizer({
    scroller,
    count: rows.length,
    key: (index) => rows[index]?.id ?? `missing-${index}`,
    estimate: (index) => rowHeight(rows[index]),
    overscan: 1,
    initialRect: { width: 300, height: 100 },
    frame,
  });
  const drops: DropResult<"move">[] = [];
  let engine: SortableEngine | undefined;

  function render(snapshot = virtualizer.get()): void {
    content.style.height = `${snapshot.total}px`;
    const wanted = new Set(snapshot.items.map((item) => item.key));
    for (const element of [...content.children]) {
      if (element instanceof HTMLElement && !wanted.has(element.dataset["id"] ?? "")) element.remove();
    }
    for (const item of snapshot.items) {
      const row = rows[item.index];
      if (row === undefined) continue;
      let element = content.querySelector<HTMLElement>(`[data-id="${item.key}"]`);
      if (element === null) {
        element = document.createElement("div");
        element.setAttribute("data-id", item.key);
        element.style.position = "absolute";
        element.style.left = "0";
        element.style.width = "300px";
      }
      element.textContent = item.key;
      element.style.height = `${item.size}px`;
      element.style.transform = `translateY(${item.start}px)`;
      element.getBoundingClientRect = () => rect(0, item.start - backing.top, 300, item.size);
      content.append(element);
    }
    engine?.sync();
  }

  const settings = {
    disabled: false,
    handleOnly: false,
    preview: inPlacePreview,
    commitTimeoutMs: 500,
    board: false,
    selected: () => [rows[2]!.id, rows[1]!.id],
    plugins: [treeZones(outline)],
  } as const;
  engine = createSortableEngine({
    root: scroller,
    zones: () => [{
      id: "collection",
      el: scroller,
      items: rows.map((row) => row.id),
      axis: "y",
      source: virtualizer.source,
      tree: {
        indent: 24,
        depthOf: (id) => depthOf.get(id) ?? 0,
        canNest: (parentId) => parentId === null || !parentId.includes("-child"),
      },
    }],
    rows: () => [...content.querySelectorAll<HTMLElement>("[data-id]")],
    settings: () => settings,
    announcer: () => undefined,
    change: () => undefined,
    drop: (result) => drops.push(result),
  });
  virtualizer.subscribe(() => render());
  render();
  frame.advance(16);

  return {
    rows,
    drops,
    frame,
    engine,
    mountedIds(): string[] {
      return [...content.querySelectorAll<HTMLElement>("[data-id]")].map((row) => row.dataset["id"] ?? "");
    },
    row(id: string): HTMLElement {
      const element = content.querySelector<HTMLElement>(`[data-id="${id}"]`);
      if (element === null) throw new Error(`row ${id} is outside the rendered window`);
      return element;
    },
    advance(ms = 16): void {
      frame.advance(ms);
    },
    dispose(): void {
      engine?.dispose();
      virtualizer.dispose();
      scroller.remove();
    },
  };
}

const engines: ReturnType<typeof renderEngine>[] = [];

function engineView(): ReturnType<typeof renderEngine> {
  const view = renderEngine();
  engines.push(view);
  return view;
}

afterEach(() => {
  for (const view of engines.splice(0)) view.dispose();
  document.body.replaceChildren();
});

describe("sortable engine tree and virtual composition", () => {
  it("carries selection through a virtual tree and drops with tree identity", () => {
    const view = engineView();
    const first = view.rows[1]!;
    const second = view.rows[2]!;
    const row = view.row(first.id);
    key(row, " ");

    const dragging = view.engine.dnd.state.get();
    expect(dragging.phase).toBe("dragging");
    if (dragging.phase === "dragging") expect(dragging.source.carried).toEqual([first.id, second.id]);

    for (let index = 0; index < 18; index += 1) key(row, "ArrowDown");
    view.advance(32);
    expect(view.mountedIds()).toContain(first.id);
    expect(view.mountedIds()).toContain(second.id);

    key(row, " ");
    expect(view.drops).toHaveLength(1);
    expect(view.drops[0]?.ids).toEqual([first.id, second.id]);
    expect(view.drops[0]?.to).toEqual({ parentId: "root-3", before: "root-3-child-2" });
    expect(view.drops[0]?.depth).toBe(1);
    expect(view.mountedIds().length).toBeLessThan(20);
  });
});
