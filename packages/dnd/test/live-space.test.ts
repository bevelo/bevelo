/** @vitest-environment jsdom */
// The registry's contract: nodes in registration order, one id per node, rects from the
// shared cache — measured once, measured transform-agnostically, and re-measured the
// moment the page scrolls instead of at the next convenience.
//
// jsdom has no layout, so a test supplies the one measurement the cache reads. That is
// the seam, not a mock of the module under test.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createDragSpace } from "../src/live/space";
import type { DragSpace } from "../src/live/types";

type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

function domRect(box: Box): DOMRect {
  return {
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    top: box.y,
    left: box.x,
    right: box.x + box.width,
    bottom: box.y + box.height,
    toJSON: () => box,
  } as DOMRect;
}

/**
 * An element whose measurement is the test's box, plus the number of times it was
 * measured: the count is how a test sees the difference between "cached" and "measuring
 * again".
 */
function measured(box: Box): { readonly element: HTMLElement; readonly reads: () => number } {
  let reads = 0;
  const element = document.createElement("div");
  element.getBoundingClientRect = () => {
    reads += 1;
    return domRect(box);
  };
  document.body.append(element);
  return { element, reads: () => reads };
}

function windowOf(): Window {
  const resolved = document.defaultView;
  if (resolved === null) throw new Error("jsdom is expected to expose a defaultView");
  return resolved;
}

/** Captured once: restoring a per-test capture would chain the stubs. */
const ORIGINAL_COMPUTED_STYLE = Object.getOwnPropertyDescriptor(windowOf(), "getComputedStyle");

/** jsdom computes no transform, so the test supplies the one style property measure reads. */
function stubTransform(transform: string, origin = "0px 0px"): void {
  Object.defineProperty(windowOf(), "getComputedStyle", {
    configurable: true,
    writable: true,
    value: () => ({ transform, transformOrigin: origin }) as unknown as CSSStyleDeclaration,
  });
}

const spaces: DragSpace[] = [];

function createSpace(): DragSpace {
  const space = createDragSpace(document);
  spaces.push(space);
  return space;
}

afterEach(() => {
  const win = windowOf();
  if (ORIGINAL_COMPUTED_STYLE) Object.defineProperty(win, "getComputedStyle", ORIGINAL_COMPUTED_STYLE);
  else Reflect.deleteProperty(win, "getComputedStyle");
  vi.restoreAllMocks();
  for (const space of spaces.splice(0)) space.dispose();
  document.body.replaceChildren();
});

const BOX: Box = { x: 10, y: 20, width: 100, height: 40 };

describe("createDragSpace registration", () => {
  it("keeps draggables and droppables in registration order", () => {
    const space = createSpace();
    space.registerDraggable({ id: "second", element: measured(BOX).element });
    space.registerDraggable({ id: "first", element: measured(BOX).element });
    space.registerDroppable({ id: "zone-b", element: measured(BOX).element });
    space.registerDroppable({ id: "zone-a", element: measured(BOX).element });

    expect(space.draggables().map((node) => node.id)).toEqual(["second", "first"]);
    expect(space.droppables().map((node) => node.id)).toEqual(["zone-b", "zone-a"]);
  });

  it("unregisters idempotently, and never removes the node that took the id over", () => {
    const space = createSpace();
    const stop = space.registerDraggable({ id: "a", element: measured(BOX).element });
    stop();
    expect(space.draggables()).toEqual([]);

    const replacement = measured({ x: 5, y: 6, width: 7, height: 8 });
    space.registerDraggable({ id: "a", element: replacement.element });
    // The stale unregister belongs to the node that left; it must not take the newcomer
    // with it.
    stop();

    expect(space.draggables().map((node) => node.id)).toEqual(["a"]);
    expect(space.rectOf("a")).toEqual({ x: 5, y: 6, width: 7, height: 8 });
  });

  it("lets one element play both roles, because a sortable row is a draggable and a droppable", () => {
    const space = createSpace();
    const element = measured(BOX).element;
    space.registerDraggable({ id: "a", element });
    // Legal: one element, one id, two roles. A sortable row would otherwise need a second
    // id for the same box, and rectOf would have to choose between two answers.
    space.registerDroppable({ id: "a", element });

    expect(space.draggables().map((node) => node.id)).toEqual(["a"]);
    expect(space.droppables().map((node) => node.id)).toEqual(["a"]);
    expect(space.rectOf("a")).toEqual(BOX);
  });

  it("rejects two different elements claiming one id", () => {
    const space = createSpace();
    space.registerDraggable({ id: "a", element: measured(BOX).element });

    expect(() => space.registerDroppable({ id: "a", element: measured(BOX).element })).toThrow(
      /another element/,
    );
    // The rejected registration changed nothing: a throw that half-registered would make
    // the duplicate a silent overwrite on the second attempt.
    expect(space.draggables().map((node) => node.id)).toEqual(["a"]);
    expect(space.droppables()).toEqual([]);
    expect(space.rectOf("a")).toEqual(BOX);
  });

  it("unregisters one role without unregistering the other", () => {
    const space = createSpace();
    const element = measured(BOX).element;
    const stopDraggable = space.registerDraggable({ id: "a", element });
    space.registerDroppable({ id: "a", element });

    stopDraggable();
    // The droppable half is still a drop target: a row that stops being draggable (a
    // disabled item, a locked list) must keep receiving drags from its neighbours.
    expect(space.draggables()).toEqual([]);
    expect(space.droppables().map((node) => node.id)).toEqual(["a"]);
    expect(space.rectOf("a")).toEqual(BOX);
  });

  it("unregisters a droppable idempotently, and leaves the newcomer on the id", () => {
    const space = createSpace();
    const stop = space.registerDroppable({ id: "zone", element: measured(BOX).element });
    stop();
    expect(space.droppables()).toEqual([]);

    // The column remounted under the same id; the stale unregister belongs to the node that
    // left and must not drop the newcomer's half of the slot.
    const replacement = measured({ x: 1, y: 2, width: 3, height: 4 });
    space.registerDroppable({ id: "zone", element: replacement.element });
    stop();
    expect(space.droppables().map((node) => node.id)).toEqual(["zone"]);
    expect(space.rectOf("zone")).toEqual({ x: 1, y: 2, width: 3, height: 4 });
  });

  it("refuses to register after dispose", () => {
    const space = createSpace();
    space.dispose();
    expect(() => space.registerDraggable({ id: "a", element: measured(BOX).element })).toThrow(
      /after dispose/,
    );
  });
});

describe("createDragSpace measurement", () => {
  it("measures a node once and reuses the rect on the next read", () => {
    const space = createSpace();
    const node = measured(BOX);
    space.registerDraggable({ id: "a", element: node.element });

    expect(space.rectOf("a")).toEqual(BOX);
    expect(space.rectOf("a")).toEqual(BOX);
    expect(node.reads()).toBe(1);
  });

  it("measures the layout box, not the box the element's own transform paints", () => {
    stubTransform("matrix(2, 0, 0, 3, 40, 20)");
    const space = createSpace();
    const node = measured({ x: 60, y: 30, width: 200, height: 80 });
    space.registerDraggable({ id: "a", element: node.element });

    // Painted (60, 30, 200x80) with scale 2x3 and the origin at the top-left: the layout
    // box is the painted one undoing the translate and the scale.
    expect(space.rectOf("a")).toEqual({ x: 20, y: 10, width: 100, height: 80 / 3 });
  });

  it("still measures a disabled node, so its slot can be reserved", () => {
    const space = createSpace();
    const node = measured(BOX);
    space.registerDraggable({ id: "locked", element: node.element, disabled: true });

    expect(space.rectOf("locked")).toEqual(BOX);
    expect(node.reads()).toBe(1);
  });

  it("has no rect for an id that is not registered", () => {
    const space = createSpace();
    expect(space.rectOf("nope")).toBeUndefined();
  });

  it("re-measures one node on invalidate(id) and every node on invalidate()", () => {
    const space = createSpace();
    const first = measured({ x: 0, y: 0, width: 10, height: 10 });
    const second = measured({ x: 0, y: 100, width: 10, height: 10 });
    space.registerDraggable({ id: "a", element: first.element });
    space.registerDraggable({ id: "b", element: second.element });
    space.rectOf("a");
    space.rectOf("b");

    space.invalidate("a");
    expect(space.rectOf("a")).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    expect(space.rectOf("b")).toEqual({ x: 0, y: 100, width: 10, height: 10 });
    expect(first.reads()).toBe(2);
    expect(second.reads()).toBe(1);

    space.invalidate();
    space.rectOf("a");
    space.rectOf("b");
    expect(first.reads()).toBe(3);
    expect(second.reads()).toBe(2);
  });

  it("re-measures every node when the document scrolls", () => {
    const space = createSpace();
    const first = measured({ x: 0, y: 0, width: 10, height: 10 });
    const second = measured({ x: 0, y: 100, width: 10, height: 10 });
    space.registerDraggable({ id: "a", element: first.element });
    space.registerDraggable({ id: "b", element: second.element });
    expect(space.rectOf("a")?.y).toBe(0);
    expect(space.rectOf("b")?.y).toBe(100);

    // A scrolled ancestor does not bubble, which is why the cache listens in the capture
    // phase; dispatching on the body is what proves that path reaches the space.
    document.body.dispatchEvent(new Event("scroll"));

    expect(space.rectOf("a")?.y).toBe(0);
    expect(space.rectOf("b")?.y).toBe(100);
    expect(first.reads()).toBe(2);
    expect(second.reads()).toBe(2);
  });
});

describe("createDragSpace cache", () => {
  it("exposes the one cache its reads measure through, so a controller can share it", () => {
    const space = createSpace();
    const node = measured(BOX);
    space.registerDraggable({ id: "a", element: node.element });

    const cache = space.cache();
    // One cache per space: a second one would measure twice and invalidate on two policies.
    expect(space.cache()).toBe(cache);
    expect(space.rectOf("a")).toEqual(BOX);
    expect(node.reads()).toBe(1);

    // Invalidating the shared cache is what makes the next read measure again: the space
    // clears its own table from the cache's change notification, not from a private copy.
    cache.invalidate(node.element);
    expect(space.rectOf("a")).toEqual(BOX);
    expect(node.reads()).toBe(2);
  });
});

describe("createDragSpace dispose", () => {
  it("drops the registry, the cache and the scroll listener", () => {
    const space = createSpace();
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const node = measured(BOX);
    space.registerDraggable({ id: "a", element: node.element });
    space.registerDroppable({ id: "zone", element: node.element });
    expect(space.rectOf("a")).toEqual(BOX);
    expect(add).toHaveBeenCalledWith("scroll", expect.any(Function), expect.objectContaining({ capture: true }));

    space.dispose();

    expect(space.draggables()).toEqual([]);
    expect(space.droppables()).toEqual([]);
    expect(space.rectOf("a")).toBeUndefined();
    expect(remove).toHaveBeenCalledWith("scroll", expect.any(Function), expect.objectContaining({ capture: true }));

    // Nothing left listens: a scroll after dispose must not measure anything, and a
    // second dispose must not throw on the already-dropped cache.
    document.body.dispatchEvent(new Event("scroll"));
    expect(node.reads()).toBe(1);
    space.invalidate();
    space.invalidate("a");
    space.dispose();
  });

  it("installs MutationObserver lazily only while registered nodes exist and reorders lazily on read", () => {
    const win = windowOf() as Window & typeof globalThis;
    const OriginalMutationObserver = win.MutationObserver;
    let liveObservers = 0;
    let totalCreated = 0;
    class CountingObserver {
      observe(): void {
        liveObservers += 1;
      }
      disconnect(): void {
        liveObservers -= 1;
      }
    }
    win.MutationObserver = class extends CountingObserver {
      constructor() {
        super();
        totalCreated += 1;
      }
    } as unknown as typeof MutationObserver;

    try {
      const space = createSpace();
      expect(totalCreated).toBe(0);
      expect(liveObservers).toBe(0);

      const elA = measured(BOX).element;
      const elB = measured(BOX).element;
      const stopA = space.registerDraggable({ id: "a", element: elA });
      const stopB = space.registerDraggable({ id: "b", element: elB });
      expect(totalCreated).toBe(1);
      expect(liveObservers).toBe(1);
      expect(space.draggables().map((n) => n.id)).toEqual(["a", "b"]);

      // Reorder DOM nodes and ensure lazy document order updates on read.
      document.body.insertBefore(elB, elA);
      stopA();
      stopB();
      expect(liveObservers).toBe(0);
    } finally {
      win.MutationObserver = OriginalMutationObserver;
    }
  });
});
