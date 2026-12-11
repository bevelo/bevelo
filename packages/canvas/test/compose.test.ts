// The overlay composition: the one renderer the engine paints, built from the host's overlay, the
// selection outline and the active tool's overlay.
//
// The contract under test is the claim the engine receives each frame. The engine clears and
// repaints exactly that area, so a claim that is too small leaves a trail and one that reaches the
// origin repaints clean pixels for nothing. Each case pins one way the claim is built.

import { NO_STRUCTURE } from "../src/structure";
import { describe, expect, it } from "vite-plus/test";
import { composeRenderer, unionPainted, SELECTION_COLOUR, HANDLE_SIZE_PX } from "../src/compose";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { CanvasTool, ElementTraits, ToolView } from "../src/tool";
import type { CanvasRenderer } from "../src/types";
import { recordingContext } from "./support/recorder";
import type { Recorded } from "./support/recorder";
import type { Rect } from "../src/surface";

const CAMERA = { scale: 1, offset: { x: 0, y: 0 } };

/** A selection view over a fixed list of ids. */
function selectionOf(ids: readonly string[]): ToolView<MemoryElement>["selection"] {
  return { ids: () => ids, has: (id: string) => ids.includes(id) };
}

/** A tool with only an overlay: `area` is what its overlayBounds reports this frame. */
function overlayTool(area: () => Rect | undefined, paint?: (ctx: CanvasRenderingContext2D) => void): CanvasTool<MemoryElement> {
  return {
    id: "stub",
    label: "stub",
    cursor: "default",
    drawOverlay: (ctx: CanvasRenderingContext2D) => paint?.(ctx),
    overlayBounds: () => area(),
  } as CanvasTool<MemoryElement>;
}

const host: CanvasRenderer<MemoryElement> = { draw() {} };

/** Traits for a view that only paints: nothing locked or editable, everything linkable. */
const ALL_TRAITS = (): ElementTraits => ({ locked: false, editable: false, linkable: true });

function viewOf(elements: readonly MemoryElement[], ids: readonly string[]): ToolView<MemoryElement> {
  return { document: memoryDocument<MemoryElement>({ elements }), camera: CAMERA, selection: selectionOf(ids), traits: ALL_TRAITS, structure: NO_STRUCTURE };
}

const zeroAt = (x: number, y: number): Rect => ({ x, y, width: 0, height: 0 });

describe("canvas: unionPainted", () => {
  it("ignores zero-size rects, so one far from the origin does not pull the union toward it", () => {
    expect(unionPainted([zeroAt(100, 100), { x: 5, y: 5, width: 10, height: 10 }])).toEqual({ x: 5, y: 5, width: 10, height: 10 });
  });

  it("returns a zero-size rect when no rect has positive area", () => {
    expect(unionPainted([zeroAt(100, 100), zeroAt(3, 3)])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(unionPainted([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });

  it("unions the rects that do have area", () => {
    expect(
      unionPainted([
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 20, y: 20, width: 5, height: 5 },
      ]),
    ).toEqual({ x: 0, y: 0, width: 25, height: 25 });
  });
});

describe("canvas: the composed overlay's claim", () => {
  it("a zero-size tool area at a point away from the origin leaves the claim unchanged", () => {
    const area: { current: Rect | undefined } = { current: { x: 10, y: 10, width: 20, height: 20 } };
    const composed = composeRenderer(host, () => viewOf([], []), () => overlayTool(() => area.current));
    expect(composed.renderer.overlayBounds?.()).toEqual({ x: 10, y: 10, width: 20, height: 20 });
    // The tool now paints nothing. The claim is the previous frame's area, not the origin.
    area.current = zeroAt(100, 100);
    expect(composed.renderer.overlayBounds?.()).toEqual({ x: 10, y: 10, width: 20, height: 20 });
  });

  it("a frame in which nothing is painted claims a zero-size area, not the whole window", () => {
    const composed = composeRenderer(host, () => viewOf([], []), () => undefined);
    expect(composed.renderer.overlayBounds?.()).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });

  it("a host with no drawOverlay contributes a zero-size area and does not change the claim", () => {
    const composed = composeRenderer(host, () => viewOf([], []), () => overlayTool(() => ({ x: 4, y: 4, width: 8, height: 8 })));
    expect(composed.renderer.overlayBounds?.()).toEqual({ x: 4, y: 4, width: 8, height: 8 });
  });

  it("a host overlay that claims the whole window makes the whole composed claim the window", () => {
    const hostClaimsWindow: CanvasRenderer<MemoryElement> = {
      draw() {},
      drawOverlay() {},
      overlayBounds: () => undefined,
    };
    const composed = composeRenderer(hostClaimsWindow, () => viewOf([], []), () => undefined);
    expect(composed.renderer.overlayBounds?.()).toBeUndefined();
  });

  it("a host overlay with drawOverlay but no overlayBounds claims the whole window", () => {
    const hostNoBounds: CanvasRenderer<MemoryElement> = { draw() {}, drawOverlay() {} };
    const composed = composeRenderer(hostNoBounds, () => viewOf([], []), () => undefined);
    expect(composed.renderer.overlayBounds?.()).toBeUndefined();
  });

  it("a tool that reports the whole window makes the composed claim the whole window", () => {
    const composed = composeRenderer(host, () => viewOf([], []), () => overlayTool(() => undefined));
    expect(composed.renderer.overlayBounds?.()).toBeUndefined();
  });

  it("the claim is the union of this frame's area and the previous frame's", () => {
    const area: { current: Rect } = { current: { x: 0, y: 0, width: 10, height: 10 } };
    const composed = composeRenderer(host, () => viewOf([], []), () => overlayTool(() => area.current));
    composed.renderer.overlayBounds?.();
    area.current = { x: 30, y: 30, width: 10, height: 10 };
    expect(composed.renderer.overlayBounds?.()).toEqual({ x: 0, y: 0, width: 40, height: 40 });
  });

  it("a previous whole-window claim makes the next frame clear the window too", () => {
    const area: { current: Rect | undefined } = { current: undefined };
    const composed = composeRenderer(host, () => viewOf([], []), () => overlayTool(() => area.current));
    composed.renderer.overlayBounds?.();
    area.current = { x: 5, y: 5, width: 5, height: 5 };
    expect(composed.renderer.overlayBounds?.()).toBeUndefined();
  });
});

describe("canvas: the selection outline's area", () => {
  it("is the selected bounds, widened by 5 / scale on each side", () => {
    const element: MemoryElement = { id: "a", order: "a", bounds: { x: 10, y: 10, width: 20, height: 20 } };
    const view = { ...viewOf([element], ["a"]), camera: { scale: 2, offset: { x: 0, y: 0 } } };
    const composed = composeRenderer(host, () => view, () => undefined);
    expect(composed.current()).toEqual({ x: 7.5, y: 7.5, width: 25, height: 25 });
  });

  it("is a zero-size area when nothing is selected", () => {
    const composed = composeRenderer(host, () => viewOf([], []), () => undefined);
    expect(composed.current()).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });

  it("keeps the previous frame's outline in the claim after the selection is cleared", () => {
    const element: MemoryElement = { id: "a", order: "a", bounds: { x: 10, y: 10, width: 20, height: 20 } };
    const selected: { ids: readonly string[] } = { ids: ["a"] };
    const composed = composeRenderer(host, () => viewOf([element], selected.ids), () => undefined);
    const first = composed.renderer.overlayBounds?.();
    selected.ids = [];
    const second = composed.renderer.overlayBounds?.();
    expect(first).toEqual({ x: 5, y: 5, width: 30, height: 30 });
    // The outline is gone, but the frame that cleared it must erase where it was.
    expect(second).toEqual({ x: 5, y: 5, width: 30, height: 30 });
  });
});

describe("canvas: the composed overlay's painting", () => {
  it("paints the host, then the selection outline and handles, then the tool, each inside its own save and restore", () => {
    const element: MemoryElement = { id: "a", order: "a", bounds: { x: 10, y: 10, width: 20, height: 20 } };
    const { ctx, calls } = recordingContext();
    const hostWithOverlay: CanvasRenderer<MemoryElement> = {
      draw() {},
      drawOverlay(c) {
        c.fillRect(1, 1, 1, 1);
      },
      overlayBounds: () => zeroAt(0, 0),
    };
    const tool = overlayTool(
      () => ({ x: 0, y: 0, width: 50, height: 50 }),
      (c) => c.fillRect(2, 2, 2, 2),
    );
    const composed = composeRenderer(hostWithOverlay, () => viewOf([element], ["a"]), () => tool);
    composed.renderer.drawOverlay?.(ctx, CAMERA);

    const names = calls.map((entry: Recorded) => entry.call);
    expect(names.filter((name) => name === "save")).toHaveLength(3);
    expect(names.filter((name) => name === "restore")).toHaveLength(3);
    // A lone selection draws its four corner handles between the two fills: 8 px squares
    // centred on the bounds corners (10,10)-(30,30), so each starts 4 px inside it.
    const fills = calls.filter((entry) => entry.call === "fillRect").map((entry) => entry.args);
    expect(fills).toEqual([
      [1, 1, 1, 1],
      [6, 6, 8, 8],
      [26, 6, 8, 8],
      [6, 26, 8, 8],
      [26, 26, 8, 8],
      [2, 2, 2, 2],
    ]);
    // The outline is stroked between the two fills — its first strokeRect is the outline's,
    // which the host's fill precedes and the tool's fill follows.
    const stroke = names.indexOf("strokeRect");
    expect(stroke).toBeGreaterThan(names.indexOf("fillRect"));
    expect(stroke).toBeLessThan(names.lastIndexOf("fillRect"));
  });

  it("strokes each selected outline inset by 4 / scale, with a dash and width of 2 / scale", () => {
    const element: MemoryElement = { id: "a", order: "a", bounds: { x: 10, y: 10, width: 20, height: 20 } };
    const { ctx, calls } = recordingContext();
    const composed = composeRenderer(host, () => ({ ...viewOf([element], ["a"]), camera: { scale: 2, offset: { x: 0, y: 0 } } }), () => undefined);
    composed.renderer.drawOverlay?.(ctx, { scale: 2, offset: { x: 0, y: 0 } });
    const rect = calls.find((entry) => entry.call === "strokeRect");
    // Inset 4 / 2 = 2 on each side, so the rect starts at 8 and is 24 wide.
    expect(rect?.args).toEqual([8, 8, 24, 24]);
    expect(SELECTION_COLOUR).toBe("#93b4ff");
  });
});

describe("canvas: the selection handles", () => {
  const element: MemoryElement = { id: "a", order: "a", bounds: { x: 10, y: 10, width: 20, height: 20 } };

  it("a lone selection draws a white square on each bounds corner, 8 / scale on a side", () => {
    const { ctx, calls } = recordingContext();
    const composed = composeRenderer(host, () => ({ ...viewOf([element], ["a"]), camera: { scale: 2, offset: { x: 0, y: 0 } } }), () => undefined);
    composed.renderer.drawOverlay?.(ctx, { scale: 2, offset: { x: 0, y: 0 } });
    // 8 px at scale 2 is 4 world units; each handle's centre is the corner itself, so it starts
    // half a side out: (10,10) → (8,8), (30,30) → (28,28).
    const size = HANDLE_SIZE_PX / 2;
    const fills = calls.filter((entry) => entry.call === "fillRect").map((entry) => entry.args);
    expect(fills).toEqual([
      [10 - size / 2, 10 - size / 2, size, size],
      [30 - size / 2, 10 - size / 2, size, size],
      [10 - size / 2, 30 - size / 2, size, size],
      [30 - size / 2, 30 - size / 2, size, size],
    ]);
    // Each square is stroked in the selection colour right after its fill: five strokeRects in
    // total — the outline first, then one per handle.
    const strokes = calls.filter((entry) => entry.call === "strokeRect").map((entry) => entry.args);
    expect(strokes).toHaveLength(5);
    expect(strokes.slice(1)).toEqual(fills);
  });

  it("a selection style draws round handles and a solid outline at its own inset", () => {
    const { ctx, calls } = recordingContext();
    const composed = composeRenderer(host, () => viewOf([element], ["a"]), () => undefined, {
      outlineDashPx: [],
      outlineInsetPx: 0,
      handleShape: "circle",
      handleSizePx: 10,
    });
    composed.renderer.drawOverlay?.(ctx, CAMERA);
    expect(calls.filter((entry) => entry.call === "fillRect")).toHaveLength(0);
    const arcs = calls.filter((entry) => entry.call === "arc").map((entry) => entry.args.slice(0, 3));
    expect(arcs).toEqual([
      [10, 10, 5],
      [30, 10, 5],
      [10, 30, 5],
      [30, 30, 5],
    ]);
    const outline = calls.find((entry) => entry.call === "strokeRect");
    expect(outline?.args).toEqual([10, 10, 20, 20]);
    const dashes = calls.filter((entry) => entry.call === "setLineDash").map((entry) => entry.args[0]);
    expect(dashes[0]).toEqual([]);
  });

  it("several selected elements get their outlines, a box round the union, and handles on it", () => {
    const other: MemoryElement = { id: "b", order: "b", bounds: { x: 100, y: 100, width: 20, height: 20 } };
    const { ctx, calls } = recordingContext();
    const composed = composeRenderer(host, () => viewOf([element, other], ["a", "b"]), () => undefined);
    composed.renderer.drawOverlay?.(ctx, CAMERA);
    // The union is (10,10)-(120,120): 110 px a side at scale 1, long enough for edge handles too.
    const fills = calls.filter((entry) => entry.call === "fillRect").map((entry) => entry.args);
    expect(fills).toHaveLength(8);
    expect(fills[0]).toEqual([6, 6, 8, 8]);
    const strokes = calls.filter((entry) => entry.call === "strokeRect").map((entry) => entry.args);
    // Two element outlines, the union box, then one stroke per handle.
    expect(strokes).toHaveLength(11);
    expect(strokes[2]).toEqual([10, 10, 110, 110]);
  });

  it("a selected id that no longer resolves paints nothing, handles included", () => {
    const { ctx, calls } = recordingContext();
    const composed = composeRenderer(host, () => viewOf([], ["gone"]), () => undefined);
    composed.renderer.drawOverlay?.(ctx, CAMERA);
    expect(calls.filter((entry) => entry.call === "strokeRect" || entry.call === "fillRect")).toHaveLength(0);
  });

  it("clears the outline's dash before the handles, and leaves it cleared", () => {
    const { ctx, calls } = recordingContext();
    const composed = composeRenderer(host, () => viewOf([element], ["a"]), () => undefined);
    composed.renderer.drawOverlay?.(ctx, CAMERA);
    const dashes = calls.filter((entry) => entry.call === "setLineDash").map((entry) => entry.args[0]);
    // The outline sets its dash; the handles are solid, so an empty pattern follows it — and a
    // dash left set here would leak into whatever paints after this overlay.
    expect(dashes).toEqual([[6, 4], []]);
  });

  it("the claim reaches over the handles, not just the outline", () => {
    // The reach is max(outline reach, half a handle side + half its border) / scale — both are
    // 5 px, so the number is unchanged; the max is what keeps the claim a rule when one
    // of the constants moves. A handle on (30,30) paints to 35, and 5 + 30 is exactly 35.
    const view = { ...viewOf([element], ["a"]), camera: { scale: 1, offset: { x: 0, y: 0 } } };
    const composed = composeRenderer(host, () => view, () => undefined);
    expect(composed.current()).toEqual({ x: 5, y: 5, width: 30, height: 30 });
  });
});

describe("canvas: each overlay layer starts with the shadow fields reset", () => {
  const element: MemoryElement = { id: "a", order: "a", bounds: { x: 10, y: 10, width: 20, height: 20 } };

  /** Wraps a context method so the value of one shadow field at call time is kept. */
  function sampled(ctx: CanvasRenderingContext2D, name: string, read: () => unknown): { values: unknown[] } {
    const record = ctx as unknown as Record<string, unknown>;
    const inner = record[name] as (...args: unknown[]) => void;
    const values: unknown[] = [];
    record[name] = (...args: unknown[]): void => {
      values.push(read());
      inner(...args);
    };
    return { values };
  }

  it("the host layer, the selection layer and the tool layer each see a clean shadow", () => {
    const { ctx } = recordingContext();
    // An element pass left a shadow behind: the engine paints elements and the overlay on one
    // context with nothing in between, and a restore rewinds a snapshot rather than clearing.
    ctx.shadowColor = "rgb(20 20 20 / 0.4)";
    ctx.shadowOffsetX = 9;
    ctx.shadowOffsetY = 9;
    ctx.shadowBlur = 7;
    // Both the host and the tool paint a fillRect here; the fills are ordered host, then the
    // four handles, then the tool (the painting test above pins that order), so the first and
    // the last sample are the two layers.
    const fills = sampled(ctx, "fillRect", () => ({ colour: ctx.shadowColor, blur: ctx.shadowBlur }));
    const strokes = sampled(ctx, "strokeRect", () => ctx.shadowOffsetX);
    const hostWithOverlay: CanvasRenderer<MemoryElement> = {
      draw() {},
      drawOverlay(c) {
        c.fillRect(1, 1, 1, 1);
      },
      overlayBounds: () => zeroAt(0, 0),
    };
    const tool = overlayTool(() => ({ x: 0, y: 0, width: 50, height: 50 }), (c) => c.fillRect(2, 2, 2, 2));
    const composed = composeRenderer(hostWithOverlay, () => viewOf([element], ["a"]), () => tool);
    composed.renderer.drawOverlay?.(ctx, CAMERA);
    // The recorder's restore is a no-op, so whatever the layer read is what the reset left.
    expect(fills.values[0]).toEqual({ colour: "transparent", blur: 0 });
    expect(fills.values[fills.values.length - 1]).toEqual({ colour: "transparent", blur: 0 });
    // The selection layer strokes the outline once and the four handles after it: every one of
    // the five saw a reset shadow offset.
    expect(strokes.values).toHaveLength(5);
    expect(strokes.values.every((value) => value === 0)).toBe(true);
    // And the context is left clean for the next frame's first element.
    expect(ctx.shadowColor).toBe("transparent");
    expect(ctx.shadowOffsetX).toBe(0);
    expect(ctx.shadowOffsetY).toBe(0);
    expect(ctx.shadowBlur).toBe(0);
  });
});
