// Alignment snapping: the pure offset correction, and a session drag that uses it.

import { describe, expect, it } from "vite-plus/test";
import { snapOffset } from "../src/snap";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

describe("canvas: snapOffset", () => {
  const target = box(100, 0, 20, 20);

  it("corrects the offset so the nearest edge pair meets, within the threshold", () => {
    // Moving box 0..10 dragged by 87 puts its right edge at 97: 3 from the target's left edge.
    const result = snapOffset(box(0, 50, 10, 10), 87, 0, [target], 5);
    expect(result.dx).toBe(90);
    expect(result.guides).toEqual([{ axis: "x", at: 100, from: 0, to: 60 }]);
  });

  it("snaps centres too", () => {
    const result = snapOffset(box(0, 50, 10, 10), 103, 0, [target], 5);
    // Centre of the moved box at 108 snaps to the target's centre at 110.
    expect(result.dx).toBe(105);
  });

  it("leaves the offset alone outside the threshold", () => {
    const result = snapOffset(box(0, 50, 10, 10), 80, 3, [target], 5);
    expect(result).toEqual({ dx: 80, dy: 3, guides: [] });
  });

  it("decides each axis on its own", () => {
    const result = snapOffset(box(0, 0, 10, 10), 88, 18, [target], 5);
    expect(result.dx).toBe(90);
    expect(result.dy).toBe(20);
    expect(result.guides.map((guide) => guide.axis).sort()).toEqual(["x", "y"]);
  });
});

describe("canvas: snapping in a drag", () => {
  const elements = [
    { id: "a", order: "1", bounds: box(0, 100, 10, 10) },
    { id: "t", order: "2", bounds: box(100, 0, 20, 20) },
  ];

  it("a drag lands aligned when snapping is on, and lands where the pointer is with Alt", () => {
    const { session, document } = sessionHarness({ elements, more: { snap: true } });
    session.tools.use("select");
    // Right edge 10 → 98 by an 88-unit drag: 2 from the target's left edge at 100.
    drag(session, [5, 105], [93, 105]);
    expect(document.get("a")?.bounds.x).toBe(90);
    drag(session, [95, 105], [90, 105], { altKey: true });
    expect(document.get("a")?.bounds.x).toBe(85);
  });

  it("does not snap when the option is off", () => {
    const { session, document } = sessionHarness({ elements });
    session.tools.use("select");
    drag(session, [5, 105], [93, 105]);
    expect(document.get("a")?.bounds.x).toBe(88);
  });

  it("draws a guide while snapped and clears it on release", () => {
    const { session, calls } = sessionHarness({ elements, more: { snap: true } });
    session.tools.use("select");
    session.pointer("down", pointer(5, 105), SURFACE);
    session.pointer("move", pointer(93, 105), SURFACE);
    // The guide is the vertical line at x = 100, from the target's top (0) to the moved box's bottom (110).
    const guideDrawn = (): boolean =>
      calls.some((call) => call.call === "moveTo" && call.args[0] === 100 && call.args[1] === 0) &&
      calls.some((call) => call.call === "lineTo" && call.args[0] === 100 && call.args[1] === 110);
    session.engine.paint();
    expect(guideDrawn()).toBe(true);
    session.pointer("up", pointer(93, 105), SURFACE);
    calls.length = 0;
    session.engine.invalidate();
    session.engine.paint();
    expect(guideDrawn()).toBe(false);
  });
});
