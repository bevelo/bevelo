// Z-order: arrangeOrders gives new keys to moved elements only, and the session applies them.

import type { MemoryElement } from "../src/memory";
import type { ElementTraits } from "../src/tool";
import { describe, expect, it, vi } from "vite-plus/test";
import { arrangeOrders } from "../src/arrange";
import type { ArrangeMode, StackEntry } from "../src/arrange";
import { box, drag, sessionHarness } from "./support/recorder";

const STACK: StackEntry[] = [
  { id: "a", order: "1" },
  { id: "b", order: "2" },
  { id: "c", order: "3" },
  { id: "d", order: "4" },
];

/** The stack's ids bottom to top after applying an arrange's writes. */
function apply(stack: readonly StackEntry[], selected: readonly string[], mode: ArrangeMode): string[] {
  const writes = arrangeOrders(stack, new Set(selected), mode);
  return stack
    .map((entry) => ({ id: entry.id, order: writes.get(entry.id) ?? entry.order }))
    .sort((left, right) => (left.order < right.order ? -1 : 1))
    .map((entry) => entry.id);
}

describe("canvas: arrangeOrders", () => {
  it.each([
    [["b"], "front", ["a", "c", "d", "b"]],
    [["c"], "back", ["c", "a", "b", "d"]],
    [["b"], "forward", ["a", "c", "b", "d"]],
    [["c"], "backward", ["a", "c", "b", "d"]],
    [["a", "c"], "front", ["b", "d", "a", "c"]],
    [["a", "b"], "forward", ["c", "a", "b", "d"]],
    [["d"], "forward", ["a", "b", "c", "d"]],
    [["a"], "backward", ["a", "b", "c", "d"]],
  ] as const)("%j %s gives %j", (selected, mode, expected) => {
    expect(apply(STACK, selected, mode)).toEqual(expected);
  });

  it("writes only the elements whose place changed", () => {
    expect([...arrangeOrders(STACK, new Set(["b"]), "front").keys()]).toEqual(["b"]);
    expect(arrangeOrders(STACK, new Set(["d"]), "front").size).toBe(0);
  });

  it("brings one element to the front 100 times in a row without a collision", () => {
    let stack: StackEntry[] = [...STACK];
    for (let round = 0; round < 100; round += 1) {
      const bottom = stack[0]!.id;
      const writes = arrangeOrders(stack, new Set([bottom]), "front");
      stack = stack
        .map((entry) => ({ id: entry.id, order: writes.get(entry.id) ?? entry.order }))
        .sort((left, right) => (left.order < right.order ? -1 : 1));
      expect(stack[stack.length - 1]!.id).toBe(bottom);
      expect(new Set(stack.map((entry) => entry.order)).size).toBe(stack.length);
    }
  });
});

describe("canvas: session arrange", () => {
  const elements = [
    { id: "a", order: "1", bounds: box(0, 0, 10, 10) },
    { id: "b", order: "2", bounds: box(50, 0, 10, 10) },
    { id: "c", order: "3", bounds: box(100, 0, 10, 10) },
  ];
  const key = (name: string, shiftKey = false) => ({ key: name, shiftKey, altKey: false, ctrlKey: true, metaKey: false });

  it("Ctrl+Shift+] brings the selection to the front with one order write", () => {
    const { session, document } = sessionHarness({ elements });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    const set = vi.spyOn(document, "set");
    expect(session.keyDown(key("}", true))).toBe(true);
    expect(set.mock.calls.map((call) => [call[0], call[1]])).toEqual([["a", "order"]]);
    expect(document.list(box(-1e6, -1e6, 2e6, 2e6)).map((element) => element.id)).toEqual(["b", "c", "a"]);
  });

  it("Ctrl+[ moves the selection one place back; at the bottom it reports nothing moved", () => {
    const { session, document } = sessionHarness({ elements });
    session.tools.use("select");
    drag(session, [105, 5], [105, 5]);
    expect(session.keyDown(key("["))).toBe(true);
    expect(document.list(box(-1e6, -1e6, 2e6, 2e6)).map((element) => element.id)).toEqual(["a", "c", "b"]);
    drag(session, [5, 5], [5, 5]);
    expect(session.arrange("backward")).toBe(false);
  });
});

describe("canvas: arrange among siblings", () => {
  const traits = (element: MemoryElement): ElementTraits => ({
    locked: false,
    editable: false,
    linkable: true,
    container: element.kind === "frame" ? "frame" : undefined,
  });
  // Two frames, each with two members, and one loose element on top.
  const elements = () => [
    { id: "f1", order: "1", bounds: box(0, 0, 100, 100), kind: "frame" },
    { id: "a", order: "2", bounds: box(10, 10, 10, 10), parentId: "f1" },
    { id: "b", order: "3", bounds: box(30, 10, 10, 10), parentId: "f1" },
    { id: "f2", order: "4", bounds: box(200, 0, 100, 100), kind: "frame" },
    { id: "c", order: "5", bounds: box(210, 10, 10, 10), parentId: "f2" },
    { id: "d", order: "6", bounds: box(230, 10, 10, 10), parentId: "f2" },
    { id: "z", order: "7", bounds: box(400, 0, 10, 10) },
  ];
  const stack = (document: { list(rect: ReturnType<typeof box>): readonly { id: string }[] }) =>
    document.list(box(-1e6, -1e6, 2e6, 2e6)).map((element) => element.id);

  it("a member brought to the front stays inside its frame's span", () => {
    const { session, document } = sessionHarness({ elements: elements(), more: { traits, parentField: "parentId" } });
    session.tools.use("select");
    drag(session, [15, 15], [15, 15]);
    expect(session.arrange("front")).toBe(true);
    expect(stack(document)).toEqual(["f1", "b", "a", "f2", "c", "d", "z"]);
  });

  it("a frame sent forward takes its members and lands above the next frame's members", () => {
    const { session, document } = sessionHarness({ elements: elements(), more: { traits, parentField: "parentId" } });
    session.tools.use("select");
    drag(session, [80, 80], [80, 80]);
    expect(session.selection.ids()).toEqual(["f1"]);
    expect(session.arrange("forward")).toBe(true);
    expect(stack(document)).toEqual(["f2", "c", "d", "f1", "a", "b", "z"]);
  });

  it("a top-level element sent backward lands below a frame and its members, not between them", () => {
    const { session, document } = sessionHarness({ elements: elements(), more: { traits, parentField: "parentId" } });
    session.tools.use("select");
    drag(session, [405, 5], [405, 5]);
    session.arrange("backward");
    expect(stack(document)).toEqual(["f1", "a", "b", "z", "f2", "c", "d"]);
  });
});
