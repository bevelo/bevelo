// The board renderer: one `switch` over the board's element kinds, and the helpers it paints with.
//
// The engine calls `draw` once per element and never chooses between renderers, because choosing would
// need a `type` field on the element. The selection outline is not here: the session paints it.

import { connectorRoute, decodeStroke, drawConnector, drawConnectorLabel, drawEllipse, drawLine, drawRect, drawStroke, drawText, drawTextBlock, hasPressure, placedGeometry } from "@bevelo/canvas";
import type { Camera, CanvasDocument, CanvasRenderer, InkPoint } from "@bevelo/canvas";
import type { Point, Rect } from "@bevelo/core";
import type { BoardHost } from "./use-board-session";
import { BOARD_SHADOW, inset, isConnectorElement, SHADOW_SPILL, type BoardElement } from "./board-model";

/** The colour of a text element's words, and of the textarea that edits them (canvas.css repeats it). */
export const TEXT_COLOUR = "rgba(255, 255, 255, 0.92)";

/** The colour of a connector's line and arrowheads: neutral, so it reads on the board whatever its endpoints are. */
export const CONNECTOR_COLOUR = "rgba(230, 232, 240, 0.9)";

/** The background of a connector's label: darker than the board, so the line it sits on is hidden behind it. */
export const CONNECTOR_LABEL_BACKGROUND = "rgba(24, 26, 34, 1)";

/** A fill or stroke colour from a hue, at the saturation and lightness the board uses for its kinds. */
function colour(hue: number, lightness: number, alpha = 1): string {
  return "hsla(" + String(hue) + ", 70%, " + String(lightness) + "%, " + String(alpha) + ")";
}

/**
 * The points of a stroke, decoded once per stroke and kept.
 *
 * Keyed by the encoded bytes rather than the element id: the bytes are the element's own object, so
 * an entry leaves with the element and no host has to forget it on remove. Decoding per frame would
 * re-parse every visible stroke on every repaint.
 */
const decodedInk = new WeakMap<Uint8Array, readonly InkPoint[]>();

/** The points of an encoded stroke, decoded once and kept for as long as the bytes live. */
export function pointsOf(bytes: Uint8Array): readonly InkPoint[] {
  const cached = decodedInk.get(bytes);
  if (cached !== undefined) return cached;
  const points = decodeStroke(bytes);
  decodedInk.set(bytes, points);
  return points;
}

/**
 * The placed points of a stroke for its current box, kept until the box changes.
 *
 * A stroke with pressure is placed by fitting its outline to the box, which measures the outline a few
 * times; a repaint with the box unchanged reuses the answer instead.
 */
const placedInk = new WeakMap<Uint8Array, { readonly bounds: Rect; readonly width: number; readonly points: readonly InkPoint[] }>();

/** The points an ink element paints, placed on its bounds, and whether they are drawn as an outline. */
export function placedInkOf(bytes: Uint8Array, bounds: Rect, width: number): { readonly points: readonly InkPoint[]; readonly outline: boolean } {
  const points = pointsOf(bytes);
  // A stroke stored with pressure is the one the pen bounded as an outline, so it is drawn as one.
  const outline = hasPressure(points);
  const cached = placedInk.get(bytes);
  if (
    cached !== undefined &&
    cached.width === width &&
    cached.bounds.x === bounds.x &&
    cached.bounds.y === bounds.y &&
    cached.bounds.width === bounds.width &&
    cached.bounds.height === bounds.height
  ) {
    return { points: cached.points, outline };
  }
  const placed = placedGeometry(points, bounds, width, outline);
  placedInk.set(bytes, { bounds, width, points: placed });
  return { points: placed, outline };
}

/**
 * The route a connector draws along, from its two endpoints as they are now.
 *
 * `undefined` for every case the model leaves undrawn: a missing or connector endpoint, or endpoints
 * that overlap, where the route has no line. The session derives the connector's bounds from the same
 * route, so the paint and the box the engine culls by agree.
 */
export function routeOf(board: CanvasDocument<BoardElement>, element: BoardElement): readonly Point[] | undefined {
  if (!isConnectorElement(element)) return undefined;
  const from = board.get(element.fromId);
  const to = board.get(element.toId);
  if (from === undefined || to === undefined) return undefined;
  if (isConnectorElement(from) || isConnectorElement(to)) return undefined;
  // The anchors go to the route the same way they go to the session's derived bounds: the drawn line
  // and the box come from one set of inputs, so they cannot disagree about where an end sits.
  return connectorRoute(element.routing, from.bounds, to.bounds, { from: element.fromAnchor, to: element.toAnchor });
}

const textMeasureCache = new WeakMap<CanvasRenderingContext2D, Map<string, number>>();
const TEXT_MEASURE_CACHE_LIMIT = 2048;

function measureWithCache(ctx: CanvasRenderingContext2D, value: string, font: string | undefined): number {
  const effectiveFont = font ?? "14px sans-serif";
  let cache = textMeasureCache.get(ctx);
  if (cache === undefined) {
    cache = new Map();
    textMeasureCache.set(ctx, cache);
  }
  const key = `${effectiveFont}\0${value}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  ctx.font = effectiveFont;
  const width = ctx.measureText(value).width;
  if (cache.size >= TEXT_MEASURE_CACHE_LIMIT) cache.clear();
  cache.set(key, width);
  return width;
}

/** A label centred in a box, clipped to `rect`, at a constant size on screen: the font is divided by the camera scale. */
export function drawLabel(ctx: CanvasRenderingContext2D, rect: Rect, text: string, scale: number, opacity: number | undefined): void {
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    drawText(
      ctx,
      rect,
      {
        text,
        fill: "rgba(255, 255, 255, 0.92)",
        font: String(Math.round(14 / scale)) + "px ui-sans-serif, system-ui, sans-serif",
        align: "center",
        ...(opacity === undefined ? {} : { opacity }),
      },
      (value, font) => measureWithCache(ctx, value, font),
    );
  } finally {
    ctx.restore();
  }
}

/**
 * The renderer for a board over a host: every kind the board's elements come in.
 *
 * The host supplies the document, for the connector's endpoints, and the edit state, which tells the
 * renderer to skip the element a textarea is painting.
 */
export function boardRenderer(host: BoardHost<BoardElement>): CanvasRenderer<BoardElement> {
  const paintOne = (ctx: CanvasRenderingContext2D, element: BoardElement, camera: Camera): void => {
      // The element under edit is painted by the textarea, not here: the editor owns its pixels until the edit ends.
      if (host.editing() === element.id) return;
      const width = element.strokeWidth ?? 2;
      // The shadow rides the style in world units; the bounds that cover it were written when the toggle
      // flipped, so the inset below grows by the same spill and the geometric box keeps its size.
      const shadow = element.shadow === true ? BOARD_SHADOW : undefined;
      const spill = element.shadow === true ? SHADOW_SPILL : 0;
      const paint = {
        fill: colour(element.hue, 62, 0.9),
        stroke: colour(element.hue, 88),
        strokeWidth: width,
        ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
        ...(shadow === undefined ? {} : { shadow }),
      };
      switch (element.kind) {
        case "rect":
          // The engine culls and dirties by `bounds`, which includes half the stroke (and the shadow's
          // spill when one is on). The shape is drawn inside that same inset.
          drawRect(ctx, inset(element.bounds, width / 2 + spill), paint);
          break;
        case "ellipse":
          drawEllipse(ctx, inset(element.bounds, width / 2 + spill), paint);
          break;
        case "sticky":
          drawRect(ctx, inset(element.bounds, spill), { ...paint, stroke: null });
          break;
        case "frame":
          // A pale panel the frame's members sit on. Its label is drawn below like any other text.
          drawRect(ctx, element.bounds, { ...paint, fill: "rgba(140, 160, 200, 0.08)", stroke: "rgba(140, 160, 200, 0.6)" });
          break;
        case "group":
          // A group has no paint of its own; its members are the elements.
          return;
        case "line": {
          // Local consts so the undefined check narrows: the element's fields sit behind an index
          // signature (MemoryElement), and a narrowed property access does not survive being placed into
          // an array the compiler is inferring against `InkPoint[]`.
          const from = element.from;
          const to = element.to;
          // `bounds` is the single source of position: the stored endpoints are translated onto the
          // current box, so a moved line paints where the engine culled it.
          const ends = from !== undefined && to !== undefined ? placedGeometry([from, to], element.bounds, width) : [];
          // `noUncheckedIndexedAccess` types the destructured elements `T | undefined`, so the guard sits after the read.
          const a = ends[0];
          const b = ends[1];
          if (a !== undefined && b !== undefined) {
            drawLine(ctx, a, b, {
              stroke: colour(element.hue, 70),
              strokeWidth: width,
              ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
            });
          }
          break;
        }
        case "ink":
          if (element.ink !== undefined) {
            const placed = placedInkOf(element.ink, element.bounds, width);
            drawStroke(ctx, placed.points, {
              stroke: colour(element.hue, 70),
              strokeWidth: width,
              outline: placed.outline,
              ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
            });
          }
          break;
        case "text":
          // Words run from the box's top-left and wrap inside it, at the same size the textarea uses.
          drawTextBlock(
            ctx,
            element.bounds,
            element.text ?? "",
            { fill: TEXT_COLOUR, ...(element.opacity === undefined ? {} : { opacity: element.opacity }) },
            (value, font) => measureWithCache(ctx, value, font),
          );
          break;
        case "connector": {
          // The session's solve is the one its derived bounds came from: an avoiding elbow's detour and
          // the label's box included. Without a session (an export before mount) the route is solved here.
          const solved = host.connectorGeometry(element.id);
          const route = solved?.route ?? routeOf(host.view(), element);
          if (route !== undefined) {
            drawConnector(ctx, route, element.arrow ?? "none", {
              stroke: CONNECTOR_COLOUR,
              strokeWidth: width,
              ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
            });
          }
          if (solved?.labelBox !== undefined && element.label !== undefined) {
            drawConnectorLabel(ctx, solved.labelBox, element.label, {
              background: CONNECTOR_LABEL_BACKGROUND,
              text: CONNECTOR_COLOUR,
              border: "rgba(230, 232, 240, 0.35)",
              ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
            });
          }
          break;
        }
      }
      // A text element is laid out by drawTextBlock above, not centred like a label.
      if (element.kind !== "text" && element.text !== undefined) {
        drawLabel(ctx, element.bounds, element.text, camera.scale, element.opacity);
      }
  };
  return {
    draw(ctx, element, camera) {
      // A turned shape is drawn at its unturned size about the centre of its bounds, in a turned frame.
      // `bounds` is the box the turned shape paints in (the session's rotation policy writes it).
      const angle = element.angle ?? 0;
      if (angle === 0 || !TURNABLE.has(element.kind)) {
        paintOne(ctx, element, camera);
        return;
      }
      const { x, y, width, height } = element.bounds;
      const w = element.w ?? width;
      const h = element.h ?? height;
      ctx.save();
      try {
        ctx.translate(x + width / 2, y + height / 2);
        ctx.rotate(angle);
        paintOne(ctx, { ...element, bounds: { x: -w / 2, y: -h / 2, width: w, height: h } }, camera);
      } finally {
        ctx.restore();
      }
    },
  };
}

/** The kinds a board lets turn: the boxed shapes. */
export const TURNABLE: ReadonlySet<BoardElement["kind"]> = new Set(["rect", "ellipse", "sticky"]);
