import { describe, expect, it, vi } from "vite-plus/test";
import { createProposalLayer, withProposal } from "../src/proposal";
import type { CanvasProposalItem } from "../src/proposal";
import type { CanvasElement, CanvasRenderer } from "../src/types";

function fakeCtx() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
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
    font: "",
    textBaseline: "alphabetic",
    textAlign: "start",
  } as unknown as CanvasRenderingContext2D;
}

describe("proposal ghost diff overlay", () => {
  it("computes dirty bounds, hit-tests items/groups, and paints add/modify/remove overlays", () => {
    let items: CanvasProposalItem[] = [
      {
        id: "add-1",
        groupId: "frame-1",
        kind: "add",
        status: "pending",
        bounds: { x: 10, y: 20, width: 100, height: 50 },
        label: "+ New card",
      },
      {
        id: "mod-1",
        groupId: "frame-2",
        kind: "modify",
        status: "accepted",
        beforeBounds: { x: 200, y: 20, width: 80, height: 40 },
        bounds: { x: 260, y: 80, width: 80, height: 40 },
      },
      {
        id: "rem-1",
        groupId: "frame-2",
        kind: "remove",
        bounds: { x: 400, y: 20, width: 60, height: 60 },
      },
      {
        id: "rej-1",
        groupId: "frame-3",
        kind: "add",
        status: "rejected",
        bounds: { x: 600, y: 20, width: 90, height: 90 },
      },
    ];

    const layer = createProposalLayer({
      items: () => items,
      camera: () => ({ scale: 1, offset: { x: 0, y: 0 } }),
    });

    expect(layer.hitItem({ x: 50, y: 40 })?.id).toBe("add-1");
    expect(layer.hitGroup({ x: 300, y: 100 })).toBe("frame-2");
    // Rejected proposals are hidden and skipped by hit-testing and bounds.
    expect(layer.hitItem({ x: 630, y: 50 })).toBeUndefined();

    const firstClaim = layer.claim();
    expect(firstClaim.x + firstClaim.width).toBeLessThan(500);

    const ctx = fakeCtx();
    const hostRenderer: CanvasRenderer<CanvasElement> = {
      draw: vi.fn(),
    };
    const composed = withProposal(hostRenderer, layer);
    expect(composed.overlayBounds?.()).toBeDefined();
    composed.drawOverlay?.(ctx, { scale: 1, offset: { x: 0, y: 0 } });
    expect((ctx.strokeRect as unknown as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(4);
    expect((ctx.fillText as unknown as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(
      "+ New card",
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );

    items = [];
    const dirty = layer.dirtyArea();
    expect(dirty.width).toBeGreaterThan(400);
  });
});
