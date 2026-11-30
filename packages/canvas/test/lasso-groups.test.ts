// The lasso tool, and entering a group by a double press.

import { describe, expect, it } from "vite-plus/test";
import type { MemoryElement } from "../src/memory";
import { canvasTools } from "../src/tools";
import { insidePolygon, lassoTool } from "../src/tools/lasso";
import type { ElementTraits } from "../src/tool";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

const traits = (element: MemoryElement): ElementTraits => ({
  locked: false,
  editable: false,
  linkable: true,
  container: element.kind === "group" ? "group" : undefined,
});

function harness() {
  return sessionHarness({
    elements: [
      { id: "g", order: "1", bounds: box(0, 0, 1, 1), kind: "group" },
      { id: "a", order: "2", bounds: box(0, 0, 20, 20), parentId: "g" },
      { id: "b", order: "3", bounds: box(100, 0, 20, 20), parentId: "g" },
      { id: "c", order: "4", bounds: box(0, 100, 20, 20) },
    ],
    tools: [...canvasTools<MemoryElement>(), { factory: () => lassoTool<MemoryElement>(), keys: ["q"] }],
    more: { traits, parentField: "parentId" },
  });
}

/** A press at a client point at a time. */
function tap(session: ReturnType<typeof harness>["session"], x: number, y: number, time: number): void {
  session.pointer("down", { ...pointer(x, y), timeStamp: time }, SURFACE);
  session.pointer("up", { ...pointer(x, y), timeStamp: time + 30 }, SURFACE);
}

describe("canvas: lasso", () => {
  it("insidePolygon uses the even-odd rule", () => {
    const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(insidePolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(insidePolygon({ x: 15, y: 5 }, square)).toBe(false);
  });

  it("selects the elements whose centre the path encloses, a member standing for its group", () => {
    const { session } = harness();
    session.tools.use("lasso");
    // A path round a's centre (10,10) and c's centre (10,110), clear of b.
    session.pointer("down", pointer(-10, -10), SURFACE);
    session.pointer("move", pointer(40, -10), SURFACE);
    session.pointer("move", pointer(40, 140), SURFACE);
    session.pointer("move", pointer(-10, 140), SURFACE);
    session.pointer("up", pointer(-10, 140), SURFACE);
    expect([...session.selection.ids()].sort()).toEqual(["c", "g"]);
  });

  it("a press with no path clears the selection", () => {
    const { session } = harness();
    session.tools.use("select");
    drag(session, [10, 110], [10, 110]);
    session.tools.use("lasso");
    drag(session, [500, 500], [500, 500]);
    expect(session.selection.ids()).toEqual([]);
  });
});

describe("canvas: entering a group", () => {
  it("a double press on a selected group selects the member, and a press on a sibling then selects it", () => {
    const { session } = harness();
    session.tools.use("select");
    tap(session, 10, 10, 1000);
    expect(session.selection.ids()).toEqual(["g"]);
    tap(session, 10, 10, 1200);
    expect(session.selection.ids()).toEqual(["a"]);
    tap(session, 110, 10, 3000);
    expect(session.selection.ids()).toEqual(["b"]);
    // Outside the group, a press selects the outer element as usual.
    tap(session, 10, 110, 5000);
    expect(session.selection.ids()).toEqual(["c"]);
    tap(session, 110, 10, 7000);
    expect(session.selection.ids()).toEqual(["g"]);
  });

  it("two presses far apart in time are two single presses", () => {
    const { session } = harness();
    session.tools.use("select");
    tap(session, 10, 10, 1000);
    tap(session, 10, 10, 2000);
    expect(session.selection.ids()).toEqual(["g"]);
  });
});
