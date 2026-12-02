// Coverage tests for frameTool, lassoTool, and remaining align/distribute axes.

import { describe, expect, it, vi } from "vite-plus/test";
import { accessibleOutline, readingOrder } from "../src/a11y";
import { canvasAgentTools } from "../src/agent";
import { alignBoxes, distributeBoxes } from "../src/align";
import { collectClipboard, preparePaste } from "../src/clipboard";
import { cornerPoint } from "../src/compose";
import { writeGeometry } from "../src/fields";
import type { MemoryElement } from "../src/memory";
import { drawMinimap, minimapLayout } from "../src/minimap";
import { isCorner, moveCentreInto, resizeBox, scaleInto } from "../src/resize";
import { snapEdge, snapOffset } from "../src/snap";
import { createStructure } from "../src/structure";
import type { ElementTraits, ToolContext, ToolView } from "../src/tool";
import { canvasTools } from "../src/tools";
import { frameTool } from "../src/tools/frame";
import { lassoTool } from "../src/tools/lasso";
import { panTool } from "../src/tools/pan";
import { textTool } from "../src/tools/text";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

const traits = (element: MemoryElement): ElementTraits => ({
  locked: false,
  editable: false,
  linkable: true,
  container: element.kind === "frame" ? "frame" : element.kind === "group" ? "group" : undefined,
});

function fakeDrawCtx(): CanvasRenderingContext2D {
  return {
    strokeStyle: "",
    lineWidth: 1,
    setLineDash: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    strokeRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

const emptyCtx = {} as ToolContext<MemoryElement>;
const fakeView = (scale: number): ToolView<MemoryElement> =>
  ({
    camera: { offset: { x: 0, y: 0 }, scale },
    selection: { ids: () => [], has: () => false },
  }) as unknown as ToolView<MemoryElement>;

describe("canvas: frameTool edge branches", () => {
  it("ignores non-primary presses and small drags below threshold, draws overlay, adopts top-level members, and cancels cleanly", () => {
    const { session, document } = sessionHarness({
      elements: [
        { id: "inside", order: "1", bounds: box(30, 30, 20, 20) },
        { id: "outside", order: "2", bounds: box(250, 250, 20, 20) },
      ],
      tools: [...canvasTools<MemoryElement>(), { factory: () => frameTool<MemoryElement>(), keys: ["f"] }],
      shape: (intent, id, order) => ({ id, order, bounds: intent.bounds, kind: intent.kind }),
      more: { traits, parentField: "parentId" },
    });

    session.tools.use("frame");
    // Secondary button ignored
    session.pointer("down", { ...pointer(10, 10), button: 2 }, SURFACE);
    session.pointer("up", { ...pointer(80, 80), button: 2 }, SURFACE);
    expect(document.list({ x: -1e9, y: -1e9, width: 2e9, height: 2e9 })).toHaveLength(2);

    // Drag too small (< 8px)
    drag(session, [10, 10], [12, 12]);
    expect(document.list({ x: -1e9, y: -1e9, width: 2e9, height: 2e9 })).toHaveLength(2);

    // Valid frame adoption
    drag(session, [10, 10], [100, 100]);
    const frame = document.list({ x: -1e9, y: -1e9, width: 2e9, height: 2e9 }).find((e) => e.kind === "frame");
    expect(frame).toBeDefined();
    expect(document.get("inside")?.parentId).toBe(frame?.id);
    expect(document.get("outside")?.parentId).toBeUndefined();

    // Direct tool lifecycle: drawOverlay / overlayBounds / cancel / deactivate
    const tool = frameTool<MemoryElement>();
    const ctx2d = fakeDrawCtx();
    const view2 = fakeView(2);
    tool.drawOverlay?.(ctx2d, view2.camera, view2);
    expect(ctx2d.strokeRect).not.toHaveBeenCalled();
    expect(tool.overlayBounds?.(view2)?.width).toBe(0);

    tool.onPointerDown?.(emptyCtx, { ...pointer(10, 10), world: { x: 10, y: 10 }, screen: { x: 10, y: 10 } } as never);
    tool.onPointerMove?.(emptyCtx, { ...pointer(50, 50), world: { x: 50, y: 50 }, screen: { x: 50, y: 50 } } as never);
    tool.drawOverlay?.(ctx2d, view2.camera, view2);
    expect(ctx2d.strokeRect).toHaveBeenCalledTimes(1);
    expect(tool.overlayBounds?.(view2)?.width).toBeGreaterThan(0);
    expect(tool.cancel?.(emptyCtx)).toBe(true);
    expect(tool.cancel?.(emptyCtx)).toBe(false);
    tool.deactivate?.(emptyCtx);
  });

  it("still creates a frame when parentField is not configured", () => {
    const { session, document } = sessionHarness({
      elements: [{ id: "e1", order: "1", bounds: box(20, 20, 10, 10) }],
      tools: [...canvasTools<MemoryElement>(), { factory: () => frameTool<MemoryElement>(), keys: ["f"] }],
      shape: (intent, id, order) => ({ id, order, bounds: intent.bounds, kind: intent.kind }),
      more: { traits },
    });
    session.tools.use("frame");
    drag(session, [0, 0], [80, 80]);
    expect(document.list({ x: -1e9, y: -1e9, width: 2e9, height: 2e9 }).some((e) => e.kind === "frame")).toBe(true);
  });
});

describe("canvas: lassoTool & align/distribute remaining branches", () => {
  it("handles lasso overlay, short clicks, shift-add, secondary button, and cancel/deactivate", () => {
    const { session } = sessionHarness({
      elements: [
        { id: "a", order: "1", bounds: box(20, 20, 10, 10) },
        { id: "b", order: "2", bounds: box(80, 20, 10, 10) },
      ],
      tools: [...canvasTools<MemoryElement>(), { factory: () => lassoTool<MemoryElement>(), keys: ["q"] }],
      more: { traits, parentField: "parentId" },
    });

    session.tools.use("lasso");
    // Secondary button ignored
    session.pointer("down", { ...pointer(0, 0), button: 2 }, SURFACE);
    session.pointer("up", { ...pointer(50, 50), button: 2 }, SURFACE);

    // Click without 3 points clears selection unless shift is held
    session.tools.use("select");
    drag(session, [25, 25], [25, 25]);
    session.tools.use("lasso");
    session.pointer("down", { ...pointer(5, 5), shiftKey: true }, SURFACE);
    session.pointer("up", { ...pointer(5, 5), shiftKey: true }, SURFACE);
    expect(session.selection.ids()).toEqual(["a"]);
    session.pointer("down", pointer(5, 5), SURFACE);
    session.pointer("up", pointer(5, 5), SURFACE);
    expect(session.selection.ids()).toEqual([]);

    // Lasso overlay + sub-threshold move + cancel
    const tool = lassoTool<MemoryElement>();
    const ctx2d = fakeDrawCtx();
    const view1 = fakeView(1);
    tool.drawOverlay?.(ctx2d, view1.camera, view1);
    expect(ctx2d.stroke).not.toHaveBeenCalled();
    expect(tool.overlayBounds?.(view1)?.width).toBe(0);

    tool.onPointerDown?.(emptyCtx, { ...pointer(0, 0), world: { x: 0, y: 0 }, screen: { x: 0, y: 0 } } as never);
    tool.onPointerMove?.(emptyCtx, { ...pointer(1, 1), world: { x: 1, y: 1 }, screen: { x: 1, y: 1 } } as never);
    tool.onPointerMove?.(emptyCtx, { ...pointer(40, 0), world: { x: 40, y: 0 }, screen: { x: 40, y: 0 } } as never);
    tool.drawOverlay?.(ctx2d, view1.camera, view1);
    expect(ctx2d.stroke).toHaveBeenCalledTimes(1);
    expect(tool.overlayBounds?.(view1)?.width).toBeGreaterThan(0);
    expect(tool.cancel?.(emptyCtx)).toBe(true);
    tool.deactivate?.(emptyCtx);
  });

  it("aligns right, top, middle and distributes vertically", () => {
    const map = new Map([
      ["a", box(0, 0, 10, 10)],
      ["b", box(20, 30, 10, 20)],
      ["c", box(40, 100, 10, 10)],
    ]);
    expect(alignBoxes(map, "right").get("a")).toEqual({ x: 40, y: 0 });
    expect(alignBoxes(map, "top").get("b")).toEqual({ x: 20, y: 0 });
    expect(alignBoxes(map, "middle").get("a")).toEqual({ x: 0, y: 50 });
    expect(distributeBoxes(map, "y").get("b")).toEqual({ x: 20, y: 45 });
  });
});

describe("canvas: a11y, panTool, and textTool branch coverage", () => {
  it("breaks ties consistently in readingOrder and builds accessibleOutline", () => {
    const ordered = readingOrder([
      { id: "z", order: "1", bounds: box(10, 10, 20, 20) },
      { id: "a", order: "2", bounds: box(10, 10, 20, 20) },
      { id: "a2", order: "3", bounds: box(10, 10, 20, 20) },
      { id: "m", order: "4", bounds: box(5, 10, 20, 20) },
    ]);
    expect(ordered.map((e) => e.id)).toEqual(["m", "a", "a2", "z"]);

    const { document } = sessionHarness({
      elements: [
        { id: "frame", kind: "frame", order: "1", bounds: box(0, 0, 100, 100) },
        { id: "child-b", order: "2", parentId: "frame", bounds: box(10, 10, 10, 10) },
        { id: "child-a", order: "3", parentId: "frame", bounds: box(10, 10, 10, 10) },
        { id: "child-c", order: "4", parentId: "frame", bounds: box(10, 10, 10, 10) },
        { id: "orphan", order: "5", parentId: "missing", bounds: box(200, 200, 10, 10) },
      ],
    });
    const view = createStructure({
      document,
      parentField: "parentId",
      containerOf: (el) => (el.kind === "frame" ? "frame" : el.kind === "group" ? "group" : undefined),
    });
    const tree = accessibleOutline(document, view.structure, (el) => el.id);
    expect(tree.map((n) => n.id)).toEqual(["frame", "orphan"]);
    expect(tree[0]?.children.map((n) => n.id)).toEqual(["child-a", "child-b", "child-c"]);
    view.destroy();
  });

  it("handles panTool and textTool secondary buttons, cancel, and deactivate", () => {
    const pan = panTool<MemoryElement>();
    const setCamera = vi.fn();
    const panCtx = { camera: { scale: 1, offset: { x: 0, y: 0 } }, engine: { setCamera } } as unknown as ToolContext<MemoryElement>;

    pan.onPointerMove?.(panCtx, { ...pointer(10, 10), screen: { x: 10, y: 10 } } as never);
    pan.onPointerDown?.(panCtx, { ...pointer(10, 10), button: 2, screen: { x: 10, y: 10 } } as never);
    expect(setCamera).not.toHaveBeenCalled();

    pan.onPointerDown?.(panCtx, { ...pointer(10, 10), button: 0, screen: { x: 10, y: 10 } } as never);
    pan.onPointerMove?.(panCtx, { ...pointer(25, 30), screen: { x: 25, y: 30 } } as never);
    expect(setCamera).toHaveBeenCalledWith({ scale: 1, offset: { x: 15, y: 20 } });
    expect(pan.cancel?.(panCtx)).toBe(true);
    expect(pan.cancel?.(panCtx)).toBe(false);
    pan.deactivate?.(panCtx);

    const text = textTool<MemoryElement>();
    const create = vi.fn(() => "t1");
    const select = vi.fn();
    const edit = vi.fn();
    const textCtx = { create, select, edit } as unknown as ToolContext<MemoryElement>;
    text.onPointerDown?.(textCtx, { ...pointer(5, 5), button: 2, world: { x: 5, y: 5 } } as never);
    expect(create).not.toHaveBeenCalled();
    text.onPointerDown?.(textCtx, { ...pointer(5, 5), button: 0, world: { x: 5, y: 5 } } as never);
    expect(create).toHaveBeenCalledTimes(1);
    expect(edit).toHaveBeenCalledWith("t1");
  });

  it("covers minimap styles/empty layout, snap spacing/grid edge cases, and clipboard edge cases", () => {
    expect(minimapLayout(undefined, box(0, 0, 10, 10), { width: 0, height: 0 })).toBeUndefined();
    expect(minimapLayout(undefined, { x: 0, y: 0, width: 0, height: 0 }, { width: 100, height: 100 })).toBeDefined();
    const layout = minimapLayout(box(0, 0, 100, 100), box(0, 0, 50, 50), { width: 100, height: 100 })!;
    const miniCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
    } as unknown as CanvasRenderingContext2D;
    drawMinimap(miniCtx, layout, [{ id: "e1", order: "1", bounds: box(0, 0, 10, 10) }], box(0, 0, 50, 50), {
      background: "#fff",
      fill: () => "#000",
      window: "#00f",
    });
    expect(miniCtx.fillRect).toHaveBeenCalledTimes(2);

    // snap spacing + grid + snapEdge grid winner
    const spaced = snapOffset(box(39, 0, 10, 10), 0, 0, [box(0, 0, 10, 10), box(80, 0, 10, 10)], 6, {
      spacing: true,
      grid: 25,
    });
    expect(spaced.dx).toBe(1);
    expect(spaced.guides).toHaveLength(3);
    // room < 0 branch
    snapOffset(box(0, 0, 200, 10), 0, 0, [box(0, 0, 10, 10), box(20, 0, 10, 10)], 5, { spacing: true, grid: 0 });
    // snapEdge grid winner vs target line
    expect(snapEdge(11, "x", [box(0, 0, 8, 8)], 4, { grid: 10 })).toEqual({ value: 10, line: undefined });

    // clipboard missing root, connector with external endpoints, and custom remap
    const all: (MemoryElement & { fromId?: string; toId?: string })[] = [
      { id: "n1", order: "1", bounds: box(0, 0, 10, 10) },
      { id: "c1", kind: "connector", fromId: "n1", toId: "ext", order: "2", bounds: box(0, 0, 10, 10) },
    ];
    expect(collectClipboard(["missing"], all, () => [], {})).toBeUndefined();
    const collected = collectClipboard(["n1", "c1"], all, () => [], {
      isConnector: (e) => e.kind === "connector",
    })!;
    const remapped = vi.fn((e: MemoryElement) => e);
    const pasted = preparePaste(collected, {
      newId: (() => {
        let i = 0;
        return () => `p${++i}`;
      })(),
      orders: (n) => Array.from({ length: n }, (_, k) => `o${k}`),
      dx: 10,
      dy: 20,
      references: {
        parentField: "parentId",
        isConnector: (e) => e.kind === "connector",
        remap: remapped,
      },
    });
    expect(remapped).toHaveBeenCalled();
    expect(pasted.roots).toHaveLength(2);
  });

  it("covers resize edges, scaleInto zero bounds, moveCentreInto, and writeGeometry", () => {
    expect(isCorner("nw")).toBe(true);
    expect(isCorner("n")).toBe(false);
    expect(cornerPoint(box(0, 0, 10, 20), "nw")).toEqual({ x: 0, y: 0 });
    expect(cornerPoint(box(0, 0, 10, 20), "ne")).toEqual({ x: 10, y: 0 });
    expect(cornerPoint(box(0, 0, 10, 20), "sw")).toEqual({ x: 0, y: 20 });
    expect(cornerPoint(box(0, 0, 10, 20), "se")).toEqual({ x: 10, y: 20 });
    expect(resizeBox(box(0, 0, 100, 50), "w", { x: 20, y: 25 }, { min: 10, fromCentre: true }).width).toBe(60);
    expect(resizeBox(box(0, 0, 100, 50), "n", { x: 50, y: -10 }, { min: 10, fromCentre: true }).height).toBe(70);
    expect(resizeBox(box(0, 0, 100, 50), "s", { x: 50, y: 80 }, { min: 10, fromCentre: true, keepAspect: true }).width).toBeCloseTo(220);
    expect(scaleInto(box(0, 0, 10, 10), box(0, 0, 0, 0), box(5, 5, 50, 50))).toEqual(box(5, 5, 10, 10));
    expect(moveCentreInto(box(10, 10, 10, 10), box(0, 0, 100, 100), box(0, 0, 200, 200))).toEqual(box(25, 25, 10, 10));
    const writes: [string, number][] = [];
    writeGeometry((field, value) => writes.push([field, value]), box(0, 0, 10, 10), box(0, 5, 10, 20));
    expect(writes).toEqual([
      ["y", 5],
      ["height", 20],
    ]);
  });

  it("exposes canvasAgentTools for reading outlines and executing session actions", () => {
    const { session } = sessionHarness({
      elements: [
        { id: "a", order: "1", bounds: box(10, 10, 20, 20) },
        { id: "b", order: "2", bounds: box(40, 20, 20, 20) },
        { id: "c", order: "3", bounds: box(110, 30, 20, 20) },
      ],
      more: { traits, parentField: "parentId" },
    });
    session.tools.use("select");
    drag(session, [15, 15], [15, 15]);
    const tools = canvasAgentTools(session);
    const outlineTool = tools.find((tool) => tool.name === "canvas_outline")!;
    const actTool = tools.find((tool) => tool.name === "canvas_act")!;
    const read = outlineTool.execute?.({}) as { selection: string[]; outline: unknown[] };
    expect(read.selection).toEqual(["a"]);
    expect(read.outline).toHaveLength(3);

    expect(actTool.execute?.({ action: "useTool", tool: "pan" })).toEqual({ ok: true, tool: "pan" });
    expect(actTool.execute?.({ action: "useTool", tool: "select" })).toEqual({ ok: true, tool: "select" });
    drag(session, [0, 0], [150, 150]);
    expect((actTool.execute?.({ action: "align", mode: "top" }) as { ok: boolean }).ok).toBe(true);
    expect((actTool.execute?.({ action: "distribute", axis: "x" }) as { ok: boolean }).ok).toBe(true);
    expect((actTool.execute?.({ action: "arrange", mode: "forward" }) as { ok: boolean }).ok).toBe(false);
    expect((actTool.execute?.({ action: "group" }) as { ok: boolean }).ok).toBe(true);
    expect((actTool.execute?.({ action: "ungroup" }) as { ok: boolean }).ok).toBe(true);
    expect((actTool.execute?.({ action: "duplicate" }) as { ok: boolean; ids: string[] }).ids.length).toBeGreaterThan(0);
    expect((actTool.execute?.({ action: "deleteSelection" }) as { ok: boolean }).ok).toBe(true);
    expect(actTool.execute?.({ action: "bogus" })).toEqual({ ok: false, reason: "unknown-action" });
    expect(actTool.execute?.({})).toEqual({ ok: false, reason: "unknown-action" });
  });
});
