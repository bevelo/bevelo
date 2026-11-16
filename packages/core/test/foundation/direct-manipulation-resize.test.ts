import { describe, expect, it } from "vite-plus/test";
import { resizeRect } from "../../src/foundation/direct-manipulation/resize";
import type { Rect } from "../../src/foundation/direct-manipulation/geometry";
import type { ResizeHandle } from "../../src/foundation/direct-manipulation/handles";

const start: Rect = { x: 100, y: 100, width: 200, height: 100 };
const right = 300;
const bottom = 200;

function expectRect(actual: Rect, expected: Rect): void {
  expect(actual.x).toBeCloseTo(expected.x, 10);
  expect(actual.y).toBeCloseTo(expected.y, 10);
  expect(actual.width).toBeCloseTo(expected.width, 10);
  expect(actual.height).toBeCloseTo(expected.height, 10);
}

describe("resizeRect", () => {
  it("moves the edges the grip owns and leaves the others exactly where they were", () => {
    const by = { x: 10, y: 10 };
    expectRect(resizeRect(start, "e", by), { x: 100, y: 100, width: 210, height: 100 });
    expectRect(resizeRect(start, "w", by), { x: 110, y: 100, width: 190, height: 100 });
    expectRect(resizeRect(start, "n", by), { x: 100, y: 110, width: 200, height: 90 });
    expectRect(resizeRect(start, "s", by), { x: 100, y: 100, width: 200, height: 110 });
    expectRect(resizeRect(start, "nw", by), { x: 110, y: 110, width: 190, height: 90 });
    expectRect(resizeRect(start, "ne", by), { x: 100, y: 110, width: 210, height: 90 });
    expectRect(resizeRect(start, "se", by), { x: 100, y: 100, width: 210, height: 110 });
    expectRect(resizeRect(start, "sw", by), { x: 110, y: 100, width: 190, height: 110 });
  });

  it("reads a negative delta as the opposite direction", () => {
    const by = { x: -10, y: -10 };
    expectRect(resizeRect(start, "e", by), { x: 100, y: 100, width: 190, height: 100 });
    expectRect(resizeRect(start, "w", by), { x: 90, y: 100, width: 210, height: 100 });
    expectRect(resizeRect(start, "n", by), { x: 100, y: 90, width: 200, height: 110 });
    expectRect(resizeRect(start, "s", by), { x: 100, y: 100, width: 200, height: 90 });
  });

  it("stops at the minimum with the opposite edge staying put", () => {
    // The drag asks for a negative width; the box stops at its floor and the edge
    // the grip does not own does not move by a pixel.
    expectRect(resizeRect(start, "w", { x: 500, y: 0 }, { min: { width: 50, height: 0 } }), {
      x: right - 50,
      y: 100,
      width: 50,
      height: 100,
    });
    expectRect(resizeRect(start, "e", { x: -500, y: 0 }, { min: { width: 50, height: 0 } }), {
      x: 100,
      y: 100,
      width: 50,
      height: 100,
    });
    expectRect(resizeRect(start, "n", { x: 0, y: 500 }, { min: { width: 0, height: 40 } }), {
      x: 100,
      y: bottom - 40,
      width: 200,
      height: 40,
    });
    expectRect(resizeRect(start, "s", { x: 0, y: -500 }, { min: { width: 0, height: 40 } }), {
      x: 100,
      y: 100,
      width: 200,
      height: 40,
    });
    expectRect(resizeRect(start, "nw", { x: 500, y: 500 }, { min: { width: 50, height: 40 } }), {
      x: right - 50,
      y: bottom - 40,
      width: 50,
      height: 40,
    });
  });

  it("collapses to nothing without a minimum, still from the anchored edge", () => {
    expectRect(resizeRect(start, "w", { x: 500, y: 0 }), {
      x: right,
      y: 100,
      width: 0,
      height: 100,
    });
    expectRect(resizeRect(start, "e", { x: -500, y: 0 }), {
      x: 100,
      y: 100,
      width: 0,
      height: 100,
    });
  });

  it("stops at the maximum without re-centring the box", () => {
    expectRect(
      resizeRect(start, "se", { x: 100, y: 100 }, { max: { width: 220, height: 120 } }),
      { x: 100, y: 100, width: 220, height: 120 },
    );
  });

  it("drives an aspect-locked corner from the axis that changed the most, relatively", () => {
    const aspect = 2;
    // 40px of width on a 200px box is a 20% change; 5px of height on a 100px box
    // is 5%, so the width drives and the height follows the ratio.
    expectRect(resizeRect(start, "se", { x: 40, y: 5 }, { aspect }), {
      x: 100,
      y: 100,
      width: 240,
      height: 120,
    });
    // Here the height moves 40% and the width 20%, so the height drives — even
    // though the raw pixel movements are equal.
    expectRect(resizeRect(start, "se", { x: 40, y: 40 }, { aspect }), {
      x: 100,
      y: 100,
      width: 280,
      height: 140,
    });
  });

  it("reads a wide box's small vertical drag as the driving axis", () => {
    const banner: Rect = { x: 0, y: 0, width: 2000, height: 100 };
    // 30px is 1.5% of the width and 30% of the height: a pixel comparison would
    // call it a tie and follow the width, ignoring the pointer.
    expectRect(resizeRect(banner, "se", { x: 30, y: 30 }, { aspect: 20 }), {
      x: 0,
      y: 0,
      width: 2600,
      height: 130,
    });
  });

  it("grows an aspect-locked edge grip about the middle, so the ratio can hold", () => {
    // An east grip changes the width only; keeping 2:1 has to change the height,
    // and it does so symmetrically because the box's vertical centre is the only
    // vertical anchor an edge grip has.
    expectRect(resizeRect(start, "e", { x: 40, y: 0 }, { aspect: 2 }), {
      x: 100,
      y: 90,
      width: 240,
      height: 120,
    });
    expectRect(resizeRect(start, "s", { x: 0, y: 20 }, { aspect: 2 }), {
      x: 80,
      y: 100,
      width: 240,
      height: 120,
    });
  });

  it("derives an aspect-locked size from a box that has no size yet", () => {
    // A box collapsed to a point has no relative change to compare, so the pixel
    // change drives; the symmetric placement puts the height around y = 0.
    const empty: Rect = { x: 0, y: 0, width: 0, height: 0 };
    expectRect(resizeRect(empty, "e", { x: 40, y: 0 }, { aspect: 2 }), {
      x: 0,
      y: -10,
      width: 40,
      height: 20,
    });
  });

  it("clamps an aspect-locked size to a floor and a ceiling together", () => {
    expectRect(
      resizeRect(start, "e", { x: -500, y: 0 }, { aspect: 2, min: { width: 100, height: 0 } }),
      { x: 100, y: 125, width: 100, height: 50 },
    );
    expectRect(
      resizeRect(start, "se", { x: 100, y: 0 }, { aspect: 2, max: { width: 300, height: 200 } }),
      { x: 100, y: 100, width: 300, height: 150 },
    );
  });


  it("measures the other axis's room from the middle for a north or south grip", () => {
    const box: Rect = { x: 100, y: 100, width: 100, height: 100 };
    // A north grip changes the height; keeping 1:1 changes the width about the
    // box's vertical axis, so its room is twice the distance to the nearer wall.
    expectRect(
      resizeRect(box, "n", { x: 0, y: -20 }, { aspect: 1, bounds: { x: 0, y: 0, width: 400, height: 400 } }),
      { x: 90, y: 80, width: 120, height: 120 },
    );
  });

  it("keeps the height when its floor is above its ceiling", () => {
    expectRect(
      resizeRect(start, "s", { x: 0, y: 100 }, { min: { width: 0, height: 300 }, max: { width: 400, height: 100 } }),
      start,
    );
  });

  it("derives the ratio from the axis that still has a size", () => {
    // A box collapsed on one axis has no relative change to compare there, so the
    // other axis drives: the answer cannot come from a division by zero.
    expectRect(
      resizeRect({ x: 0, y: 0, width: 0, height: 100 }, "se", { x: 10, y: 10 }, { aspect: 2 }),
      { x: 0, y: 0, width: 220, height: 110 },
    );
    expectRect(
      resizeRect({ x: 0, y: 0, width: 100, height: 0 }, "se", { x: 10, y: 10 }, { aspect: 2 }),
      { x: 0, y: 0, width: 110, height: 55 },
    );
  });

  it("reads a negative or broken limit as no limit at all", () => {
    // A host that leaves a limit undefined may pass -1 or NaN; neither is a size,
    // and honouring one would collapse or freeze the box.
    expectRect(resizeRect(start, "w", { x: 500, y: 0 }, { min: { width: -5, height: -5 } }), {
      x: right,
      y: 100,
      width: 0,
      height: 100,
    });
    expectRect(
      resizeRect(start, "e", { x: 500, y: 0 }, { max: { width: Number.NaN, height: 100 } }),
      { x: 100, y: 100, width: 700, height: 100 },
    );
  });

  it("refuses to move when the limits describe no box at all", () => {
    const box: Rect = { x: 0, y: 0, width: 100, height: 100 };
    // A floor of 200 and a ceiling of 0 cannot both hold; clamping to either one
    // would move the box the wrong way, so nothing moves.
    expect(resizeRect(box, "e", { x: 40, y: 0 }, {
      aspect: 1,
      min: { width: 200, height: 0 },
      max: { width: 300, height: 0 },
    })).toEqual(box);
  });

  it("keeps one axis when only that axis's limits contradict", () => {
    // The width floor is above the width ceiling, so the width stays; the height
    // still clamps, so a broken limit on one edge does not freeze the other.
    expectRect(
      resizeRect(start, "e", { x: 50, y: 100 }, {
        min: { width: 300, height: 10 },
        max: { width: 250, height: 100 },
      }),
      start,
    );
  });

  it("snaps the dragged edge to the grid and leaves the opposite edge alone", () => {
    const offGrid: Rect = { x: 3, y: 4, width: 45, height: 20 };
    // The start's edges are off the grid; only the edge under the pointer snaps,
    // which is why the box cannot be pulled back onto the grid by resizing it.
    expectRect(resizeRect(offGrid, "e", { x: 7, y: 0 }, { grid: 10 }), {
      x: 3,
      y: 4,
      width: 57,
      height: 20,
    });
    expectRect(resizeRect(offGrid, "w", { x: 7, y: 0 }, { grid: 10 }), {
      x: 10,
      y: 4,
      width: 38,
      height: 20,
    });
    expectRect(resizeRect(offGrid, "s", { x: 0, y: 3 }, { grid: 10 }), {
      x: 3,
      y: 4,
      width: 45,
      height: 26,
    });
  });

  it("snaps the edge even when the press has not travelled", () => {
    // Activation is what turns a press into a resize, and a snapped edge jumps to
    // the grid at that moment; the alternative (waiting for movement) would make
    // the first few pixels of the drag do nothing.
    const offGrid: Rect = { x: 3, y: 4, width: 45, height: 20 };
    expectRect(resizeRect(offGrid, "e", { x: 0, y: 0 }, { grid: 10 }), {
      x: 3,
      y: 4,
      width: 47,
      height: 20,
    });
    expect(resizeRect(offGrid, "e", { x: 0, y: 0 })).toEqual(offGrid);
  });

  it("reads a broken grid as no grid", () => {
    const offGrid: Rect = { x: 3, y: 4, width: 45, height: 20 };
    expectRect(resizeRect(offGrid, "e", { x: 7, y: 0 }, { grid: Number.NaN }), {
      x: 3,
      y: 4,
      width: 52,
      height: 20,
    });
    expectRect(resizeRect(offGrid, "e", { x: 7, y: 0 }, { grid: 0 }), {
      x: 3,
      y: 4,
      width: 52,
      height: 20,
    });
  });

  it("stops growth at the container's edge", () => {
    const box: Rect = { x: 0, y: 0, width: 100, height: 100 };
    expectRect(resizeRect(box, "e", { x: 500, y: 0 }, { bounds: { x: 0, y: 0, width: 150, height: 100 } }), {
      x: 0,
      y: 0,
      width: 150,
      height: 100,
    });
  });

  it("does not squash a box that is already larger than its container", () => {
    const box: Rect = { x: 0, y: 0, width: 100, height: 100 };
    // The container is 50 wide, so the room is the size the box already has: the
    // frame is a limit on growth, not a command to shrink.
    expectRect(resizeRect(box, "e", { x: 500, y: 0 }, { bounds: { x: 0, y: 0, width: 50, height: 50 } }), {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    });
  });

  it("measures the room of an aspect-driven axis from the middle, both ways", () => {
    const box: Rect = { x: 100, y: 100, width: 100, height: 100 };
    // The container is shorter than the box is tall, so an east grip that must
    // keep 1:1 has nowhere to grow: the height's room is the height it already
    // has, and the width follows it.
    expectRect(
      resizeRect(box, "e", { x: 40, y: 0 }, { aspect: 1, bounds: { x: 0, y: 0, width: 400, height: 120 } }),
      box,
    );
    // With room to grow, the same grip doubles the box about the middle of both
    // axes it is allowed to use.
    expectRect(
      resizeRect(box, "e", { x: 40, y: 0 }, { aspect: 1, bounds: { x: 0, y: 0, width: 400, height: 400 } }),
      { x: 100, y: 80, width: 140, height: 140 },
    );
  });

  it("keeps a west grip's right edge inside the container", () => {
    const box: Rect = { x: 50, y: 0, width: 100, height: 100 };
    expectRect(resizeRect(box, "w", { x: -500, y: 0 }, { bounds: { x: 0, y: 0, width: 200, height: 200 } }), {
      x: 0,
      y: 0,
      width: 150,
      height: 100,
    });
  });

  it("answers the start box for a broken delta, a broken box or a name that is not a grip", () => {
    expect(resizeRect(start, "se", { x: Number.NaN, y: 0 })).toEqual(start);
    expect(resizeRect(start, "se", { x: Number.POSITIVE_INFINITY, y: 0 })).toEqual(start);
    const broken: Rect = { x: 0, y: 0, width: Number.NaN, height: 10 };
    expect(resizeRect(broken, "se", { x: 5, y: 5 })).toEqual(broken);
    // A host that forwards a data attribute can hand over a name the type did not
    // allow; a resize must fail closed rather than treat it as a centred grip.
    expect(resizeRect(start, "zz" as ResizeHandle, { x: 5, y: 5 })).toEqual(start);
  });

  it("leaves a press that has not travelled exactly alone", () => {
    expect(resizeRect(start, "se", { x: 0, y: 0 })).toEqual(start);
    expect(resizeRect(start, "nw", { x: 0, y: 0 }, { aspect: 3 })).toEqual(start);
  });

  it("does not round, so a drag applied every frame cannot accumulate", () => {
    const box: Rect = { x: 0, y: 0, width: 100, height: 100 };
    expectRect(resizeRect(box, "se", { x: 10, y: 10 }, { aspect: 3 }), {
      x: 0,
      y: 0,
      width: 110,
      height: 110 / 3,
    });
  });

  it("handles huge boxes without losing precision", () => {
    expectRect(resizeRect({ x: 0, y: 0, width: 1e6, height: 1e6 }, "se", { x: 1e6, y: 0 }), {
      x: 0,
      y: 0,
      width: 2e6,
      height: 1e6,
    });
  });

  it("is a pure function: the second call answers the same, and the start is untouched", () => {
    const first = resizeRect(start, "nw", { x: 12, y: 9 }, { grid: 5 });
    const second = resizeRect(start, "nw", { x: 12, y: 9 }, { grid: 5 });
    expect(first).toEqual(second);
    expect(start).toEqual({ x: 100, y: 100, width: 200, height: 100 });
  });
});
