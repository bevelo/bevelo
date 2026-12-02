// @vitest-environment node
// drawConnector: the route is stroked once, and each arrowhead is filled in the same colour.
//
// jsdom has no rasteriser, so the assertions are on the sequence of calls, the same way the draw
// suite reads its primitives. The recorder here is local rather than the shared one, because a
// connector also closes its arrowhead paths, which the shared recorder does not carry.

import { describe, expect, it } from "vite-plus/test";
import { drawConnector } from "../src/draw";
import type { CanvasStyle } from "../src/draw";
import type { Point } from "../src/surface";

interface Call {
  readonly call: string;
  readonly args: readonly unknown[];
}

/** A 2D context that records the calls a connector makes, and holds its style as plain fields. */
function recorder(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const ctx: Record<string, unknown> = {
    lineWidth: 1,
    strokeStyle: "",
    fillStyle: "",
    globalAlpha: 1,
    shadowColor: "transparent",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  for (const name of ["beginPath", "moveTo", "lineTo", "closePath", "stroke", "fill", "setLineDash"]) {
    ctx[name] = (...args: unknown[]): void => {
      calls.push({ call: name, args });
    };
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

/** The calls that paint: the dash reset that every style writes is bookkeeping, not painting. */
function painting(calls: readonly Call[]): Call[] {
  return calls.filter((entry) => entry.call !== "setLineDash");
}

const LINE: readonly Point[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
];

const STYLE: CanvasStyle = { stroke: "#333", strokeWidth: 2 };

describe("canvas: drawConnector", () => {
  it("strokes the route through its points, in order, and fills nothing when there is no arrow", () => {
    const { ctx, calls } = recorder();
    drawConnector(ctx, LINE, "none", STYLE);
    expect(painting(calls).map((entry) => entry.call)).toEqual(["beginPath", "moveTo", "lineTo", "stroke"]);
    expect(calls.find((entry) => entry.call === "moveTo")?.args).toEqual([0, 0]);
    expect(calls.find((entry) => entry.call === "lineTo")?.args).toEqual([100, 0]);
  });

  it("fills one arrowhead for an end arrow, after the stroke, in the stroke colour", () => {
    const { ctx, calls } = recorder();
    drawConnector(ctx, LINE, "end", STYLE);
    expect(calls.filter((entry) => entry.call === "fill")).toHaveLength(1);
    expect(calls.filter((entry) => entry.call === "closePath")).toHaveLength(1);
    expect(calls.findIndex((entry) => entry.call === "fill")).toBeGreaterThan(calls.findIndex((entry) => entry.call === "stroke"));
    expect(ctx.fillStyle).toBe("#333");
  });

  it("fills two arrowheads for a both arrow", () => {
    const { ctx, calls } = recorder();
    drawConnector(ctx, LINE, "both", STYLE);
    expect(calls.filter((entry) => entry.call === "fill")).toHaveLength(2);
  });

  it("falls back to the fill colour for the stroke, as paths do", () => {
    const { ctx } = recorder();
    drawConnector(ctx, LINE, "end", { fill: "#abc", strokeWidth: 2 });
    expect(ctx.strokeStyle).toBe("#abc");
    expect(ctx.fillStyle).toBe("#abc");
  });

  it("paints nothing when the style asks for no outline", () => {
    const { ctx, calls } = recorder();
    drawConnector(ctx, LINE, "both", { stroke: "#333", strokeWidth: 0 });
    expect(painting(calls)).toEqual([]);
  });

  it("paints nothing for a route with fewer than two points", () => {
    const { ctx, calls } = recorder();
    drawConnector(ctx, [{ x: 4, y: 4 }], "both", STYLE);
    expect(painting(calls)).toEqual([]);
  });

  it("omits the arrowhead of a zero-length route, and still strokes the route itself", () => {
    const { ctx, calls } = recorder();
    drawConnector(ctx, [{ x: 4, y: 4 }, { x: 4, y: 4 }], "end", STYLE);
    expect(calls.filter((entry) => entry.call === "fill")).toHaveLength(0);
    expect(calls.filter((entry) => entry.call === "stroke")).toHaveLength(1);
  });
});
