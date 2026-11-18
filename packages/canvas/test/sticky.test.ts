// The sticky tool: one click, one 160×160 card, selected the moment it lands.
//
// The session's own guards do part of the work here: `create` throws when a shape returns
// bounds that differ from the intent's, so a placement that does not throw is itself the proof
// that the card's bounds are the ones the tool computed. What the tests pin is the tool's half:
// the size and corner, the selection it replaces, the streak of placements, and the shortcut.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { STICKY_SIZE, stickyTool } from "../src/tools/sticky";
import type { MemoryElement } from "../src/memory";
import { box, drag, sessionHarness } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

/** A key event with no modifiers. */
function key(name: string): { key: string; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean } {
  return { key: name, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
}

describe("canvas: sticky", () => {
  it("a click places a 160 by 160 card with its top-left corner at the click", () => {
    // A shape whose bounds differ from the intent's would throw inside the session, so the
    // insert below not throwing is the bounds check passing.
    const { session, document, created } = sessionHarness();
    session.tools.use("sticky");
    drag(session, [30, 40], [30, 40]);
    expect(created).toEqual(["el-1"]);
    expect(document.get("el-1")?.bounds).toEqual(box(30, 40, STICKY_SIZE.width, STICKY_SIZE.height));
    expect(document.get("el-1")?.kind).toBe("sticky");
  });

  it("places the card where the click lands, at any camera", () => {
    const { session, document } = sessionHarness({ camera: { scale: 2, offset: { x: 10, y: 20 } } });
    session.tools.use("sticky");
    // Screen (60,60) at scale 2 with offset (10,20) is world (25,20).
    drag(session, [60, 60], [60, 60]);
    expect(document.get("el-1")?.bounds).toEqual(box(25, 20, 160, 160));
  });

  it("the new card replaces the selection, so the handles appear on it at once", () => {
    const { session, document } = sessionHarness({
      elements: [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }],
    });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]); // select a
    expect(session.selection.ids()).toEqual(["a"]);
    session.tools.use("sticky");
    drag(session, [200, 200], [200, 200]);
    expect(session.selection.ids()).toEqual(["el-1"]);
    expect(document.has("a")).toBe(true); // placement selects, it never deletes
  });

  it("stays active after placing, so a second click places another", () => {
    const { session, created, document } = sessionHarness();
    session.tools.use("sticky");
    drag(session, [0, 0], [0, 0]);
    drag(session, [300, 0], [300, 0]);
    expect(created).toEqual(["el-1", "el-2"]);
    expect(document.get("el-2")?.bounds).toEqual(box(300, 0, 160, 160));
    expect(session.tools.current()).toBe("sticky");
  });

  it("ignores a press on a button other than the primary one", () => {
    const { session, created } = sessionHarness();
    session.tools.use("sticky");
    drag(session, [10, 10], [10, 10], { button: 2 });
    expect(created).toEqual([]);
  });

  it("is bound to the s shortcut, which switches to it", () => {
    const { session } = sessionHarness();
    session.tools.use("select");
    // The registry owns the keys; the session's dispatcher answers them.
    expect(session.keyDown(key("s"))).toBe(true);
    expect(session.tools.current()).toBe("sticky");
    // The tool itself carries the id the shortcut bound.
    expect(stickyTool<MemoryElement>().id).toBe("sticky");
  });

  it("cancel has nothing to abort, because a click is a commit", () => {
    const { session } = sessionHarness();
    session.tools.use("sticky");
    expect(session.keyDown(key("Escape"))).toBe(false);
  });
});
