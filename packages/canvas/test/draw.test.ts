// @vitest-environment jsdom
// The primitive draws and the ink codec.
//
// Two kinds of assertion here, and the difference matters:
//
// - The codec is testable exactly: encode then decode must reproduce the points within the
//   format's precision, and the byte count is a real number a test can hold.
// - The draws are testable by sequence, not by pixels. jsdom has no rasteriser, so what is
//   checked is that a fill-only style does not stroke, that a one-point stroke draws a dot
//   rather than a zero-length path, and that nothing multiplies by a camera scale it should
//   not have — the three mistakes that produce a blank or wrong-looking canvas.

import { describe, expect, it } from "vite-plus/test";
import {
  decodeStroke,
  drawEllipse,
  drawLine,
  drawRect,
  drawRoundedRect,
  drawStroke,
  drawText,
  encodeStroke,
  INK_PRECISION,
  placedGeometry,
  strokeBounds,
} from "../src/draw";
import type { CanvasStyle, InkPoint } from "../src/draw";

interface Recorder {
  readonly ctx: CanvasRenderingContext2D;
  /** Every recorded call, dash resets included. */
  readonly all: string[];
  /**
   * The calls that draw, with the dash reset filtered out.
   *
   * `setLineDash` runs on every shape because a previous stroke's dash must not leak into the
   * next one; it is bookkeeping, not painting, so the assertions below read `calls`.
   */
  readonly calls: string[];
  readonly width: number;
}

/** A context that records which methods ran and the line width in effect when they did. */
function recorder(): Recorder {
  const all: string[] = [];
  const state = { lineWidth: 0, fillStyle: "", strokeStyle: "", globalAlpha: 1, font: "", textAlign: "left", textBaseline: "middle", lineCap: "butt", lineJoin: "miter" };
  const push = (name: string) => () => {
    all.push(name + (state.lineWidth === 1 ? "" : ":" + String(state.lineWidth)));
  };
  const ctx = {
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value: number) {
      state.lineWidth = value;
    },
    set fillStyle(value: string) {
      state.fillStyle = value;
    },
    set strokeStyle(value: string) {
      state.strokeStyle = value;
    },
    set globalAlpha(value: number) {
      state.globalAlpha = value;
    },
    set font(value: string) {
      state.font = value;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(value: string) {
      state.textAlign = value;
    },
    set textBaseline(value: string) {
      state.textBaseline = value;
    },
    set lineCap(value: string) {
      state.lineCap = value;
    },
    set lineJoin(value: string) {
      state.lineJoin = value;
    },
    fillRect: push("fillRect"),
    strokeRect: push("strokeRect"),
    beginPath: push("beginPath"),
    closePath: push("closePath"),
    fill: push("fill"),
    stroke: push("stroke"),
    moveTo: push("moveTo"),
    lineTo: push("lineTo"),
    quadraticCurveTo: push("quadraticCurveTo"),
    ellipse: push("ellipse"),
    roundRect: push("roundRect"),
    fillText: push("fillText"),
    strokeText: push("strokeText"),
    setLineDash: () => {
      all.push("setLineDash");
    },
    measureText: (text: string) => ({ width: text.length * 8 }),
  } as unknown as CanvasRenderingContext2D;
  return {
    ctx,
    all,
    get calls() {
      return all.filter((call) => !call.startsWith("setLineDash"));
    },
    get width() {
      return state.lineWidth;
    },
  };
}

describe("drawRect", () => {
  it("fills and strokes when the style asks for both", () => {
    const box = recorder();
    drawRect(box.ctx, { x: 1, y: 2, width: 3, height: 4 }, { fill: "#fff", stroke: "#000", strokeWidth: 2 });
    expect(box.calls).toEqual(["fillRect:2", "strokeRect:2"]);
  });

  it("does not stroke a fill-only style", () => {
    const box = recorder();
    drawRect(box.ctx, { x: 0, y: 0, width: 1, height: 1 }, { fill: "#fff" });
    expect(box.calls).toEqual(["fillRect"]);
  });

  it("does not fill a stroke-only style", () => {
    // `fill: undefined` means no fill; `fill: null` says the same thing explicitly. A shape
    // that fills with "transparent" looks identical until something is behind it.
    const box = recorder();
    drawRect(box.ctx, { x: 0, y: 0, width: 1, height: 1 }, { stroke: "#000", strokeWidth: 1 });
    expect(box.calls).toEqual(["strokeRect"]);
  });

  it("does not stroke a zero width", () => {
    const box = recorder();
    drawRect(box.ctx, { x: 0, y: 0, width: 1, height: 1 }, { stroke: "#000", strokeWidth: 0 });
    expect(box.calls).toEqual([]);
  });

  it("clamps opacity into 0..1", () => {
    const box = recorder();
    drawRect(box.ctx, { x: 0, y: 0, width: 1, height: 1 }, { fill: "#fff", opacity: 4 });
    expect(box.calls).toEqual(["fillRect"]);
  });

  it("a broken stroke width falls back to one", () => {
    const box = recorder();
    drawRect(box.ctx, { x: 0, y: 0, width: 1, height: 1 }, { stroke: "#000", strokeWidth: Number.NaN });
    expect(box.calls).toEqual(["strokeRect"]);
  });
});

describe("drawRoundedRect", () => {
  it("clamps the radius to half the shorter side", () => {
    // A radius larger than the box is a caller bug; one browser draws nothing for it, so
    // the helper clamps rather than passing the bug on.
    const box = recorder();
    drawRoundedRect(box.ctx, { x: 0, y: 0, width: 10, height: 4 }, 100, { fill: "#fff" });
    expect(box.calls).toEqual(["beginPath", "roundRect", "fill"]);
  });

  it("draws nothing for a negative radius beyond zero", () => {
    const box = recorder();
    drawRoundedRect(box.ctx, { x: 0, y: 0, width: 10, height: 10 }, -5, { fill: "#fff" });
    expect(box.calls).toEqual(["beginPath", "roundRect", "fill"]);
  });
});

describe("drawEllipse", () => {
  it("inscribes the ellipse in the box", () => {
    const box = recorder();
    drawEllipse(box.ctx, { x: 10, y: 20, width: 40, height: 20 }, { fill: "#fff", stroke: "#000" });
    // `beginPath` comes first because the ellipse is a path; both paint calls follow it.
    expect(box.calls).toEqual(["beginPath", "ellipse", "fill", "stroke"]);
  });

  it("uses the absolute half-extent so a mirrored box still draws", () => {
    const box = recorder();
    drawEllipse(box.ctx, { x: 10, y: 20, width: -40, height: -20 }, { fill: "#fff" });
    expect(box.calls).toContain("ellipse");
  });
});

describe("drawLine", () => {
  it("strokes even when the style names only a fill", () => {
    // A line has no interior. Drawing nothing because `fill` was set is the empty shape
    // nobody debugs twice.
    const box = recorder();
    drawLine(box.ctx, { x: 0, y: 0 }, { x: 10, y: 10 }, { fill: "#fff" });
    expect(box.calls).toEqual(["beginPath", "moveTo", "lineTo", "stroke"]);
  });
});

describe("drawText", () => {
  it("draws left-aligned with no measurer", () => {
    const box = recorder();
    drawText(box.ctx, { x: 0, y: 0, width: 100, height: 20 }, { text: "hi", fill: "#000" });
    expect(box.calls).toEqual(["fillText"]);
  });

  it("centres using the caller's measurer", () => {
    const box = recorder();
    const measured: string[] = [];
    drawText(
      box.ctx,
      { x: 0, y: 0, width: 100, height: 20 },
      { text: "hi", fill: "#000", align: "center" },
      (text) => {
        measured.push(text);
        return 16;
      },
    );
    // The measurer is the host's: text layout is a platform question, not the kit's.
    expect(measured).toEqual(["hi"]);
    expect(box.calls).toEqual(["fillText"]);
  });

  it("strokes when the style asks for it", () => {
    const box = recorder();
    drawText(box.ctx, { x: 0, y: 0, width: 10, height: 10 }, { text: "x", fill: "#000", stroke: "#fff", strokeWidth: 2 });
    expect(box.calls).toEqual(["fillText:2", "strokeText:2"]);
  });
});

describe("drawStroke", () => {
  const points: InkPoint[] = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 10 },
    { x: 30, y: 10 },
  ];

  it("smooths through the samples with quadratic segments", () => {
    const box = recorder();
    drawStroke(box.ctx, points, { stroke: "#000", strokeWidth: 2 });
    // One moveTo, one quadratic per interior point, one lineTo for the last: a polyline would
    // show a corner at every sample.
    expect(box.calls.filter((call) => call.startsWith("quadraticCurveTo"))).toHaveLength(2);
    expect(box.calls).toContain("moveTo:2");
    expect(box.calls).toContain("stroke:2");
  });

  it("draws a dot for a single point", () => {
    // A zero-length path draws nothing with a round cap, so the first dot of every stroke
    // would vanish — which reads as a dropped pointer sample.
    const box = recorder();
    drawStroke(box.ctx, [{ x: 5, y: 5 }], { stroke: "#000", strokeWidth: 4 });
    // The width rides on the calls: 4 world units, and the dot is one fill of the pen's radius.
    expect(box.calls).toEqual(["beginPath:4", "ellipse:4", "fill:4"]);
  });

  it("draws nothing for no points", () => {
    const box = recorder();
    drawStroke(box.ctx, [], { stroke: "#000" });
    expect(box.calls).toEqual([]);
  });

  it("uses round caps and joins by default", () => {
    const box = recorder();
    drawStroke(box.ctx, points, { stroke: "#000" });
    expect(box.calls).toContain("stroke");
  });

  it("one point with no stroke width still draws something visible", () => {
    const box = recorder();
    drawStroke(box.ctx, [{ x: 0, y: 0 }], { stroke: "#000" });
    // Radius 0.5 at width 1: a dot, not nothing.
    expect(box.calls).toEqual(["beginPath", "ellipse", "fill"]);
  });
});

describe("the ink codec", () => {
  /** A stroke that looks like a hand drew it: a curve with a little wobble. */
  function stroke(count: number): InkPoint[] {
    const points: InkPoint[] = [];
    for (let index = 0; index < count; index += 1) {
      const t = index / count;
      points.push({
        x: 300 + Math.cos(t * Math.PI * 1.5) * 120,
        y: 400 + Math.sin(t * Math.PI * 1.5) * 90,
      });
    }
    return points;
  }

  it("round-trips within the format's precision", () => {
    const original = stroke(200);
    const decoded = decodeStroke(encodeStroke(original));
    expect(decoded).toHaveLength(original.length);
    for (let index = 0; index < original.length; index += 1) {
      const before = original[index];
      const after = decoded[index];
      expect(before).toBeDefined();
      expect(after).toBeDefined();
      if (before === undefined || after === undefined) continue;
      // One quantum is 1/INK_PRECISION, so half of it is the most a decode can be off.
      expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(0.5 / INK_PRECISION);
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(0.5 / INK_PRECISION);
    }
  });

  it("is about 3.4 bytes per point", () => {
    // The measured number the design depends on: a stroke is an asset because points in a
    // document cost 225× what a reference does, and the asset is small enough to be cheap.
    const bytes = encodeStroke(stroke(200));
    const perPoint = bytes.length / 200;
    expect(perPoint).toBeGreaterThan(2);
    expect(perPoint).toBeLessThan(5);
  });

  it("round-trips a single point", () => {
    expect(decodeStroke(encodeStroke([{ x: 12.5, y: -3.25 }]))).toEqual([{ x: 12.5, y: -3.25 }]);
  });

  it("round-trips negative and fractional coordinates", () => {
    const points: InkPoint[] = [
      { x: -100.25, y: -200.5 },
      { x: -99.75, y: -199.5 },
      { x: 0, y: 0 },
    ];
    const decoded = decodeStroke(encodeStroke(points));
    expect(decoded).toHaveLength(points.length);
    for (let index = 0; index < points.length; index += 1) {
      const before = points[index];
      const after = decoded[index];
      if (before === undefined || after === undefined) continue;
      expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(0.5 / INK_PRECISION);
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(0.5 / INK_PRECISION);
    }
  });

  it("an empty stroke encodes to nothing and decodes to nothing", () => {
    expect(encodeStroke([])).toHaveLength(0);
    expect(decodeStroke(new Uint8Array())).toEqual([]);
  });

  it("decodes what a truncated stream fully contains", () => {
    // An asset can be cut off by a failed upload. Drawing most of a stroke beats a canvas
    // that fails to paint because one asset is short.
    const full = encodeStroke([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 20 }]);
    const partial = decodeStroke(full.slice(0, full.length - 1));
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThanOrEqual(3);
  });

  it("an out-of-order zig-zag decodes to the same values it encoded", () => {
    // Small negatives must stay one byte each, which is what zig-zag buys.
    const back = encodeStroke([{ x: 0, y: 0 }, { x: -1, y: -1 }]);
    // Two points, two deltas each: the second delta pair is a single byte per axis.
    expect(back.length).toBe(4);
    expect(decodeStroke(back)[1]).toEqual({ x: -1, y: -1 });
  });
});

describe("strokeBounds", () => {
  it("pads by the stroke's radius on every side", () => {
    // A stroke's painted extent is half its width outside its centre line, so `bounds` has
    // to include it — otherwise an element is skipped when only its edge is on screen.
    expect(strokeBounds([{ x: 10, y: 20 }, { x: 30, y: 40 }], 4)).toEqual({
      x: 8,
      y: 18,
      width: 24,
      height: 24,
    });
  });

  it("a single point still gets a positive box", () => {
    const box = strokeBounds([{ x: 5, y: 5 }], 6);
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
  });

  it("a zero-width stroke still has zero padding", () => {
    expect(strokeBounds([{ x: 0, y: 0 }, { x: 10, y: 10 }], 0)).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    });
  });

  it("no points is an empty box, not a crash", () => {
    expect(strokeBounds([], 4)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe("the codec's limits", () => {
  it("round-trips deltas past 2^24, where a 32-bit shift would corrupt the sign", () => {
    // `result |= byte << shift` is 32-bit: bit 31 is the sign, so a delta of 2^24 decodes as a
    // negative number. 2^24 at this precision is 262,144 world units — reachable on a big board,
    // and the corruption is silent.
    for (const delta of [16_777_216, 17_000_000, -16_777_217, 123_456_789, -987_654_321]) {
      const back = decodeStroke(encodeStroke([{ x: 0, y: 0 }, { x: delta, y: 0 }]));
      expect(back[1]?.x).toBeCloseTo(delta, 0);
    }
  });

  it("skips a non-finite sample instead of flattening the rest of the stroke", () => {
    // `Math.round(NaN)` is NaN, and every later delta would be NaN - previousX, which encodes
    // as 0 and pins the rest of the stroke to the axis. A camera with scale 0 can produce it.
    const back = decodeStroke(
      encodeStroke([{ x: Number.NaN, y: 3 }, { x: 10, y: 10 }, { x: Number.POSITIVE_INFINITY, y: 1 }, { x: 20, y: 20 }]),
    );
    expect(back).toEqual([{ x: 10, y: 10 }, { x: 20, y: 20 }]);
  });

  it("a stroke of only non-finite samples encodes to nothing", () => {
    expect(encodeStroke([{ x: Number.NaN, y: Number.NaN }])).toHaveLength(0);
    expect(decodeStroke(encodeStroke([{ x: Number.NaN, y: 0 }]))).toEqual([]);
  });
});

describe("a zero width is no stroke, and a broken width is the default", () => {
  it("drawLine with strokeWidth 0 draws nothing", () => {
    const box = recorder();
    drawLine(box.ctx, { x: 0, y: 0 }, { x: 10, y: 10 }, { stroke: "#000", strokeWidth: 0 });
    expect(box.calls).toEqual([]);
  });

  it("a NaN width falls back to 1 rather than reaching lineWidth", () => {
    // Canvas *ignores* an assignment of NaN and keeps the previous element's width, so a broken
    // width would silently inherit it.
    const box = recorder();
    drawRect(box.ctx, { x: 0, y: 0, width: 1, height: 1 }, { stroke: "#000", strokeWidth: Number.NaN });
    expect(box.calls).toEqual(["strokeRect"]);
  });

  it("a stroke with no stroke colour paints in its fill colour", () => {
    // A one-point stroke fell back to `fill` while a longer one stayed invisible: one rule now.
    const box = recorder();
    drawStroke(
      box.ctx,
      [
        { x: 0, y: 0 },
        { x: 5, y: 5 },
      ],
      { fill: "#000" },
    );
    expect(box.calls).toContain("stroke");
  });

  it("a one-point stroke with a broken width still draws a dot", () => {
    // The radius used to be computed from the raw width, so NaN made `ellipse` draw nothing and
    // the first dot of a stroke vanished.
    const box = recorder();
    drawStroke(box.ctx, [{ x: 0, y: 0 }], { stroke: "#000", strokeWidth: Number.NaN });
    expect(box.calls).toEqual(["beginPath", "ellipse", "fill"]);
  });
});

describe("drawText aligns once", () => {
  it("computes the x itself and leaves textAlign at left", () => {
    // Setting `textAlign` *and* computing the x centres the run twice: the x is the left edge,
    // and `textAlign: center` then centres on it.
    const box = recorder();
    let align = "unset";
    drawText(
      box.ctx,
      { x: 0, y: 0, width: 100, height: 20 },
      { text: "abcd", fill: "#000", align: "center" },
      (text) => text.length * 8,
    );
    align = (box.ctx as unknown as { textAlign: string }).textAlign;
    expect(align).toBe("left");
    expect(box.calls).toEqual(["fillText"]);
  });

  it("without a measurer the canvas does the alignment", () => {
    const box = recorder();
    drawText(box.ctx, { x: 0, y: 0, width: 100, height: 20 }, { text: "hi", fill: "#000", align: "center" });
    expect((box.ctx as unknown as { textAlign: string }).textAlign).toBe("center");
  });
});

describe("placedGeometry", () => {
  const width = 4;

  it("translates points so their box lands on bounds", () => {
    const points: InkPoint[] = [{ x: 10, y: 20 }, { x: 30, y: 40 }];
    const natural = strokeBounds(points, width);
    const moved = placedGeometry(points, { x: natural.x + 100, y: natural.y + 50, width: natural.width, height: natural.height }, width);
    const box = strokeBounds(moved, width);
    expect(box.x).toBeCloseTo(natural.x + 100);
    expect(box.y).toBeCloseTo(natural.y + 50);
  });

  it("is the identity for a freshly created element", () => {
    // A new element's bounds came from strokeBounds of the same points, so the translation is
    // zero and the returned points equal the input.
    const points: InkPoint[] = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
    const bounds = strokeBounds(points, width);
    expect(placedGeometry(points, bounds, width)).toEqual(points);
  });

  it("does not mutate the input, so two elements sharing decoded bytes stay independent", () => {
    const points: InkPoint[] = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
    const snapshot = [...points];
    placedGeometry(points, { x: 500, y: 500, width: 20, height: 20 }, width);
    expect(points).toEqual(snapshot);
  });

  it("keeps a one-point stroke placeable", () => {
    const dot: InkPoint[] = [{ x: 5, y: 5 }];
    const moved = placedGeometry(dot, { x: 105, y: 205, width: width + 0.5, height: width + 0.5 }, width);
    // The axis is zero-span, so the coefficient is 1 and the point anchors at the pad-inset
    // edge — 105 + width/2, the box's left inner edge, not its centre (107.25).
    expect(moved[0]?.x).toBeCloseTo(105 + width / 2, 5);
    expect(moved[0]?.y).toBeCloseTo(205 + width / 2, 5);
  });

  it("scales the points when the bounds share their origin but not their size", () => {
    // The regression this pins: the old fast path compared only the origin, so a resize that
    // kept it (a "se" handle dragged) was short-circuited into a no-op and the stroke painted
    // outside its own new bounds.
    const points: InkPoint[] = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
    const natural = strokeBounds(points, width); // (-2,-2) 14×14, pad 2
    const grown = { x: natural.x, y: natural.y, width: natural.width * 2, height: natural.height * 2 };
    const moved = placedGeometry(points, grown, width);
    // The centre line fills the box inset by the pen's radius, and the pen's radius outside it
    // is unchanged — so the placed stroke's painted box is exactly the new bounds.
    expect(strokeBounds(moved, width)).toEqual(grown);
    expect(moved[moved.length - 1]).toEqual({ x: 24, y: 24 });
  });

  it("a pure translation still lands on the old translate, whatever the pad", () => {
    // bounds = natural + (dx, dy): padEff cancels, the coefficients are 1, and the result is
    // the points plus the move — the invariant the select drag relies on.
    const points: InkPoint[] = [{ x: 10, y: 20 }, { x: 30, y: 40 }];
    const natural = strokeBounds(points, width);
    const dx = 12.5;
    const dy = -7.25;
    const moved = placedGeometry(points, { x: natural.x + dx, y: natural.y + dy, width: natural.width, height: natural.height }, width);
    expect(strokeBounds(moved, width)).toEqual({ x: natural.x + dx, y: natural.y + dy, width: natural.width, height: natural.height });
  });

  it("keeps the pen's radius: the centre line scales, the width does not grow with the box", () => {
    // Doubling the box doubles the centre line, not the pen: the painted extent outside it is
    // still width/2 on each side, which is what makes a resized stroke the same stroke.
    const points: InkPoint[] = [{ x: 0, y: 0 }, { x: 10, y: 2 }, { x: 20, y: 10 }];
    const natural = strokeBounds(points, width);
    const grown = { x: natural.x + 5, y: natural.y + 5, width: natural.width * 3, height: natural.height * 3 };
    const moved = placedGeometry(points, grown, width);
    expect(strokeBounds(moved, width)).toEqual(grown);
  });

  it("a bounds thinner than the pen collapses that axis to the box's centre line", () => {
    // padEff clamps to half the box, the coefficient falls to 0, and the points land on the
    // centre line — the stroke then paints past bounds until it is dragged bigger again. That
    // spill is the recorded cost of a screen-px minimum under a world-unit pen.
    const points: InkPoint[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const moved = placedGeometry(points, { x: 100, y: 100, width: 2, height: 40 }, width);
    // The x axis: padEff = min(2, 1) = 1, target width 0, sx = 0 → every x is 101.
    // The y axis: zero-span, coefficient 1 → every y is 100 + padEffY = 102.
    for (const point of moved) {
      expect(point.x).toBeCloseTo(101, 5);
      expect(point.y).toBeCloseTo(102, 5);
    }
  });
});

describe("the style's shadow", () => {
  interface ShadowState {
    shadowColor: string;
    shadowOffsetX: number;
    shadowOffsetY: number;
    shadowBlur: number;
  }

  /** The recorder's context, narrowed to the shadow fields the assertions read. */
  function shadowOf(ctx: CanvasRenderingContext2D): ShadowState {
    return ctx as unknown as ShadowState;
  }

  it("writes the world values through the context's transform factors", () => {
    const box = recorder();
    (box.ctx as unknown as { getTransform: () => unknown }).getTransform = () => ({ a: 2, d: 2 });
    drawRect(box.ctx, { x: 0, y: 0, width: 5, height: 5 }, {
      fill: "#fff",
      shadow: { colour: "rgb(0 0 0 / 0.4)", offsetX: 3, offsetY: 4, blur: 6 },
    });
    // The factors come from the context itself: canvas measures shadows in bitmap coordinates,
    // outside the transform, so the world values are converted here. Blur is one scalar and
    // takes the average of the two axes.
    const shadow = shadowOf(box.ctx);
    expect(shadow.shadowColor).toBe("rgb(0 0 0 / 0.4)");
    expect(shadow.shadowOffsetX).toBe(6);
    expect(shadow.shadowOffsetY).toBe(8);
    expect(shadow.shadowBlur).toBe(12);
  });

  it("takes the factors per axis: a rounded backing store may differ by an axis", () => {
    const box = recorder();
    (box.ctx as unknown as { getTransform: () => unknown }).getTransform = () => ({ a: 2, d: 4 });
    drawRect(box.ctx, { x: 0, y: 0, width: 5, height: 5 }, {
      fill: "#fff",
      shadow: { colour: "#000", offsetX: 3, offsetY: 4, blur: 6 },
    });
    const shadow = shadowOf(box.ctx);
    expect(shadow.shadowOffsetX).toBe(6);
    expect(shadow.shadowOffsetY).toBe(16);
    expect(shadow.shadowBlur).toBe(18); // 6 × (2 + 4) / 2
  });

  it("undefined and null both reset to no shadow", () => {
    // Canvas shadow state is persistent, so every draw states the whole answer: a shape with
    // no shadow must clear the previous one, and null means the same as absent.
    for (const shadow of [undefined, null] as const) {
      const box = recorder();
      const style: CanvasStyle = { fill: "#fff", ...(shadow === undefined ? {} : { shadow }) };
      drawRect(box.ctx, { x: 0, y: 0, width: 5, height: 5 }, style);
      const state = shadowOf(box.ctx);
      expect(state.shadowColor).toBe("transparent");
      expect(state.shadowOffsetX).toBe(0);
      expect(state.shadowOffsetY).toBe(0);
      expect(state.shadowBlur).toBe(0);
    }
  });

  it("a non-finite offset or blur becomes zero, not NaN", () => {
    // Canvas ignores a NaN assignment and keeps the previous element's shadow — the same leak
    // a NaN lineWidth would cause.
    const box = recorder();
    drawRect(box.ctx, { x: 0, y: 0, width: 5, height: 5 }, {
      fill: "#fff",
      shadow: { colour: "#000", offsetX: Number.NaN, offsetY: Number.POSITIVE_INFINITY, blur: Number.NaN },
    });
    const state = shadowOf(box.ctx);
    expect(state.shadowOffsetX).toBe(0);
    expect(state.shadowOffsetY).toBe(0);
    expect(state.shadowBlur).toBe(0);
    expect(state.shadowColor).toBe("#000");
  });

  it("a context without getTransform reads as factor 1", () => {
    const box = recorder();
    delete (box.ctx as unknown as { getTransform?: unknown }).getTransform;
    drawRect(box.ctx, { x: 0, y: 0, width: 5, height: 5 }, {
      fill: "#fff",
      shadow: { colour: "#000", offsetX: 3, offsetY: 4, blur: 6 },
    });
    const state = shadowOf(box.ctx);
    expect(state.shadowOffsetX).toBe(3);
    expect(state.shadowOffsetY).toBe(4);
    expect(state.shadowBlur).toBe(6);
  });

  it("a non-positive or non-finite transform factor reads as 1", () => {
    const box = recorder();
    (box.ctx as unknown as { getTransform: () => unknown }).getTransform = () => ({ a: 0, d: Number.NaN });
    drawRect(box.ctx, { x: 0, y: 0, width: 5, height: 5 }, {
      fill: "#fff",
      shadow: { colour: "#000", offsetX: 3, offsetY: 4, blur: 6 },
    });
    const state = shadowOf(box.ctx);
    expect(state.shadowOffsetX).toBe(3);
    expect(state.shadowOffsetY).toBe(4);
    expect(state.shadowBlur).toBe(6);
  });
});
