import { describe, expect, it } from "vite-plus/test";
import { inverseOf } from "../src/live/settle";
import { forall, gen } from "../../../scripts/lib/verify-kit";

type Box = { x: number; y: number; width: number; height: number };

// Parses the inverse written by inverseOf: "translate3d(dx px, dy px, 0) scale(sx, sy)".
function parseInverse(text: string): { dx: number; dy: number; sx: number; sy: number } {
  const match = /^translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\) scale\((-?[\d.]+), (-?[\d.]+)\)$/.exec(text);
  if (match === null) throw new Error(`unexpected inverse: ${text}`);
  return { dx: Number(match[1]), dy: Number(match[2]), sx: Number(match[3]), sy: Number(match[4]) };
}

// The inverse is painted with transform-origin "0 0", i.e. about the top-left corner of the
// element's layout box, which sits at `to` in the page. A layout point p therefore lands at
// to + d + s * (p - to).
function paintedPoint(p: { x: number; y: number }, to: Box, inv: ReturnType<typeof parseInverse>): { x: number; y: number } {
  return {
    x: to.x + inv.dx + inv.sx * (p.x - to.x),
    y: to.y + inv.dy + inv.sy * (p.y - to.y),
  };
}

describe("dnd historical fix regressions (property-based)", () => {
  it("d5d7b1a5: the settle inverse, painted from the top-left corner, maps the laid-out box onto the box it came from", () => {
    forall(
      gen.record({
        fromX: gen.int(-200, 400),
        fromY: gen.int(-200, 400),
        fromW: gen.int(1, 300),
        fromH: gen.int(1, 300),
        toX: gen.int(-200, 400),
        toY: gen.int(-200, 400),
        toW: gen.int(1, 300),
        toH: gen.int(1, 300),
      }),
      (v) => {
        const from: Box = { x: v.fromX, y: v.fromY, width: v.fromW, height: v.fromH };
        const to: Box = { x: v.toX, y: v.toY, width: v.toW, height: v.toH };
        const inv = parseInverse(inverseOf({ el: null as unknown as HTMLElement, from, to }));
        const topLeft = paintedPoint({ x: to.x, y: to.y }, to, inv);
        const bottomRight = paintedPoint({ x: to.x + to.width, y: to.y + to.height }, to, inv);
        expect(topLeft.x).toBeCloseTo(from.x, 6);
        expect(topLeft.y).toBeCloseTo(from.y, 6);
        expect(bottomRight.x).toBeCloseTo(from.x + from.width, 6);
        expect(bottomRight.y).toBeCloseTo(from.y + from.height, 6);
      },
      { runs: 200 },
    );
  });
});
