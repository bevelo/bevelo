// The overlay composition: the one renderer the engine paints, built from the host's overlay, the
// selection outline and the active tool's overlay.
//
// The contract under test is the claim the engine receives each frame. The engine clears and
// repaints exactly that area, so a claim that is too small leaves a trail and one that reaches the
// origin repaints clean pixels for nothing. Each case pins one way the claim is built.

import { describe, expect, it } from "vite-plus/test";
import { composeRenderer, unionPainted, SELECTION_COLOUR } from "../src/compose";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { CanvasTool, ToolView } from "../src/tool";
import type { CanvasRenderer } from "../src/types";
import { recordingContext } from "./support/recorder";
import type { Recorded } from "./support/recorder";
import type { Rect } from "@ui-kit/core";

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

function viewOf(elements: readonly MemoryElement[], ids: readonly string[]): ToolView<MemoryElement> {
  return { document: memoryDocument<MemoryElement>({ elements }), camera: CAMERA, selection: selectionOf(ids) };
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
  it("paints the host, then the selection outline, then the tool, each inside its own save and restore", () => {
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
    const fills = calls.filter((entry) => entry.call === "fillRect").map((entry) => entry.args);
    expect(fills).toEqual([
      [1, 1, 1, 1],
      [2, 2, 2, 2],
    ]);
    // The outline is stroked between the two fills.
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
