// Composition proof: a host-rendered file tree with no primitive. bindTree owns
// projection/focus/expansion; bindTreeReorder owns pointer drag and structural
// drop intent; moveTreeNode is the pure write the host chooses to accept.
//
// Rows are 20px tall and the default indent is 24px: the row under the pointer
// picks the gap (its midpoint splits before from after), and every 24px of
// horizontal travel from the press asks for one level deeper.

import { bindTree, bindTreeReorder, moveTreeNode, validateTreeMove, treeCollection } from "@bevelo/core";
import type { TreeMoveRequest } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventShim extends MouseEvent {
    constructor(type: string, init: MouseEventInit = {}) {
      super(type, init);
    }
  }
  (globalThis as Record<string, unknown>).PointerEvent = PointerEventShim;
}

interface Node {
  readonly id: string;
  readonly label?: string;
  readonly children?: readonly Node[];
  readonly disabled?: boolean;
}

function pointer(type: string, x: number, y: number, init: MouseEventInit = {}): PointerEvent {
  const event = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  return event;
}

const initialItems: readonly Node[] = [
  {
    id: "alpha",
    label: "Alpha",
    children: [{ id: "alpha-child", label: "Alpha child" }],
  },
  { id: "beta", label: "Beta" },
  { id: "gamma", label: "Gamma" },
];

function clone(items: readonly Node[] = initialItems): readonly Node[] {
  return items.map((node) => ({
    ...node,
    ...(node.children === undefined ? {} : { children: clone(node.children) }),
  }));
}

function renderReorderable(options: {
  readonly expanded?: readonly string[];
  readonly onMove?: (request: TreeMoveRequest) => void;
  readonly apply?: boolean;
  readonly maxDepth?: number;
  readonly expandOnHover?: number | false;
} = {}) {
  let items = clone();
  const container = document.createElement("div");
  document.body.append(container);
  const tree = bindTree(container, {
    items: () => items,
    defaultExpanded: options.expanded ?? ["alpha"],
  });
  const rows = new Map<string, HTMLElement>();
  const render = (): void => {
    rows.clear();
    container.innerHTML = "";
    tree.rows().forEach((row, index) => {
      const element = document.createElement("div");
      element.setAttribute("role", "treeitem");
      element.setAttribute("data-id", row.id);
      element.textContent = row.node.label ?? row.id;
      element.getBoundingClientRect = () => ({
        x: 0,
        y: index * 20,
        left: 0,
        top: index * 20,
        width: 200,
        height: 20,
        right: 200,
        bottom: index * 20 + 20,
        toJSON: () => ({}),
      }) as DOMRect;
      container.append(element);
      rows.set(row.id, element);
    });
    tree.refresh();
    reorder.refresh();
  };
  const moves: TreeMoveRequest[] = [];
  const expansions: string[] = [];
  const reorder = bindTreeReorder(container, {
    items: () => items,
    autoScroll: false,
    ...(options.maxDepth === undefined ? {} : { maxDepth: options.maxDepth }),
    ...(options.expandOnHover === undefined ? {} : { expandOnHover: options.expandOnHover }),
    onMove: (request) => {
      moves.push(request);
      options.onMove?.(request);
      if (options.apply !== false) {
        items = moveTreeNode(items, request, options.maxDepth === undefined ? {} : { maxDepth: options.maxDepth });
        render();
      }
    },
    onExpandRequest: (id) => {
      expansions.push(id);
      tree.expand(id);
      render();
    },
  });
  render();
  return {
    container,
    rows,
    tree,
    reorder,
    moves,
    expansions,
    items: () => items,
    render,
  };
}

function drag(view: ReturnType<typeof renderReorderable>, id: string, x: number, y: number): void {
  const row = view.rows.get(id);
  expect(row).toBeDefined();
  row?.dispatchEvent(pointer("pointerdown", 10, 0));
  document.dispatchEvent(pointer("pointermove", x, y));
  document.dispatchEvent(pointer("pointerup", x, y));
}

function ids(items: readonly Node[]): string[] {
  return items.map((node) => node.id);
}

function childIds(items: readonly Node[], id: string): readonly string[] | undefined {
  for (const node of items) {
    if (node.id === id) return node.children?.map((child) => child.id);
    const nested = node.children === undefined ? undefined : childIds(node.children, id);
    if (nested !== undefined) return nested;
  }
  return undefined;
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("tree reorder foundation", () => {
  it("moves before, after and inside while preserving uninvolved object identity", () => {
    const items = clone();
    const alpha = items[0];
    const gamma = items[2];

    const before = moveTreeNode(items, { id: "gamma", targetId: "beta", position: "before" });
    expect(ids(before)).toEqual(["alpha", "gamma", "beta"]);
    expect(before[0]).toBe(alpha);
    expect(before[2]).toBe(items[1]);

    const inside = moveTreeNode(items, { id: "gamma", targetId: "alpha", position: "inside" });
    expect(childIds(inside, "alpha")).toEqual(["alpha-child", "gamma"]);
    expect(inside[0]).not.toBe(alpha);
    expect((inside[0]?.children ?? [])[1]).toBe(gamma);
  });

  it("rejects same-node, descendant, leaf and max-depth moves without copying data", () => {
    const items = clone();
    const structure = treeCollection(items);

    expect(validateTreeMove(structure, { id: "alpha", targetId: "alpha", position: "inside" })).toEqual({ ok: false, reason: "same-node" });
    expect(validateTreeMove(structure, { id: "alpha", targetId: "alpha-child", position: "inside" })).toEqual({ ok: false, reason: "descendant-target" });
    expect(validateTreeMove(structure, { id: "gamma", targetId: "beta", position: "inside" })).toEqual({ ok: false, reason: "leaf-target" });
    expect(validateTreeMove(structure, { id: "beta", targetId: "alpha", position: "inside" }, { maxDepth: 2 })).toEqual({ ok: true });
    expect(validateTreeMove(structure, { id: "alpha", targetId: "beta", position: "after" }, { maxDepth: 1 })).toEqual({ ok: false, reason: "max-depth" });
    expect(moveTreeNode(items, { id: "alpha", targetId: "alpha-child", position: "inside" })).toBe(items);
  });
});

describe("tree reorder composition", () => {
  it("drops before a row and the host applies the structural write", () => {
    const view = renderReorderable();

    drag(view, "gamma", 20, 42);
    expect(view.moves).toEqual([{ id: "gamma", targetId: "beta", position: "before" }]);
    expect(ids(view.items())).toEqual(["alpha", "gamma", "beta"]);
    expect(view.rows.get("gamma")?.isConnected).toBe(true);
  });

  it("drops after the last row from its bottom half", () => {
    const view = renderReorderable();

    drag(view, "beta", 20, 79);
    expect(view.moves).toEqual([{ id: "beta", targetId: "gamma", position: "after" }]);
    expect(ids(view.items())).toEqual(["alpha", "gamma", "beta"]);
  });

  it("nests inside an expandable row by travelling one indent right", () => {
    const view = renderReorderable();

    // Below alpha-child, one level deep: the last child of alpha.
    drag(view, "gamma", 34, 36);
    expect(view.moves).toEqual([{ id: "gamma", targetId: "alpha", position: "inside" }]);
    expect(childIds(view.items(), "alpha")).toEqual(["alpha-child", "gamma"]);
  });

  it("the row below the gap sets the shallowest depth", () => {
    const view = renderReorderable();

    // Between alpha and alpha-child the gap can only be alpha's first child.
    drag(view, "gamma", 20, 24);
    expect(view.moves).toEqual([{ id: "gamma", targetId: "alpha-child", position: "before" }]);
    expect(childIds(view.items(), "alpha")).toEqual(["gamma", "alpha-child"]);
  });

  it("a leaf cannot take children, so travelling right over it keeps a sibling", () => {
    const view = renderReorderable();
    const beta = view.rows.get("beta");
    beta?.dispatchEvent(pointer("pointerdown", 10, 0));
    document.dispatchEvent(pointer("pointermove", 34, 79));

    expect(view.reorder.drop()).toEqual({ id: "beta", targetId: "gamma", position: "after" });
    expect(view.rows.get("gamma")?.getAttribute("data-drop-position")).toBe("after");
    document.dispatchEvent(pointer("pointerup", 34, 79));
  });

  it("a drop at the row's own place reports nothing", () => {
    const view = renderReorderable();

    drag(view, "gamma", 20, 70);
    expect(view.moves).toEqual([]);
  });

  it("a branch over its own subtree stays where it is and reports nothing", () => {
    const view = renderReorderable();

    drag(view, "alpha", 20, 30);
    expect(view.moves).toEqual([]);
    expect(ids(view.items())).toEqual(["alpha", "beta", "gamma"]);
    expect(view.rows.get("alpha-child")?.hasAttribute("data-drop-position")).toBe(false);
  });

  it("maxDepth is enforced against the whole moved subtree", () => {
    const view = renderReorderable({ maxDepth: 1 });

    drag(view, "alpha", 20, 58);
    expect(view.moves).toEqual([]);
    expect(ids(view.items())).toEqual(["alpha", "beta", "gamma"]);
  });

  it("the host can reject a valid drop by not applying it", () => {
    const onMove = vi.fn();
    const view = renderReorderable({ apply: false, onMove });

    drag(view, "gamma", 20, 42);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(ids(view.items())).toEqual(["alpha", "beta", "gamma"]);
  });

  it("resting on the middle of a collapsed row requests expansion and the drag survives re-render", () => {
    vi.useFakeTimers();
    const view = renderReorderable({ expanded: [], expandOnHover: 100 });
    const gamma = view.rows.get("gamma");
    gamma?.dispatchEvent(pointer("pointerdown", 10, 0));
    document.dispatchEvent(pointer("pointermove", 20, 10));

    expect(view.rows.get("alpha")?.getAttribute("data-drop-position")).toBe("before");
    vi.advanceTimersByTime(99);
    expect(view.expansions).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(view.expansions).toEqual(["alpha"]);
    expect(view.reorder.activeId()).toBe("gamma");

    document.dispatchEvent(pointer("pointermove", 34, 39));
    document.dispatchEvent(pointer("pointerup", 34, 39));
    expect(view.moves.at(-1)).toEqual({ id: "gamma", targetId: "alpha", position: "inside" });
    expect(childIds(view.items(), "alpha")).toEqual(["alpha-child", "gamma"]);
  });

  it("pointer cancellation and imperative cancel report no move", () => {
    const view = renderReorderable();
    const gamma = view.rows.get("gamma");
    gamma?.dispatchEvent(pointer("pointerdown", 10, 0));
    document.dispatchEvent(pointer("pointermove", 20, 42));
    document.dispatchEvent(pointer("pointercancel", 20, 42));
    expect(view.moves).toEqual([]);
    expect(view.reorder.activeId()).toBeUndefined();

    gamma?.dispatchEvent(pointer("pointerdown", 10, 0));
    document.dispatchEvent(pointer("pointermove", 20, 42));
    view.reorder.cancel();
    document.dispatchEvent(pointer("pointerup", 20, 42));
    expect(view.moves).toEqual([]);
  });

  it("a drag suppresses the activation click that follows pointerup", () => {
    const view = renderReorderable();
    const clicked = vi.fn();
    view.container.addEventListener("click", clicked);

    drag(view, "gamma", 20, 42);
    view.rows.get("gamma")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(clicked).not.toHaveBeenCalled();
  });


  it("a host-rejected nest falls back to the level above", () => {
    const view = renderReorderable({ apply: false });
    const gamma = view.rows.get("gamma");
    view.reorder.dispose();
    const policy = bindTreeReorder(view.container, {
      items: () => view.items(),
      autoScroll: false,
      canDrop: (request) => request.position !== "inside",
      onMove: (request) => view.moves.push(request),
    });

    gamma?.dispatchEvent(pointer("pointerdown", 10, 0));
    // One level deep below alpha-child would be inside alpha, which the policy refuses.
    document.dispatchEvent(pointer("pointermove", 34, 39));
    expect(policy.drop()).toEqual({ id: "gamma", targetId: "beta", position: "before" });
    document.dispatchEvent(pointer("pointerup", 34, 39));
    expect(view.moves).toEqual([{ id: "gamma", targetId: "beta", position: "before" }]);
    policy.dispose();
  });

  it("disabled groups do not start a drag and a later real click is not suppressed", () => {
    vi.useFakeTimers();
    const view = renderReorderable();
    view.reorder.dispose();
    const disabled = bindTreeReorder(view.container, {
      items: () => view.items(),
      autoScroll: false,
      disabled: true,
      onMove: (request) => view.moves.push(request),
    });
    const gamma = view.rows.get("gamma");
    gamma?.dispatchEvent(pointer("pointerdown", 10, 0));
    document.dispatchEvent(pointer("pointermove", 20, 42));
    document.dispatchEvent(pointer("pointerup", 20, 42));
    expect(view.moves).toEqual([]);
    disabled.dispose();

    const enabled = bindTreeReorder(view.container, {
      items: () => view.items(),
      autoScroll: false,
      onMove: (request) => view.moves.push(request),
    });
    gamma?.dispatchEvent(pointer("pointerdown", 10, 0));
    document.dispatchEvent(pointer("pointermove", 20, 42));
    document.dispatchEvent(pointer("pointerup", 20, 42));
    expect(view.moves).toHaveLength(1);
    vi.runAllTimers();
    const clicked = vi.fn();
    view.container.addEventListener("click", clicked);
    view.rows.get("gamma")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(clicked).toHaveBeenCalled();
    enabled.dispose();
  });

  it("dispose removes document gesture ownership", () => {
    const view = renderReorderable();
    view.reorder.dispose();
    const gamma = view.rows.get("gamma");
    gamma?.dispatchEvent(pointer("pointerdown", 10, 0));
    document.dispatchEvent(pointer("pointermove", 20, 42));
    document.dispatchEvent(pointer("pointerup", 20, 42));

    expect(view.reorder.activeId()).toBeUndefined();
    expect(view.moves).toEqual([]);
    view.tree.dispose();
  });
});
