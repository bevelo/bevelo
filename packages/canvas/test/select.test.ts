// The select tool, driven through a session: click, shift-click, drag, cancel, and the marquee.
//
// Two rules are pinned with particular care. A drag writes each selected element's `x` and `y` once,
// on release, and nothing while it moves or when it is cancelled, which a counting spy checks. And a marquee's answer from `list` is filtered
// with `intersectRects`, so an adapter that returns a superset cannot make the tool select an
// element the marquee never touched. The superset case uses a wrapper around the memory adapter.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { memoryDocument } from "../src/memory";
import type { MemoryDocument, MemoryElement } from "../src/memory";
import type { CanvasEditableDocument } from "../src/types";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

/** Two elements, one near the origin and one far from it. */
function twoElements(): MemoryElement[] {
  return [
    { id: "a", order: "a", bounds: box(0, 0, 10, 10) },
    { id: "b", order: "b", bounds: box(50, 50, 10, 10) },
  ];
}

/**
 * A document whose `list` always returns every element: a superset of what any rect intersects.
 *
 * It is the worst legal adapter for the marquee rule. The contract allows it (types.ts), and a
 * tool that trusted `list` would select everything inside a rect that touched nothing.
 */
function supersetOf(inner: MemoryDocument<MemoryElement>): CanvasEditableDocument<MemoryElement> {
  return {
    list: () => inner.list(box(-1e9, -1e9, 2e9, 2e9)),
    get: (id) => inner.get(id),
    has: (id) => inner.has(id),
    set: (id, field, value) => inner.set(id, field, value),
    subscribe: (listener) => inner.subscribe(listener),
    insert: (element) => inner.insert(element),
    delete: (id) => inner.delete(id),
  };
}

describe("canvas: select, click", () => {
  it("a press on an element replaces the selection with it", () => {
    const { session } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.selection.ids()).toEqual(["a"]);
    drag(session, [55, 55], [55, 55]);
    expect(session.selection.ids()).toEqual(["b"]);
  });

  it("shift toggles an element in and out of the selection", () => {
    const { session } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    drag(session, [55, 55], [55, 55], { shiftKey: true });
    expect(session.selection.ids()).toEqual(["a", "b"]);
    drag(session, [5, 5], [5, 5], { shiftKey: true });
    expect(session.selection.ids()).toEqual(["b"]);
  });

  it("a press on empty space clears the selection", () => {
    const { session } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    drag(session, [200, 200], [200, 200]);
    expect(session.selection.ids()).toEqual([]);
  });
});

describe("canvas: select, drag", () => {
  it("moves the selected element by the pointer's world travel", () => {
    const { session, document } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [5, 5], [25, 35]);
    expect(document.get("a")?.bounds).toEqual(box(20, 30, 10, 10));
  });

  it("a press on a member of a marquee-selected group drags the whole group", () => {
    const { session, document } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [-5, -5], [100, 100]);
    expect(session.selection.ids()).toEqual(["a", "b"]);
    drag(session, [5, 5], [25, 5]);
    expect(session.selection.ids()).toEqual(["a", "b"]);
    expect(document.get("a")?.bounds).toEqual(box(20, 0, 10, 10));
    expect(document.get("b")?.bounds).toEqual(box(70, 50, 10, 10));
  });

  it("writes each selected element's x and y once, on release, and nothing while moving", () => {
    const { session, document } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [-5, -5], [100, 100]);
    const set = vi.spyOn(document, "set");
    // Press on "a", a member of the two-element selection, then two moves and a release.
    session.pointer("down", pointer(5, 5), SURFACE);
    session.pointer("move", pointer(15, 15), SURFACE);
    session.pointer("move", pointer(25, 25), SURFACE);
    expect(set).not.toHaveBeenCalled();
    // The session's view already shows the gesture.
    expect(session.document.get("a")?.bounds).toEqual(box(20, 20, 10, 10));
    session.pointer("up", pointer(25, 25), SURFACE);
    // Two selected elements, x and y each: four writes, none of them to width, height or bounds.
    expect(set).toHaveBeenCalledTimes(4);
    expect(set.mock.calls.map((call) => call[1]).sort()).toEqual(["x", "x", "y", "y"]);
    expect(document.get("a")?.bounds).toEqual(box(20, 20, 10, 10));
    expect(document.get("b")?.bounds).toEqual(box(70, 70, 10, 10));
  });

  it("a cancelled drag puts the element back where the press found it and writes nothing", () => {
    const { session, document } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    const set = vi.spyOn(document, "set");
    session.pointer("down", pointer(5, 5), SURFACE);
    session.pointer("move", pointer(40, 40), SURFACE);
    expect(session.document.get("a")?.bounds).toEqual(box(35, 35, 10, 10));
    expect(document.get("a")?.bounds).toEqual(box(0, 0, 10, 10));
    session.pointer("cancel", pointer(40, 40), SURFACE);
    expect(session.document.get("a")?.bounds).toEqual(box(0, 0, 10, 10));
    expect(set).not.toHaveBeenCalled();
  });

  it("a drag that ends where it began writes nothing", () => {
    const { session, document } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    const set = vi.spyOn(document, "set");
    session.pointer("down", pointer(5, 5), SURFACE);
    session.pointer("move", pointer(40, 40), SURFACE);
    session.pointer("move", pointer(5, 5), SURFACE);
    session.pointer("up", pointer(5, 5), SURFACE);
    expect(set).not.toHaveBeenCalled();
  });

  it("keeps a resize another replica made while the drag was in progress", () => {
    const { session, document } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    session.pointer("down", pointer(5, 5), SURFACE);
    // A remote replica resizes "a" mid-drag, writing its own components.
    document.set("a", "width", 40);
    document.set("a", "height", 40);
    session.pointer("move", pointer(25, 5), SURFACE);
    session.pointer("up", pointer(25, 5), SURFACE);
    expect(document.get("a")?.bounds).toEqual(box(20, 0, 40, 40));
  });

  it("a shift-press that deselects an element starts no drag", () => {
    // This case rides on two constants from the resize contract: the press lands at (5,5), which
    // is √50 ≈ 7.07 world units from element a's corners, and the handle hit radius is
    // HANDLE_HIT_PX / camera.scale = 6 at the harness's scale 1 — so the press misses the
    // handle and falls through to the element path. HANDLE_HIT_PX ≥ 8, or a harness camera
    // scale ≤ 0.84 (6/7.07), would flip this press into a resize. The explicit contract — a
    // press inside the radius resizes, a press outside it takes the element path — is pinned in
    // resize.test.ts.
    const { session, document } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    const set = vi.spyOn(document, "set");
    drag(session, [5, 5], [40, 40], { shiftKey: true });
    expect(set).not.toHaveBeenCalled();
    expect(session.selection.ids()).toEqual([]);
  });
});

describe("canvas: select, marquee", () => {
  it("selects the elements the marquee touches, in order, and leaves out the rest", () => {
    const { session } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    drag(session, [-5, -5], [20, 20]);
    expect(session.selection.ids()).toEqual(["a"]);
  });

  it("a marquee that only touches an element's edge does not select it", () => {
    const { session } = sessionHarness({ elements: twoElements() });
    session.tools.use("select");
    // The marquee ends exactly at a's left edge: half-open, so it touches but does not intersect.
    drag(session, [-20, -20], [0, 20]);
    expect(session.selection.ids()).toEqual([]);
  });

  it("filters a superset answer from list: an element the marquee never touched is not selected", () => {
    const inner = memoryDocument<MemoryElement>({ elements: twoElements() });
    const { session } = sessionHarness({ document: supersetOf(inner) });
    session.tools.use("select");
    // The marquee covers only a. Under the superset adapter list returns b too; it must be dropped.
    drag(session, [-5, -5], [20, 20]);
    expect(session.selection.ids()).toEqual(["a"]);
  });

  it("with marqueeSelectsWhileDragging, selects what it touches before the release, and fills its box", () => {
    const { session, calls } = sessionHarness({
      elements: twoElements(),
      more: { selectionStyle: { marqueeSelectsWhileDragging: true, marqueeFill: "rgba(0, 0, 0, 0.1)", marqueeDashPx: [] } },
    });
    session.engine.paint();
    session.tools.use("select");
    session.pointer("down", pointer(-5, -5), SURFACE);
    session.pointer("move", pointer(20, 20), SURFACE);
    expect(session.selection.ids()).toEqual(["a"]);
    session.pointer("move", pointer(70, 70), SURFACE);
    expect(session.selection.ids()).toEqual(["a", "b"]);
    calls.length = 0;
    session.engine.paint();
    expect(calls.filter((entry) => entry.call === "fillRect").map((entry) => entry.args)).toContainEqual([-5, -5, 75, 75]);
    session.pointer("move", pointer(20, 20), SURFACE);
    session.pointer("up", pointer(20, 20), SURFACE);
    expect(session.selection.ids()).toEqual(["a"]);
  });

  it("paints its dashed outline and claims the outline's area, widened by half the stroke", () => {
    const { session, calls } = sessionHarness({ elements: twoElements() });
    session.engine.paint();
    session.tools.use("select");
    session.pointer("down", pointer(100, 100), SURFACE);
    session.pointer("move", pointer(150, 140), SURFACE);
    calls.length = 0;
    session.engine.paint();
    const stroke = calls.find((entry) => entry.call === "strokeRect");
    expect(stroke?.args).toEqual([100, 100, 50, 40]);
    // The claimed area is the box outset by 1 / scale, which is 1 at scale 1.
    const clears = calls.filter((entry) => entry.call === "clearRect").map((entry) => entry.args);
    expect(clears).toContainEqual([99, 99, 52, 42]);
  });
});
