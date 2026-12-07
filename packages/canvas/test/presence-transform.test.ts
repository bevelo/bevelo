import { describe, expect, it, vi } from "vite-plus/test";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import {
  applyPresenceTransform,
  createPresenceLayer,
  pendingToTransform,
  withPresence,
} from "../src/presence";
import type { PresencePeer } from "../src/presence";

function fakeCtx() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    strokeRect: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineJoin: "miter",
    font: "",
    textBaseline: "alphabetic",
    textAlign: "start",
  } as unknown as CanvasRenderingContext2D;
}

describe("presence transform and page filtering", () => {
  it("transforms rects by translation and optional scale around origin", () => {
    expect(applyPresenceTransform({ x: 10, y: 20, width: 40, height: 30 }, { dx: 15, dy: -5 })).toEqual({
      x: 25,
      y: 15,
      width: 40,
      height: 30,
    });
    expect(
      applyPresenceTransform(
        { x: 10, y: 10, width: 20, height: 10 },
        { dx: 5, dy: 0, scaleX: 2, scaleY: 3, origin: { x: 10, y: 10 } },
      ),
    ).toEqual({ x: 15, y: 10, width: 40, height: 30 });
  });

  it("extracts uniform pending translations and rejects non-uniform edits", () => {
    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: { x: 10, y: 20, width: 30, height: 30 } },
        { id: "b", order: "b", bounds: { x: 100, y: 50, width: 30, height: 30 } },
      ],
    });

    const uniform = pendingToTransform(doc, {
      a: { x: 35, y: 45 },
      b: { x: 125, y: 75 },
    });
    expect(uniform).toEqual({ dx: 25, dy: 25 });

    expect(
      pendingToTransform(doc, {
        a: { x: 10, y: 20 },
      }),
    ).toBeUndefined();

    expect(
      pendingToTransform(doc, {
        a: { x: 35, y: 45 },
        b: { x: 200, y: 75 },
      }),
    ).toBeUndefined();

    expect(
      pendingToTransform(doc, {
        a: { x: 35, width: 50 },
      }),
    ).toBeUndefined();
  });

  it("filters peers by pageId and collapses transform ghosts above maxGhostBoxes", () => {
    const count = 10_000;
    const elements: MemoryElement[] = Array.from({ length: count }, (_, i) => ({
      id: `n-${i}`,
      order: String(i).padStart(5, "0"),
      bounds: { x: (i % 100) * 20, y: Math.floor(i / 100) * 20, width: 10, height: 10 },
    }));
    const doc = memoryDocument({ elements });
    const allIds = elements.map((el) => el.id);

    const peers: PresencePeer[] = [
      {
        id: "p-active",
        name: "Sam",
        colour: "#2563eb",
        pageId: "page-a",
        selection: allIds,
        transform: { dx: 40, dy: 20 },
        seen: 1000,
      },
      {
        id: "p-other-page",
        name: "Lea",
        colour: "#10b981",
        pageId: "page-b",
        cursor: { x: 50, y: 50 },
        seen: 1000,
      },
    ];

    const layer = createPresenceLayer({
      peers: () => peers,
      filter: (p) => p.pageId === "page-a",
      maxGhostBoxes: 256,
      document: () => doc,
      camera: () => ({ scale: 1, offset: { x: 0, y: 0 } }),
      now: () => 1000,
    });

    expect(layer.live().map((p) => p.id)).toEqual(["p-active"]);

    const ctx = fakeCtx();
    const fillRectSpy = vi.spyOn(ctx, "fillRect");
    const strokeRectSpy = vi.spyOn(ctx, "strokeRect");
    layer.draw(ctx, { scale: 1, offset: { x: 0, y: 0 } });
    expect(fillRectSpy).toHaveBeenCalledTimes(1);
    expect(fillRectSpy).toHaveBeenCalledWith(40, 20, 1990, 1990);
    // Both selection outline and transform ghost collapse to 1 union box each (2 calls total vs 10,001).
    expect(strokeRectSpy).toHaveBeenCalledTimes(2);
    expect(layer.area().width).toBeGreaterThanOrEqual(2030);
  });

  it("draws per-item transform ghosts when selection <= maxGhostBoxes and composes withPresence overlays", () => {
    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: { x: 10, y: 10, width: 20, height: 20 } },
        { id: "b", order: "b", bounds: { x: 50, y: 10, width: 20, height: 20 } },
      ],
    });
    const peers: PresencePeer[] = [
      {
        id: "p1",
        name: "Sam",
        colour: "#2563eb",
        selection: ["a", "b"],
        transform: { dx: 15, dy: 5 },
        seen: 1000,
      },
    ];
    const layer = createPresenceLayer({
      peers: () => peers,
      document: () => doc,
      camera: () => ({ scale: 1, offset: { x: 0, y: 0 } }),
      now: () => 1000,
    });
    const hostDraw = vi.fn();
    const hostOverlay = vi.fn();
    const wrapped = withPresence(
      {
        draw: hostDraw,
        drawOverlay: hostOverlay,
        overlayBounds: () => ({ x: 0, y: 0, width: 5, height: 5 }),
      },
      layer,
    );
    const ctx = fakeCtx();
    wrapped.draw(ctx, doc.get("a")!, { scale: 1, offset: { x: 0, y: 0 } });
    expect(hostDraw).toHaveBeenCalledTimes(1);
    wrapped.drawOverlay?.(ctx, { scale: 1, offset: { x: 0, y: 0 } });
    expect(hostOverlay).toHaveBeenCalledTimes(1);
    const bounds = wrapped.overlayBounds?.();
    expect(bounds).toBeDefined();
    expect(bounds!.width).toBeGreaterThan(20);

    const unbounded = withPresence(
      {
        draw: hostDraw,
        drawOverlay: hostOverlay,
      },
      layer,
    );
    expect(unbounded.overlayBounds?.()).toBeUndefined();
  });
});
