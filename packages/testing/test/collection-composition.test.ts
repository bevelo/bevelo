// Collection architecture pilot: tree expansion/focus, logical selection,
// key-based virtualization, and tree dnd composed as independent behaviors.
// The host owns data, rendering and commit; no component owns the whole collection.

import { bindSelection, bindTree, moveTreeNode, treeCollection } from "@bevelo/core";
import type { Selection, TreeCollectionRow } from "@bevelo/core";
import { createDnd, outline, selection as carrySelection, treeZones, virtualZones } from "@bevelo/dnd";
import type { DropResult } from "@bevelo/dnd";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { createVirtualizer } from "@bevelo/virtual";
import type { VirtualItem, Virtualizer } from "@bevelo/virtual";
import { afterEach, describe, expect, it } from "vite-plus/test";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventShim extends MouseEvent {
    constructor(type: string, init: MouseEventInit = {}) {
      super(type, init);
    }
  }
  (globalThis as Record<string, unknown>).PointerEvent = PointerEventShim;
}

interface PilotNode {
  readonly id: string;
  readonly label: string;
  readonly children?: readonly PilotNode[];
}

function makeTree(): readonly PilotNode[] {
  return Array.from({ length: 20 }, (_, root) => ({
    id: `root-${root}`,
    label: `Root ${root}`,
    children: Array.from({ length: 5 }, (_, child) => ({
      id: `root-${root}-child-${child}`,
      label: `Root ${root} child ${child}`,
    })),
  }));
}

function cloneNodes(items: readonly PilotNode[]): readonly PilotNode[] {
  return items.map((node) => ({
    ...node,
    ...(node.children === undefined ? {} : { children: cloneNodes(node.children) }),
  }));
}

function rowHeight(row: TreeCollectionRow<PilotNode> | undefined): number {
  if (row === undefined) return 20;
  const numeric = [...row.id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return 18 + (numeric % 3) * 6;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

function key(target: EventTarget, name: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
}

function click(target: Element, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
}

interface RenderedRow {
  readonly element: HTMLElement;
  unregisterItem: (() => void) | undefined;
  item: VirtualItem | undefined;
}

function renderPilot() {
  let nodes = cloneNodes(makeTree());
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

  let logicalRows: readonly TreeCollectionRow<PilotNode>[] = [];
  const rowElements = new Map<string, RenderedRow>();
  const drops: DropResult<"move">[] = [];

  const tree = bindTree<PilotNode>(scroller, {
    items: () => nodes,
    defaultExpanded: Array.from({ length: 20 }, (_, index) => `root-${index}`),
    label: "Pilot collection",
  });

  const selection = bindSelection(scroller, {
    itemSelector: '[role="treeitem"]',
    order: () => logicalRows.map((row) => row.id),
  });

  const virtualizer: Virtualizer = createVirtualizer({
    scroller,
    count: 0,
    key: (index) => logicalRows[index]?.id ?? `missing-${index}`,
    estimate: (index) => rowHeight(logicalRows[index]),
    overscan: 1,
    initialRect: { width: 300, height: 100 },
    frame,
  });

  const plugins = [treeZones(outline), virtualZones(), carrySelection(() => selection.selection().ids)] as const;
  const dnd = createDnd({
    plugins,
    frame,
    messages: false,
    onDrop(result) {
      drops.push(result);
      const primary = result.ids[0];
      if (primary !== undefined && result.ids.length === 1) {
        if (result.to.before !== null) {
          nodes = moveTreeNode(nodes, { id: primary, targetId: result.to.before, position: "before" });
        } else if (result.to.parentId !== null) {
          nodes = moveTreeNode(nodes, { id: primary, targetId: result.to.parentId, position: "inside" });
        }
      }
      renderNow();
    },
  });

  const zoneSpec = () => {
    const structure = treeCollection(nodes);
    return {
      id: "collection",
      axis: "y" as const,
      source: virtualizer.source,
      tree: {
        indent: 24,
        depthOf: (id: string) => (structure.depthOf.get(id) ?? 1) - 1,
        canNest: (parentId: string | null) => parentId === null || structure.expandableOf.get(parentId) === true,
      },
    };
  };
  const zone = dnd.zone(zoneSpec());
  const detachZone = zone.attach(scroller);

  function virtualOptions() {
    return {
      scroller,
      count: logicalRows.length,
      key: (index: number) => logicalRows[index]?.id ?? `missing-${index}`,
      estimate: (index: number) => rowHeight(logicalRows[index]),
      overscan: 1,
      initialRect: { width: 300, height: 100 },
      frame,
    };
  }

  function syncVirtualizer(): void {
    logicalRows = tree.rows();
    virtualizer.update(virtualOptions());
  }

  function render(snapshot = virtualizer.get()): void {
    content.style.height = `${snapshot.total}px`;

    const wanted = new Set(snapshot.items.map((item) => item.key));
    for (const [id, rendered] of rowElements) {
      if (wanted.has(id)) continue;
      rendered.unregisterItem?.();
      rendered.element.remove();
      rowElements.delete(id);
    }

    for (const item of snapshot.items) {
      const row = logicalRows[item.index];
      if (row === undefined) continue;
      let rendered = rowElements.get(item.key);
      if (rendered === undefined) {
        const element = document.createElement("div");
        element.setAttribute("role", "treeitem");
        element.setAttribute("data-id", item.key);
        element.setAttribute("data-value", item.key);
        element.style.position = "absolute";
        element.style.left = "0";
        element.style.width = "300px";
        rendered = { element, unregisterItem: undefined, item: undefined };
        rowElements.set(item.key, rendered);
      }
      const { element } = rendered;
      element.textContent = row.node.label;
      element.style.height = `${item.size}px`;
      element.style.transform = `translateY(${item.start}px)`;
      element.getBoundingClientRect = () => rect(0, item.start - backing.top, 300, item.size);
      content.append(element);
      if (rendered.unregisterItem === undefined) {
        rendered.unregisterItem = dnd.item(item.key, element);
      }
      rendered.item = item;
    }

    tree.refresh();
    selection.sync();
    zone.update(zoneSpec());
  }

  function renderNow(): void {
    syncVirtualizer();
    render(virtualizer.get());
  }

  scroller.addEventListener("keydown", (event) => {
    if (!event.defaultPrevented) return;
    const focused = tree.focusedId();
    const index = logicalRows.findIndex((row) => row.id === focused);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: "auto", behavior: "instant" });
  });

  virtualizer.subscribe(() => render(virtualizer.get()));
  renderNow();
  frame.advance(16);

  return {
    scroller,
    tree,
    selection,
    virtualizer,
    dnd,
    drops,
    frame,
    nodes: () => nodes,
    logicalRows: () => logicalRows,
    renderNow,
    advance(ms = 16): void {
      frame.advance(ms);
    },
    mountedIds(): string[] {
      return [...content.querySelectorAll<HTMLElement>('[role="treeitem"]')].map((row) => row.dataset["id"] ?? "");
    },
    row(id: string): HTMLElement {
      const element = content.querySelector<HTMLElement>(`[data-id="${id}"]`);
      if (element === null) throw new Error(`row ${id} is outside the rendered window`);
      return element;
    },
    select(ids: readonly string[]): void {
      selection.set({ ids: [...ids], anchor: ids[0] ?? null });
    },
    selectionValue(): Selection {
      return selection.selection();
    },
    scrollTo(index: number): void {
      virtualizer.scrollToIndex(index, { align: "start", behavior: "instant" });
      frame.advance(16);
    },
    dispose(): void {
      detachZone();
      dnd.dispose();
      virtualizer.dispose();
      selection.release();
      tree.dispose();
      scroller.remove();
    },
  };
}

const pilots: ReturnType<typeof renderPilot>[] = [];

function pilot(): ReturnType<typeof renderPilot> {
  const view = renderPilot();
  pilots.push(view);
  return view;
}

afterEach(() => {
  for (const view of pilots.splice(0)) view.dispose();
  document.body.replaceChildren();
});

describe("collection composition pilot", () => {
  it("windows a large expanded tree without mounting every logical row", () => {
    const view = pilot();

    expect(view.logicalRows().length).toBeGreaterThan(100);
    expect(view.mountedIds().length).toBeLessThan(12);
    expect(view.mountedIds()[0]).toBe("root-0");
    expect(new Set(view.mountedIds()).size).toBe(view.mountedIds().length);
  });

  it("range selection uses logical tree order across unmounted rows", () => {
    const view = pilot();
    click(view.row("root-0"));
    view.scrollTo(40);
    click(view.row(view.logicalRows()[40]!.id), { shiftKey: true });

    const selected = view.selectionValue().ids;
    expect(selected.length).toBe(41);
    expect(selected[0]).toBe("root-0");
    expect(selected.at(-1)).toBe(view.logicalRows()[40]!.id);
    expect(view.logicalRows().slice(0, 41).every((row) => selected.includes(row.id))).toBe(true);
  });

  it("tree refresh does not overwrite externally owned selection attributes", () => {
    const view = pilot();
    view.select(["root-0", "root-0-child-0"]);

    expect(view.row("root-0").getAttribute("aria-selected")).toBe("true");
    expect(view.row("root-0-child-0").getAttribute("aria-selected")).toBe("true");
    view.tree.refresh();
    expect(view.row("root-0").getAttribute("aria-selected")).toBe("true");
    expect(view.row("root-0-child-0").getAttribute("aria-selected")).toBe("true");
    expect(view.row("root-0-child-0").hasAttribute("data-selected")).toBe(true);
  });

  it("keyboard focus movement reveals an unmounted row before real DOM focus lands", () => {
    const view = pilot();
    const first = view.row("root-0");
    first.focus();
    key(first, "End");
    view.advance(32);

    const focused = view.tree.focusedId();
    expect(focused).toBe(view.logicalRows().at(-1)?.id);
    expect(view.mountedIds()).toContain(focused);
    expect(document.activeElement).toBe(view.row(focused ?? ""));
  });

  it("keyboard dnd carries logical multi-selection and retains dragged rows outside the window", () => {
    const view = pilot();
    const first = view.logicalRows()[1]!;
    const second = view.logicalRows()[2]!;
    view.select([second.id, first.id]);
    const row = view.row(first.id);
    row.focus();
    key(row, " ");
    const dragging = view.dnd.state.get();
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

  it("a committed single-row move uses node keys and tree parent identity", () => {
    const view = pilot();
    const moving = "root-0-child-0";
    const row = view.row(moving);
    row.focus();
    key(row, " ");
    key(row, "ArrowDown");
    view.advance(16);
    key(row, " ");
    view.advance(32);

    expect(view.drops).toHaveLength(1);
    expect(view.drops[0]?.ids[0]).toBe(moving);
    expect(view.drops[0]?.to).toEqual({ parentId: "root-0", before: "root-0-child-2" });
    const children = view.nodes()[0]?.children?.map((node) => node.id);
    expect(children?.slice(0, 3)).toEqual(["root-0-child-1", moving, "root-0-child-2"]);
    expect(view.logicalRows().some((row) => row.id === moving)).toBe(true);
  });
});
