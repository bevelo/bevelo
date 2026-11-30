// Align and distribute: the pure placements, and the session applying them.

import { describe, expect, it, vi } from "vite-plus/test";
import { alignBoxes, distributeBoxes } from "../src/align";
import type { MemoryElement } from "../src/memory";
import type { ElementTraits } from "../src/tool";
import { box, drag, sessionHarness } from "./support/recorder";

const boxes = new Map([
  ["a", box(0, 0, 10, 10)],
  ["b", box(30, 20, 20, 10)],
  ["c", box(100, 50, 10, 40)],
]);

describe("canvas: alignBoxes and distributeBoxes", () => {
  it("aligns left, centre and bottom, leaving boxes already on the line out", () => {
    expect([...alignBoxes(boxes, "left")]).toEqual([
      ["b", { x: 0, y: 20 }],
      ["c", { x: 0, y: 50 }],
    ]);
    expect(alignBoxes(boxes, "centre").get("a")).toEqual({ x: 50, y: 0 });
    expect(alignBoxes(boxes, "bottom").get("a")).toEqual({ x: 0, y: 80 });
  });

  it("distributes with equal gaps and keeps the outer two", () => {
    // Span 0..110, sizes 10 + 20 + 10 = 40, so two gaps of 35: b moves to x = 45.
    expect([...distributeBoxes(boxes, "x")]).toEqual([["b", { x: 45, y: 20 }]]);
  });

  it("does nothing with too few boxes", () => {
    expect(alignBoxes(new Map([["a", box(0, 0, 1, 1)]]), "left").size).toBe(0);
    expect(distributeBoxes(new Map([...boxes].slice(0, 2)), "x").size).toBe(0);
  });
});

describe("canvas: session align and distribute", () => {
  it("aligns the selection with one write per changed component, a frame taking its members", () => {
    const traits = (element: MemoryElement): ElementTraits => ({
      locked: false,
      editable: false,
      linkable: true,
      container: element.kind === "frame" ? "frame" : undefined,
    });
    const { session, document } = sessionHarness({
      elements: [
        { id: "a", order: "1", bounds: box(0, 0, 10, 10) },
        { id: "f", order: "2", bounds: box(50, 50, 60, 60), kind: "frame" },
        { id: "m", order: "3", bounds: box(60, 60, 10, 10), parentId: "f" },
      ],
      more: { traits, parentField: "parentId" },
    });
    session.tools.use("select");
    drag(session, [-5, -5], [200, 200]);
    const set = vi.spyOn(document, "set");
    expect(session.align("left")).toBe(true);
    expect(set.mock.calls.map((call) => `${String(call[0])}.${String(call[1])}`)).toEqual(["f.x", "m.x"]);
    expect(document.get("m")?.bounds.x).toBe(10);
    expect(session.align("left")).toBe(false);
  });
});
