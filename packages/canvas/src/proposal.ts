// Ghost diff overlay for branch/proposal element additions, modifications, and removals.
// @experimental — may change in any minor release.

import { unionPainted } from "./compose";
import { NO_AREA, outset, sameRect } from "./geometry";
import type { Point, Rect } from "./surface";
import type { Camera, CanvasElement, CanvasRenderer } from "./types";

export type CanvasProposalKind = "add" | "modify" | "remove";
export type CanvasProposalStatus = "pending" | "accepted" | "rejected";

export interface CanvasProposalItem {
  readonly id: string;
  readonly groupId?: string | undefined;
  readonly kind: CanvasProposalKind;
  readonly status?: CanvasProposalStatus | undefined;
  readonly bounds: Rect;
  readonly beforeBounds?: Rect | undefined;
  readonly label?: string | undefined;
  readonly colour?: string | undefined;
}

export interface ProposalLayerOptions {
  readonly items: () => readonly CanvasProposalItem[];
  readonly camera: () => Camera;
  readonly colors?: Partial<Record<CanvasProposalKind, string>> | undefined;
}

export interface ProposalLayer {
  draw(ctx: CanvasRenderingContext2D, camera: Camera): void;
  area(): Rect;
  claim(): Rect;
  dirtyArea(): Rect;
  hitItem(world: Point): CanvasProposalItem | undefined;
  hitGroup(world: Point): string | undefined;
}

const DEFAULT_COLORS: Readonly<Record<CanvasProposalKind, string>> = {
  add: "#10b981",
  modify: "#f59e0b",
  remove: "#ef4444",
};

const STROKE_PX = 2;
const TAG_HEIGHT_PX = 16;
const TAG_PADDING_PX = 5;
const TAG_FONT = "600 10px system-ui, sans-serif";

function validRect(r: Rect | undefined): r is Rect {
  return (
    r !== undefined &&
    Number.isFinite(r.x) &&
    Number.isFinite(r.y) &&
    Number.isFinite(r.width) &&
    Number.isFinite(r.height) &&
    r.width > 0 &&
    r.height > 0
  );
}

/** Creates a ghost diff overlay layer over pending/accepted proposal items. */
export function createProposalLayer(options: ProposalLayerOptions): ProposalLayer {
  const colors = { ...DEFAULT_COLORS, ...options.colors };
  let claimed: Rect = NO_AREA;

  const visible = (): CanvasProposalItem[] =>
    options.items().filter((item) => item.status !== "rejected" && validRect(item.bounds));

  const boundsOf = (items: readonly CanvasProposalItem[], scale: number): Rect => {
    if (items.length === 0 || !(scale > 0) || !Number.isFinite(scale)) return NO_AREA;
    const pad = STROKE_PX / 2 / scale;
    const tagReachY = (TAG_HEIGHT_PX + 4) / scale;
    const rects: Rect[] = [];
    for (const item of items) {
      const box = outset(item.bounds, pad);
      rects.push(
        item.label
          ? { x: box.x, y: box.y - tagReachY, width: Math.max(box.width, 96 / scale), height: box.height + tagReachY }
          : box,
      );
      if (item.kind === "modify" && validRect(item.beforeBounds)) rects.push(outset(item.beforeBounds, pad));
    }
    return unionPainted(rects);
  };

  const area = (): Rect => boundsOf(visible(), options.camera().scale);

  const draw = (ctx: CanvasRenderingContext2D, camera: Camera): void => {
    const scale = camera.scale;
    if (!(scale > 0) || !Number.isFinite(scale)) return;
    const items = visible();
    if (items.length === 0) return;

    const strokeW = STROKE_PX / scale;
    const dash = [6 / scale, 4 / scale];

    for (const item of items) {
      const colour = item.colour ?? colors[item.kind];
      const accepted = item.status === "accepted";
      const b = item.bounds;
      ctx.save();
      try {
        ctx.strokeStyle = colour;
        ctx.fillStyle = colour;
        ctx.lineWidth = strokeW;

        if (item.kind === "modify" && validRect(item.beforeBounds) && !sameRect(item.beforeBounds, b)) {
          const prev = item.beforeBounds;
          ctx.globalAlpha = 0.55;
          ctx.setLineDash(dash);
          ctx.strokeRect(prev.x, prev.y, prev.width, prev.height);
          ctx.beginPath();
          ctx.moveTo(prev.x + prev.width / 2, prev.y + prev.height / 2);
          ctx.lineTo(b.x + b.width / 2, b.y + b.height / 2);
          ctx.stroke();
        }

        ctx.setLineDash(accepted ? [] : dash);
        ctx.globalAlpha = accepted ? 0.08 : 0.14;
        ctx.fillRect(b.x, b.y, b.width, b.height);
        ctx.globalAlpha = 1;
        ctx.strokeRect(b.x, b.y, b.width, b.height);

        if (item.kind === "remove") {
          ctx.setLineDash([]);
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x + b.width, b.y + b.height);
          ctx.moveTo(b.x + b.width, b.y);
          ctx.lineTo(b.x, b.y + b.height);
          ctx.stroke();
        }

        if (item.label !== undefined && item.label !== "") {
          ctx.globalAlpha = 1;
          ctx.translate(b.x, b.y);
          ctx.scale(1 / scale, 1 / scale);
          ctx.font = TAG_FONT;
          const textW = Math.min(180, Math.max(28, item.label.length * 6.5 + TAG_PADDING_PX * 2));
          ctx.fillStyle = colour;
          ctx.fillRect(0, -TAG_HEIGHT_PX - 2, textW, TAG_HEIGHT_PX);
          ctx.fillStyle = "#ffffff";
          ctx.textBaseline = "middle";
          ctx.textAlign = "left";
          ctx.fillText(item.label, TAG_PADDING_PX, -TAG_HEIGHT_PX / 2 - 2, textW - TAG_PADDING_PX * 2);
        }
      } finally {
        ctx.restore();
      }
    }
  };

  const hitItem = (world: Point): CanvasProposalItem | undefined => {
    if (!Number.isFinite(world.x) || !Number.isFinite(world.y)) return undefined;
    const items = visible();
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i]!;
      const b = item.bounds;
      if (world.x >= b.x && world.x <= b.x + b.width && world.y >= b.y && world.y <= b.y + b.height) {
        return item;
      }
    }
    return undefined;
  };

  return {
    draw,
    area,
    claim(): Rect {
      claimed = area();
      return claimed;
    },
    dirtyArea: () => unionPainted([claimed, area()]),
    hitItem,
    hitGroup: (world: Point) => hitItem(world)?.groupId,
  };
}

/** Composes a host renderer with a proposal ghost overlay drawn above host overlays. */
export function withProposal<T extends CanvasElement>(
  host: CanvasRenderer<T>,
  layer: ProposalLayer,
): CanvasRenderer<T> {
  return {
    draw(ctx, element, camera) {
      host.draw(ctx, element, camera);
    },
    drawOverlay(ctx, camera) {
      if (host.drawOverlay !== undefined) {
        ctx.save();
        try {
          host.drawOverlay(ctx, camera);
        } finally {
          ctx.restore();
        }
      }
      layer.draw(ctx, camera);
    },
    overlayBounds() {
      const own = layer.claim();
      if (host.drawOverlay === undefined) return own;
      const hosted = host.overlayBounds?.();
      return hosted === undefined ? undefined : unionPainted([hosted, own]);
    },
  };
}
