// Groups and frames, through a session whose host names a parent field.

import { describe, expect, it, vi } from "vite-plus/test";
import type { MemoryElement } from "../src/memory";
import { canvasTools } from "../src/tools";
import { frameTool } from "../src/tools/frame";
import type { ElementTraits, ToolIntent } from "../src/tool";
import { box, drag, pointer, sessionHarness, shapeOf, SURFACE } from "./support/recorder";

const WORLD = box(-1e6, -1e6, 2e6, 2e6);

const traits = (element: MemoryElement): ElementTraits => ({
  locked: false,
  editable: false,
  linkable: true,
  container: element.kind === "group" || element.kind === "frame" ? element.kind : undefined,
});

function shape(intent: ToolIntent, id: string, order: string): MemoryElement {
  return { ...shapeOf(intent, id, order), kind: intent.kind };
}

function harness(elements: MemoryElement[]) {
  return sessionHarness({
    elements,
    shape,
    tools: [...canvasTools<MemoryElement>(), { factory: () => frameTool<MemoryElement>(), keys: ["f"] }],
    more: { traits, parentField: "parentId" },
  });
}

const ctrl = (key: string, shiftKey = false) => ({ key, shiftKey, altKey: false, ctrlKey: true, metaKey: false });

/** Two shapes in a group "g", and a loose shape far away. */
function grouped(): MemoryElement[] {
  return [
    { id: "g", order: "1", bounds: box(0, 0, 1, 1), kind: "group" },
    { id: "a", order: "2", bounds: box(0, 0, 10, 10), parentId: "g" },
    { id: "b", order: "3", bounds: box(40, 20, 10, 10), parentId: "g" },
    { id: "c", order: "4", bounds: box(200, 200, 10, 10) },
  ];
}

describe("canvas: groups", () => {
  it("a group's bounds are its members' union, and a geometry write to it is dropped", () => {
    const { session, document } = harness(grouped());
    expect(session.document.get("g")?.bounds).toEqual(box(0, 0, 50, 30));
    const set = vi.spyOn(document, "set");
    session.document.set("g", "x", 99);
    expect(set).not.toHaveBeenCalled();
  });

  it("a press on a member selects the group; Ctrl+press selects the member", () => {
    const { session } = harness(grouped());
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.selection.ids()).toEqual(["g"]);
    drag(session, [45, 25], [45, 25], { ctrlKey: true });
    expect(session.selection.ids()).toEqual(["b"]);
  });

  it("a press inside the group's box but on no member is empty space", () => {
    const { session } = harness(grouped());
    session.tools.use("select");
    drag(session, [25, 5], [25, 5]);
    expect(session.selection.ids()).toEqual([]);
  });

  it("dragging a group moves its members with one write per field, and none to the group", () => {
    const { session, document } = harness(grouped());
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    const set = vi.spyOn(document, "set");
    drag(session, [5, 5], [15, 25]);
    expect(set.mock.calls.map((call) => `${String(call[0])}.${String(call[1])}`).sort()).toEqual(["a.x", "a.y", "b.x", "b.y"]);
    expect(document.get("a")?.bounds).toEqual(box(10, 20, 10, 10));
    expect(session.document.get("g")?.bounds).toEqual(box(10, 20, 50, 30));
  });

  it("a marquee over one member selects the group, once", () => {
    const { session } = harness(grouped());
    session.tools.use("select");
    drag(session, [-5, -5], [60, 40]);
    expect(session.selection.ids()).toEqual(["g"]);
  });

  it("Ctrl+G groups the selection; Ctrl+Shift+G dissolves it", () => {
    const { session, document } = harness([
      { id: "a", order: "1", bounds: box(0, 0, 10, 10) },
      { id: "b", order: "2", bounds: box(40, 0, 10, 10) },
    ]);
    session.tools.use("select");
    drag(session, [-5, -5], [60, 20]);
    expect(session.keyDown(ctrl("g"))).toBe(true);
    const [group] = session.selection.ids();
    expect(session.structure.containerOf(group!)).toBe("group");
    expect(document.get("a")?.parentId).toBe(group);
    expect(document.get("b")?.parentId).toBe(group);
    expect(session.keyDown(ctrl("G", true))).toBe(true);
    expect(document.has(group!)).toBe(false);
    expect(document.get("a")?.parentId).toBeUndefined();
    expect([...session.selection.ids()].sort()).toEqual(["a", "b"]);
  });

  it("refuses to group elements with different parents", () => {
    const { session } = harness(grouped());
    session.tools.use("select");
    drag(session, [5, 5], [5, 5], { ctrlKey: true });
    drag(session, [205, 205], [205, 205], { shiftKey: true });
    expect(session.selection.ids()).toEqual(["a", "c"]);
    expect(session.group()).toBe(false);
  });

  it("Delete removes a group with its members", () => {
    const { session, document } = harness(grouped());
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    session.keyDown({ key: "Delete", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    expect(document.ids()).toEqual(["c"]);
  });

  it("a parent cycle does not hang: the edge that closes it is dropped", () => {
    const { session } = harness([
      { id: "g1", order: "1", bounds: box(0, 0, 1, 1), kind: "group", parentId: "g2" },
      { id: "g2", order: "2", bounds: box(0, 0, 1, 1), kind: "group", parentId: "g1" },
    ]);
    expect(session.structure.descendantsOf("g1").length).toBeLessThan(3);
    expect(typeof session.structure.selectionRoot("g1")).toBe("string");
  });
});

describe("canvas: frames", () => {
  it("the frame tool draws a frame, adopts the top-level elements wholly inside it, and sits below them", () => {
    const { session, document } = harness([
      { id: "a", order: "2", bounds: box(10, 10, 10, 10) },
      { id: "out", order: "3", bounds: box(300, 300, 10, 10) },
    ]);
    session.tools.use("frame");
    drag(session, [0, 0], [100, 100]);
    const [frame] = session.selection.ids();
    expect(session.structure.containerOf(frame!)).toBe("frame");
    expect(document.get("a")?.parentId).toBe(frame);
    expect(document.get("out")?.parentId).toBeUndefined();
    expect(document.list(WORLD).map((element) => element.id).indexOf(frame!)).toBeLessThan(
      document.list(WORLD).map((element) => element.id).indexOf("a"),
    );
  });

  const framed = (): MemoryElement[] => [
    { id: "f", order: "1", bounds: box(0, 0, 100, 100), kind: "frame" },
    { id: "a", order: "2", bounds: box(10, 10, 10, 10), parentId: "f" },
    { id: "loose", order: "3", bounds: box(300, 10, 10, 10) },
  ];

  it("a press on a frame member selects the member, and dragging the frame moves its members", () => {
    const { session, document } = harness(framed());
    session.tools.use("select");
    drag(session, [15, 15], [15, 15]);
    expect(session.selection.ids()).toEqual(["a"]);
    drag(session, [50, 50], [50, 50]);
    expect(session.selection.ids()).toEqual(["f"]);
    drag(session, [50, 50], [60, 70]);
    expect(document.get("f")?.bounds).toEqual(box(10, 20, 100, 100));
    expect(document.get("a")?.bounds).toEqual(box(20, 30, 10, 10));
  });

  it("resizing a frame does not move its members", () => {
    const { session, document } = harness(framed());
    session.tools.use("select");
    drag(session, [50, 50], [50, 50]);
    session.pointer("down", pointer(100, 100), SURFACE);
    session.pointer("move", pointer(150, 150), SURFACE);
    session.pointer("up", pointer(150, 150), SURFACE);
    expect(document.get("f")?.bounds).toEqual(box(0, 0, 150, 150));
    expect(document.get("a")?.bounds).toEqual(box(10, 10, 10, 10));
  });

  it("an element dropped into a frame joins it and is raised above it; dragged out, it leaves", () => {
    const { session, document } = harness([
      { id: "a", order: "1", bounds: box(300, 10, 10, 10) },
      { id: "f", order: "2", bounds: box(0, 0, 100, 100), kind: "frame" },
    ]);
    session.tools.use("select");
    drag(session, [305, 15], [305, 15]);
    drag(session, [305, 15], [45, 45]);
    expect(document.get("a")?.parentId).toBe("f");
    expect(document.list(WORLD).map((element) => element.id)).toEqual(["f", "a"]);
    drag(session, [45, 45], [405, 45]);
    expect(document.get("a")?.parentId).toBeUndefined();
  });
});
