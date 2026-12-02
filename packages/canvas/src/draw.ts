// The primitive draws the kit contributes, and the ink codec behind one of them.
//
// These are functions the host's `draw` calls; the engine never calls them itself. That
// split is the point: choosing which helper to call needs to know what an element *is*,
// and the engine refuses to know (there is no `type` field on an element). So a host
// writes one `switch` over its own shapes, and each case is one of these.
//
// Two rules every helper follows, because getting them wrong is invisible until a canvas
// is zoomed:
//
// 1. They draw in **world units**. The context has the camera applied, so a helper must
//    never multiply by `camera.scale`. Stroke widths are world widths — a 2-unit line is
//    2 units of the drawing, not 2 pixels of the screen.
// 2. A width that must stay constant on screen (a selection outline, a handle) is the
//    caller's job, and the caller divides by `camera.scale` before passing it. That is
//    why the camera is a parameter here rather than read from a global.
//
// The ink codec is here rather than in the engine for the same reason: an ink stroke is
// bytes in an asset and points in memory, and the decode is the adapter's job. What the
// kit owns is the *format*, so a stroke written by one client reads in another.
//
// @experimental — follows the engine it draws for.

import type { Point, Rect } from "@bevelo/core";
import { arrowTriangles, CONNECTOR_LABEL_FONT_SIZE } from "./connector";
import type { ConnectorArrow } from "./connector";
import { polygonBounds, pressureOf, strokeOutline } from "./ink-outline";
import type { InkOutline, StrokeOutlineOptions } from "./ink-outline";

/** A drop shadow, in world units throughout. */
export interface CanvasShadow {
  /** CSS colour of the shadow. */
  readonly colour: string;
  /** Horizontal offset in **world units**, like strokeWidth — not bitmap pixels. */
  readonly offsetX: number;
  /** Vertical offset in **world units**. */
  readonly offsetY: number;
  /** Blur radius in **world units**. */
  readonly blur: number;
}

/** How one shape is coloured. */
export interface CanvasStyle {
  /** CSS colour, or `null`/undefined for no fill. */
  readonly fill?: string | null;
  /** CSS colour, or `null`/undefined for no stroke. */
  readonly stroke?: string | null;
  /** Stroke width in **world units**. */
  readonly strokeWidth?: number;
  /** 0–1. */
  readonly opacity?: number;
  /** A dash pattern in world units. */
  readonly dash?: readonly number[];
  /**
   * A drop shadow, or `null`/undefined for none. The offset and blur are world units and
   * converted to bitmap coordinates on the way to the context, so a shadow does not change
   * size with the camera — the same rule the dash follows. A shadow paints outside the
   * shape's geometric box, so a host that turns one on folds the spill into `bounds`
   * (the painted extent must stay covered; see types.ts).
   */
  readonly shadow?: CanvasShadow | null;
}

/** What a text box needs beyond its box: the string and how to measure it. */
export interface CanvasTextStyle extends CanvasStyle {
  readonly text: string;
  readonly font?: string;
  readonly align?: CanvasTextAlign;
  readonly baseline?: CanvasTextBaseline;
}

/**
 * Measures a text run in world units.
 *
 * The host supplies this because text layout is a platform question — `ctx.measureText`
 * on a browser, a font measurer in a renderer without one, a fixture in a test. The kit
 * does not guess, and a caller that has no measurer still gets a drawn string; it just
 * cannot centre it.
 */
export type MeasureText = (text: string, font: string | undefined) => number;

const DEFAULT_FONT = "16px sans-serif";

/**
 * The width a style actually paints at: the one it names, or 1.
 *
 * One function, used by both the setter and the "is there a stroke at all" test — a style
 * with a broken width must agree with itself about whether it strokes, or a shape is
 * silently dropped because the predicate read `NaN` while the setter would have used 1.
 */
/**
 * The width a style paints at.
 *
 * Three answers, and they are different questions:
 *
 * - `undefined` or a broken value (`NaN`, `Infinity`) — the caller did not say. 1, the default
 *   pen. A broken width must not reach `lineWidth`: canvas *ignores* an assignment of NaN and
 *   keeps the previous element's width, so a shape would silently inherit it.
 * - `0` or negative — the caller said no width, which is no stroke. `hasStroke` already
 *   reports false for it; the value returned here is only used when a stroke happens, so it is
 *   1 to keep `lineWidth` valid for the fills that share the path.
 * - A positive number — that number.
 */
function strokeWidthOf(style: CanvasStyle): number {
  const width = style.strokeWidth;
  if (width === undefined || !Number.isFinite(width)) return 1;
  return width > 0 ? width : 1;
}

/**
 * The world→bitmap factor one transform axis carries.
 *
 * The platform rule this exists for: WHATWG (and MDN) define `shadowOffsetX`, `shadowOffsetY`
 * and `shadowBlur` in **bitmap** coordinates — they are *not* affected by the current
 * transform matrix, unlike everything else the helpers set. A world-unit shadow therefore has
 * to be converted explicitly, and the factor is read from the context itself rather than
 * passed in: the six draw helpers keep their signatures, and both the engine's own
 * backing-store ratio and any transform the host stacked on top are already in the matrix.
 * A missing `getTransform`, or a matrix whose scale is not a usable positive number, reads as
 * factor 1 — drawing a shadow at the wrong size beats throwing out of a paint pass.
 */
function shadowFactorOf(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * The per-axis world→bitmap factors of the context's transform, read at the moment of the call.
 *
 * Shared by the shadow and by the image filter's blur: both are world lengths that canvas measures in
 * bitmap pixels. The fallback is {@link shadowFactorOf}'s.
 */
function bitmapScaleOf(ctx: CanvasRenderingContext2D): { readonly x: number; readonly y: number } {
  const matrix = typeof ctx.getTransform === "function" ? ctx.getTransform() : undefined;
  if (matrix === undefined) return { x: 1, y: 1 };
  const x = Math.hypot(matrix.a, matrix.b ?? 0);
  const y = Math.hypot(matrix.c ?? 0, matrix.d);
  return { x: shadowFactorOf(x), y: shadowFactorOf(y) };
}

/** A shadow component that reaches the context must be finite: a broken one is 0, not NaN. Canvas ignores a NaN assignment and keeps the previous element's shadow — the same leak a NaN lineWidth would cause. */
function shadowComponentOf(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Sets the four `shadow*` fields, every call, for both answers.
 *
 * Canvas shadow state is persistent: writing it only when a shadow is wanted would leak the
 * last shadowed element's shadow onto every later element — the reason `globalAlpha` and the
 * dash are written unconditionally too. With no shadow the colour is `transparent` and the
 * offsets and blur 0, which draws nothing rather than clearing state someone above may rely on.
 */
function applyShadow(ctx: CanvasRenderingContext2D, style: CanvasStyle): void {
  const shadow = style.shadow;
  if (shadow === undefined || shadow === null) {
    ctx.shadowColor = "transparent";
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.shadowBlur = 0;
    return;
  }
  // Per-axis factors, because the engine's backing-store ratio is rounded per axis and can
  // differ by half a device pixel; the blur is one scalar and takes the average of the two.
  const { x: fx, y: fy } = bitmapScaleOf(ctx);
  ctx.shadowColor = shadow.colour;
  ctx.shadowOffsetX = shadowComponentOf(shadow.offsetX) * fx;
  ctx.shadowOffsetY = shadowComponentOf(shadow.offsetY) * fy;
  ctx.shadowBlur = shadowComponentOf(shadow.blur) * ((fx + fy) / 2);
}

/** Applies a style. Nothing to restore: the next draw sets what it needs. */
function applyStyle(ctx: CanvasRenderingContext2D, style: CanvasStyle): void {
  ctx.lineWidth = strokeWidthOf(style);
  ctx.fillStyle = style.fill ?? "transparent";
  // A stroke falls back to the fill colour: a caller that names only `fill` means "this shape,
  // in this colour", and drawing nothing because `stroke` was absent is the empty shape nobody
  // debugs twice. `drawLine` and `drawStroke` rely on this.
  ctx.strokeStyle = style.stroke ?? style.fill ?? "transparent";
  ctx.globalAlpha =
    style.opacity === undefined || !Number.isFinite(style.opacity)
      ? 1
      : Math.min(1, Math.max(0, style.opacity));
  if (style.dash === undefined || style.dash.length === 0) {
    ctx.setLineDash([]);
  } else {
    ctx.setLineDash(style.dash.map((length) => (Number.isFinite(length) && length > 0 ? length : 0)));
  }
  applyShadow(ctx, style);
}

/** Whether a style asks for a fill at all — a stroke-only shape must not fill. */
function hasFill(style: CanvasStyle): boolean {
  return style.fill !== undefined && style.fill !== null;
}

/**
 * Whether a style asks for a stroke at all.
 *
 * The caller's declared width, not the sanitised one: a style with `strokeWidth: 0` says "no
 * stroke", and `strokeWidthOf` would answer 1 for it (because `lineWidth` must never be 0).
 * Reading the raw value is what keeps those two questions apart.
 */
/**
 * Whether a style asks for a stroke outline.
 *
 * A shape with an interior asks for one explicitly: `stroke` set, and a width that is not zero.
 * The fill-only case is *not* a stroke — a rectangle with `fill` alone is a filled rectangle,
 * not a filled rectangle with a border in the same colour.
 */
function hasStroke(style: CanvasStyle): boolean {
  if (style.stroke === undefined || style.stroke === null) return false;
  const width = style.strokeWidth;
  if (width === undefined || !Number.isFinite(width)) return true;
  return width > 0;
}

/**
 * The colour an outline paints in, for the shapes that have no interior.
 *
 * A line and a pen stroke are drawn with `stroke`, falling back to `fill`: a caller that names
 * only a fill means "this path, in this colour", and a path has nothing to fill. Shapes with an
 * interior use {@link hasStroke} instead, because for them a fill alone means no border.
 */
function outlineColour(style: CanvasStyle): string | null {
  return style.stroke ?? style.fill ?? null;
}

/** Whether a path — a line or a pen stroke — should be painted at all. */
function hasOutline(style: CanvasStyle): boolean {
  if (outlineColour(style) === null) return false;
  const width = style.strokeWidth;
  if (width === undefined || !Number.isFinite(width)) return true;
  return width > 0;
}

/**
 * The corner radius a rect paints with: the requested one, clamped to half its shorter side.
 *
 * NaN is a square corner. `Math.min` would carry it through as NaN, and whether a platform then
 * draws the rect at all is the platform's choice, so the answer is fixed here. An infinite radius
 * is the largest the rect allows, and a negative one is none.
 */
function cornerRadiusOf(radius: number, rect: { readonly width: number; readonly height: number }): number {
  if (Number.isNaN(radius)) return 0;
  return Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2));
}

/** Draws a rectangle in world units. `rect` is its box, not a centre. */
export function drawRect(ctx: CanvasRenderingContext2D, rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }, style: CanvasStyle): void {
  applyStyle(ctx, style);
  if (hasFill(style)) ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  if (hasStroke(style)) ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
}

/** Draws a rounded rectangle, with the radius in world units. */
export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  radius: number,
  style: CanvasStyle,
): void {
  // A radius larger than half the shorter side is clamped, because the browsers disagree
  // about what an impossible radius means and one of them draws nothing.
  const limit = cornerRadiusOf(radius, rect);
  applyStyle(ctx, style);
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.width, rect.height, limit);
  if (hasFill(style)) ctx.fill();
  if (hasStroke(style)) ctx.stroke();
}

/** Draws an ellipse inscribed in `rect`, in world units. */
export function drawEllipse(
  ctx: CanvasRenderingContext2D,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  style: CanvasStyle,
): void {
  applyStyle(ctx, style);
  ctx.beginPath();
  ctx.ellipse(
    rect.x + rect.width / 2,
    rect.y + rect.height / 2,
    Math.abs(rect.width / 2),
    Math.abs(rect.height / 2),
    0,
    0,
    Math.PI * 2,
  );
  if (hasFill(style)) ctx.fill();
  if (hasStroke(style)) ctx.stroke();
}

/** Draws a straight line between two world points. */
export function drawLine(
  ctx: CanvasRenderingContext2D,
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  style: CanvasStyle,
): void {
  applyStyle(ctx, style);
  // A line has no interior, so it strokes rather than fills — but a caller that says
  // `strokeWidth: 0` is saying "no stroke", and drawing it anyway ignores them.
  if (!hasOutline(style)) return;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

/**
 * Draws a connector's route and its arrowheads, in world units.
 *
 * `points` is what {@link connectorRoute} returned for the two endpoint boxes. A caller that got
 * `undefined` has nothing to draw and should not call this. The route is stroked, then each arrowhead
 * is filled in the same colour, which is the stroke colour falling back to the fill colour as a path
 * does.
 *
 * `style.strokeWidth` must be the connector's own stroke width. Arrowheads are sized from it, and
 * the stored bounds were computed from that same number, so a different value here would paint
 * outside the box the engine culls by.
 */
export function drawConnector(
  ctx: CanvasRenderingContext2D,
  points: readonly Point[],
  arrow: ConnectorArrow,
  style: CanvasStyle,
): void {
  applyStyle(ctx, style);
  if (!hasOutline(style) || points.length < 2) return;
  const first = points[0];
  if (first === undefined) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    if (point !== undefined) ctx.lineTo(point.x, point.y);
  }
  ctx.stroke();

  const triangles = arrowTriangles(points, arrow, strokeWidthOf(style));
  if (triangles.length === 0) return;
  ctx.fillStyle = outlineColour(style) ?? "transparent";
  for (const [tip, left, right] of triangles) {
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fill();
  }
}

/** The colours of a connector label: its background, its text and the background's outline. */
export interface ConnectorLabelStyle {
  readonly background: string;
  readonly text: string;
  readonly border?: string | undefined;
  readonly opacity?: number | undefined;
}

/**
 * Draws a connector's label: a filled background over `box`, then the text centred in it, clipped to it.
 *
 * `box` is what {@link connectorLabelBox} returned for the same route and text, so the paint stays
 * inside the connector's bounds. The text is drawn at {@link CONNECTOR_LABEL_FONT_SIZE} world units.
 */
export function drawConnectorLabel(ctx: CanvasRenderingContext2D, box: Rect, text: string, style: ConnectorLabelStyle): void {
  ctx.save();
  try {
    if (style.opacity !== undefined) ctx.globalAlpha = Math.min(1, Math.max(0, style.opacity));
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.fillStyle = style.background;
    ctx.fill();
    ctx.clip();
    if (style.border !== undefined) {
      // Inset by half the line, so the outline stays inside the box.
      ctx.lineWidth = 1;
      ctx.strokeStyle = style.border;
      ctx.strokeRect(box.x + 0.5, box.y + 0.5, Math.max(0, box.width - 1), Math.max(0, box.height - 1));
    }
    ctx.fillStyle = style.text;
    ctx.font = `${CONNECTOR_LABEL_FONT_SIZE}px ${TEXT_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, box.x + box.width / 2, box.y + box.height / 2);
  } finally {
    ctx.restore();
  }
}

/**
 * Draws one line of text in world units.
 *
 * The `measure` callback is optional: with it the run is centred or right-aligned inside
 * `rect`, without it the alignment is left. A caller that needs the run's own width back
 * can measure separately; this function is about painting.
 */
export function drawText(
  ctx: CanvasRenderingContext2D,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  style: CanvasTextStyle,
  measure?: MeasureText,
): void {
  applyStyle(ctx, style);
  const font = style.font ?? DEFAULT_FONT;
  ctx.font = font;
  ctx.textBaseline = style.baseline ?? "middle";
  const align = style.align ?? "left";

  // Alignment is done one way, not two. Without a measurer the canvas aligns the run itself
  // (`textAlign`), because the caller cannot supply the width it would need. With one, the x is
  // computed here and `textAlign` is reset to left — setting both centres the run twice, which
  // is the bug this branch replaced.
  let x = rect.x;
  if (measure !== undefined && align !== "left") {
    const width = measure(style.text, style.font);
    x = align === "center" ? rect.x + (rect.width - width) / 2 : rect.x + rect.width - width;
    ctx.textAlign = "left";
  } else {
    ctx.textAlign = align;
  }
  const y = rect.y + rect.height / 2;

  if (hasFill(style)) ctx.fillText(style.text, x, y);
  if (hasStroke(style)) ctx.strokeText(style.text, x, y);
}

/** The font size of a text block, in world units. */
export const TEXT_FONT_SIZE = 14;

/**
 * The distance from one line of a text block to the next, as a multiple of the font size.
 *
 * A multiple rather than a length so the drawn lines and the editor's textarea agree at every size:
 * the editor sets `line-height` to this same number, and a block of N lines is N × size × this tall.
 */
export const TEXT_LINE_HEIGHT = 1.2;

/** The font family of a text block, and of the editor's textarea, which must match it. */
export const TEXT_FONT_FAMILY = "ui-sans-serif, system-ui, sans-serif";

/** How {@link layoutText} sizes its lines. Every field defaults to the text block's own value. */
export interface TextLayoutOptions {
  /** The CSS font the measure is asked about. Defaults to the text block's font. */
  readonly font?: string;
  /** The font size in world units. Defaults to {@link TEXT_FONT_SIZE}. */
  readonly fontSize?: number;
  /** The line pitch as a multiple of the font size. Defaults to {@link TEXT_LINE_HEIGHT}. */
  readonly lineHeight?: number;
}

/** One line of laid-out text, positioned from the block's top-left corner in world units. */
export interface TextLine {
  readonly text: string;
  /** Offset from the block's left edge; the layout is left-aligned, so always 0. */
  readonly x: number;
  /** Offset from the block's top edge to the line's top. */
  readonly y: number;
}

/**
 * Greedy word wrap: the lines `text` takes to fit `width`, by the host's measure, with their offsets.
 *
 * Paragraphs break at newlines. Within one, a line takes words while the next one still fits, and a
 * new line starts when it would not. A single word wider than the box gets a line of its own and is
 * clipped by the caller, not broken mid-word, so the wrap is the same for any measure.
 *
 * Pure: the measure is the only thing called, so every target that paints a text block (a bitmap, an
 * SVG, a test) breaks the same string into the same lines.
 */
const CJK_SEGMENT = /[\u3000-\u9fff\uf900-\ufaff\uac00-\ud7af\uff00-\uffef]/;

function splitWordAtoms(word: string): string[] {
  if (!CJK_SEGMENT.test(word)) return [word];
  const atoms: string[] = [];
  let buffer = "";
  for (const ch of word) {
    if (CJK_SEGMENT.test(ch)) {
      if (buffer !== "") {
        atoms.push(buffer);
        buffer = "";
      }
      atoms.push(ch);
    } else {
      buffer += ch;
    }
  }
  if (buffer !== "") atoms.push(buffer);
  return atoms;
}

export function layoutText(text: string, width: number, measure: MeasureText, options: TextLayoutOptions = {}): TextLine[] {
  const fontSize = options.fontSize ?? TEXT_FONT_SIZE;
  const lineHeight = options.lineHeight ?? TEXT_LINE_HEIGHT;
  const font = options.font ?? `${fontSize}px ${TEXT_FONT_FAMILY}`;
  const words: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      if (line === "" && !CJK_SEGMENT.test(word)) {
        line = word;
        continue;
      }
      const candidate = line === "" ? word : `${line} ${word}`;
      if (line !== "" && measure(candidate, font) > width) {
        words.push(line);
        line = "";
      }
      if (!CJK_SEGMENT.test(word)) {
        line = line === "" ? word : `${line} ${word}`;
        continue;
      }
      const prefix = line === "" ? "" : `${line} `;
      if (line === "" && measure(word, font) <= width) {
        line = word;
        continue;
      }
      line = prefix;
      for (const atom of splitWordAtoms(word)) {
        const joined = `${line}${atom}`;
        if (line !== "" && line !== prefix && measure(joined, font) > width) {
          words.push(line.trimEnd());
          line = atom;
        } else {
          line = joined;
        }
      }
    }
    words.push(line);
  }
  return words.map((line, index) => ({ text: line, x: 0, y: index * fontSize * lineHeight }));
}

/**
 * Draws a block of wrapped text, top-left aligned, clipped to `rect`.
 *
 * The text takes the style's fill colour, or its stroke colour when it has no fill. A style with
 * neither draws nothing. The clip and the context state are saved and restored around the whole block,
 * so a block never leaks its font or its clip into the next element.
 */
export function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  text: string,
  style: CanvasStyle,
  measure: MeasureText,
): void {
  const colour = style.fill ?? style.stroke;
  if (colour === undefined || colour === null || text === "") return;
  const font = `${TEXT_FONT_SIZE}px ${TEXT_FONT_FAMILY}`;
  ctx.save();
  try {
    applyStyle(ctx, style);
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    ctx.font = font;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = colour;
    for (const line of layoutText(text, rect.width, measure, { font })) {
      ctx.fillText(line.text, rect.x + line.x, rect.y + line.y);
    }
  } finally {
    ctx.restore();
  }
}

/** One point of an ink stroke, in world units. */
export interface InkPoint {
  readonly x: number;
  readonly y: number;
  /**
   * How hard the pen pressed, 0..1, with 0.5 the nominal width. Absent on a stroke of one width: a
   * stroke whose points carry it is drawn as a filled outline (see {@link strokeOutline}).
   */
  readonly pressure?: number;
}

/** How a stroke is painted. */
export interface InkStyle extends CanvasStyle {
  /** Line cap for the stroke's ends; rounded is what a pen looks like. Ignored by an outline. */
  readonly cap?: CanvasLineCap;
  /** Line join between segments. Ignored by an outline. */
  readonly join?: CanvasLineJoin;
  /**
   * Fill the stroke's variable-width outline instead of stroking its centre line. `true` takes the
   * outline defaults; an object tunes them. The width is `strokeWidth` at pressure 0.5. Pass the same
   * value to {@link strokeBounds} and {@link placedGeometry}, or the box will not match the paint.
   */
  readonly outline?: boolean | InkOutline;
}

/** The outline options a width and an `outline` argument stand for, or `undefined` for no outline. */
function outlineOptionsOf(outline: boolean | InkOutline | undefined, width: number): StrokeOutlineOptions | undefined {
  if (outline === undefined || outline === false) return undefined;
  return outline === true ? { size: width } : { ...outline, size: width };
}

/**
 * Draws a decoded ink stroke.
 *
 * Points are world units and come from {@link decodeStroke} or the host's own store; the
 * function is synchronous and knows nothing about assets. That is the split the design
 * settled on: fetching and decoding is asynchronous and storage-shaped, so it happens in
 * the adapter, and by the time `draw` runs the points are on the element.
 *
 * A stroke of one point is a dot: a zero-length path draws nothing with a round cap, so
 * it is filled as a circle of the stroke's own radius instead. Getting this wrong makes
 * the first dot of every pen stroke vanish, which reads as a dropped pointer sample.
 *
 * With `style.outline` the stroke is the filled polygon {@link strokeOutline} builds from the
 * points and their pressure, in the stroke colour, so its width follows the pen. A tap is a
 * filled circle there too, of the radius its pressure gives.
 */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  points: readonly InkPoint[],
  style: InkStyle,
): void {
  if (points.length === 0) return;
  applyStyle(ctx, style);
  if (!hasOutline(style)) return;
  ctx.lineCap = style.cap ?? "round";
  ctx.lineJoin = style.join ?? "round";

  const first = points[0];
  if (first === undefined) return;

  const outline = outlineOptionsOf(style.outline, strokeWidthOf(style));
  if (outline !== undefined) {
    // The outline is a closed polygon of straight edges, filled as it is: its vertices' box is the
    // painted box, which is what strokeBounds returns for the same arguments.
    const polygon = strokeOutline(points, outline);
    const [start, ...rest] = polygon;
    if (start === undefined) return;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    for (const vertex of rest) ctx.lineTo(vertex.x, vertex.y);
    // `fill` closes the subpath itself.
    ctx.fillStyle = outlineColour(style) ?? "transparent";
    ctx.fill();
    return;
  }

  if (points.length === 1) {
    // The same width rule as every other shape: a broken width is 1, not NaN — a NaN radius
    // makes `ellipse` draw nothing, so the first dot of a stroke would silently vanish.
    const radius = strokeWidthOf(style) / 2;
    ctx.beginPath();
    ctx.ellipse(first.x, first.y, radius, radius, 0, 0, Math.PI * 2);
    ctx.fillStyle = style.stroke ?? style.fill ?? "transparent";
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  // A quadratic through each pair's midpoint: the classic smooth-through-the-samples
  // curve. A polyline would show a corner at every sample, which is the difference
  // between a stroke that looks drawn and one that looks sampled.
  for (let index = 1; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    if (current === undefined || next === undefined) continue;
    ctx.quadraticCurveTo(current.x, current.y, (current.x + next.x) / 2, (current.y + next.y) / 2);
  }
  const last = points[points.length - 1];
  if (last !== undefined) ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

/**
 * How an image fills its rect.
 *
 * `stretch` fills the rect whatever the image's aspect, so a picture is distorted to fit. `contain`
 * keeps the aspect and centres the picture in the rect, leaving bands on the short axis.
 */
export type ImageFit = "stretch" | "contain";

/**
 * A sub-rectangle of the source to draw, as fractions of its intrinsic size.
 *
 * Each field is 0–1 relative to the source, not pixels: the source's pixel size can change (a decoded
 * bitmap is replaced, a video frame changes size), and a crop stored in pixels would then read the wrong
 * part. A value past an edge is clamped to it, so a crop that runs off the source keeps what is inside.
 */
export interface CanvasImageCrop {
  /** Left edge, 0 at the source's left. */
  readonly x: number;
  /** Top edge, 0 at the source's top. */
  readonly y: number;
  /** Width, as a fraction of the source's width. */
  readonly width: number;
  /** Height, as a fraction of the source's height. */
  readonly height: number;
}

/**
 * A shape the picture is clipped to, inside the rect it is drawn into.
 *
 * Two shapes only, a product decision: an ellipse inscribed in the rect, or a rounded rectangle whose
 * radius follows the rule of {@link drawRoundedRect}. Data rather than a `Path2D`, so a style can be
 * stored and sent.
 */
export type CanvasImageMask = { readonly shape: "ellipse" } | { readonly shape: "rounded-rect"; readonly radius: number };

/**
 * The CSS filter functions a picture may be drawn through, as numbers.
 *
 * Numbers rather than a CSS string, so no CSS can reach the context. `blur` is in world units and is
 * converted to bitmap pixels as a shadow's blur is. A blur paints outside the picture's geometric box,
 * as a shadow does, so a host that turns one on folds the radius into the element's `bounds` (the
 * painted extent must stay covered; see types.ts) — the same rule {@link CanvasStyle.shadow} states.
 * `brightness`, `contrast` and `saturate` run 0–10; `grayscale`, `sepia` and `invert` run 0–1; a value
 * outside its range is clamped, and a non-finite value is dropped. `hueRotate` is in degrees.
 */
export interface CanvasImageFilter {
  readonly blur?: number | undefined;
  readonly brightness?: number | undefined;
  readonly contrast?: number | undefined;
  readonly saturate?: number | undefined;
  readonly grayscale?: number | undefined;
  readonly sepia?: number | undefined;
  readonly invert?: number | undefined;
  readonly hueRotate?: number | undefined;
}

/**
 * How one image is painted.
 *
 * Deliberately not a {@link CanvasStyle}: an image has no interior to fill and no outline to stroke,
 * and a style that carried `fill` or `stroke` would suggest the picture is coloured or outlined. Only
 * the opacity, the shadow, and the crop, mask and filter below apply, through the same path the shapes
 * use; the other style fields are not read.
 */
export interface CanvasImageStyle {
  /** How the image fills the rect. `stretch` by default. */
  readonly fit?: ImageFit;
  /** 0–1, as for {@link CanvasStyle.opacity}. */
  readonly opacity?: number;
  /** A drop shadow, as for {@link CanvasStyle.shadow}. */
  readonly shadow?: CanvasShadow | null;
  /** The part of the source to draw, or `null`/undefined for the whole picture. */
  readonly crop?: CanvasImageCrop | null | undefined;
  /** A shape the picture is clipped to, or `null`/undefined for no clip. */
  readonly mask?: CanvasImageMask | null | undefined;
  /** Filters the picture is drawn through, or `null`/undefined for none. */
  readonly filter?: CanvasImageFilter | null | undefined;
}

/** The pixel size an image source is stored at. */
interface IntrinsicSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The intrinsic size of an image source, or `undefined` when there is none to read.
 *
 * Each platform type names its size differently, so the first pair present is the one read: an
 * image's decoded pixels (its natural size, not its layout box), a video's frame, a video frame's
 * display size, and for bitmaps and canvases their own width and height. An SVG image's `width` is an
 * SVGAnimatedLength object rather than a number, so it reads as unknown with no special case. A value
 * that is not a positive finite number is unknown too, which is what a not-yet-loaded source reports.
 */
export function intrinsicSizeOf(source: CanvasImageSource): IntrinsicSize | undefined {
  const probe = source as unknown as Partial<Record<string, unknown>>;
  let width: unknown;
  let height: unknown;
  if ("naturalWidth" in probe) {
    width = probe.naturalWidth;
    height = probe.naturalHeight;
  } else if ("videoWidth" in probe) {
    width = probe.videoWidth;
    height = probe.videoHeight;
  } else if ("displayWidth" in probe) {
    width = probe.displayWidth;
    height = probe.displayHeight;
  } else {
    width = probe.width;
    height = probe.height;
  }
  if (typeof width !== "number" || typeof height !== "number") return undefined;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return undefined;
  return { width, height };
}

/** Clamps a number into `[low, high]`. Callers have already rejected non-finite input. */
function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** The value when it is a finite number, `undefined` otherwise: a filter field that cannot reach the string. */
function finiteOf(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) ? value : undefined;
}

/** A finite filter value clamped to its function's range, or `undefined` when it is not finite. */
function boundedOf(value: number | undefined, low: number, high: number): number | undefined {
  const finite = finiteOf(value);
  return finite === undefined ? undefined : clamp(finite, low, high);
}

/** A rectangle inside the source, in the source's own pixels. */
interface SourceRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The source pixels a crop reads, or `undefined` when the whole source is drawn.
 *
 * The crop is normalised, so it is turned into pixels here, against the size the source has now: a
 * bitmap or a video frame can change size between two draws. Each edge is clamped to the source on its
 * own, so a crop that runs off the source keeps the part inside. A non-finite field, an empty crop, or a
 * source of unknown size is no crop at all.
 */
function cropRegionOf(size: IntrinsicSize | undefined, crop: CanvasImageCrop | null | undefined): SourceRegion | undefined {
  if (size === undefined || crop === undefined || crop === null) return undefined;
  if (!Number.isFinite(crop.x) || !Number.isFinite(crop.y) || !Number.isFinite(crop.width) || !Number.isFinite(crop.height)) {
    return undefined;
  }
  const left = clamp(crop.x, 0, 1);
  const top = clamp(crop.y, 0, 1);
  const fractionWidth = clamp(crop.x + crop.width, 0, 1) - left;
  const fractionHeight = clamp(crop.y + crop.height, 0, 1) - top;
  if (!(fractionWidth > 0) || !(fractionHeight > 0)) return undefined;
  const sx = clamp(left * size.width, 0, size.width);
  const sy = clamp(top * size.height, 0, size.height);
  // The product can round past the source's edge by a fraction of a pixel, so the width is also
  // limited to what is left of the source from `sx`. Without that limit the region can read outside it.
  const sw = Math.min(fractionWidth * size.width, size.width - sx);
  const sh = Math.min(fractionHeight * size.height, size.height - sy);
  if (!(sw > 0) || !(sh > 0)) return undefined;
  return { x: sx, y: sy, width: sw, height: sh };
}

/**
 * The CSS for an image filter, built from the eight functions below and nothing else.
 *
 * `ctx.filter` takes a string, so this is the one place a filter becomes text. Every value is a number that
 * passed {@link Number.isFinite} and was clamped to its function's range, and the function names are
 * literals here: no caller text reaches the string. `blurScale` converts the world-unit blur to bitmap
 * pixels, the same conversion a shadow gets. No filter is `none`, which is what has to be written, since
 * canvas keeps the last value it was given when it is handed a string it does not accept.
 */
function filterCss(filter: CanvasImageFilter | null | undefined, blurScale: number): string {
  if (filter === undefined || filter === null) return "none";
  const parts: string[] = [];
  const blur = finiteOf(filter.blur);
  if (blur !== undefined) {
    const pixels = clamp(blur, 0, Number.POSITIVE_INFINITY) * blurScale;
    if (Number.isFinite(pixels)) parts.push(`blur(${pixels}px)`);
  }
  const brightness = boundedOf(filter.brightness, 0, 10);
  if (brightness !== undefined) parts.push(`brightness(${brightness})`);
  const contrast = boundedOf(filter.contrast, 0, 10);
  if (contrast !== undefined) parts.push(`contrast(${contrast})`);
  const saturate = boundedOf(filter.saturate, 0, 10);
  if (saturate !== undefined) parts.push(`saturate(${saturate})`);
  const grayscale = boundedOf(filter.grayscale, 0, 1);
  if (grayscale !== undefined) parts.push(`grayscale(${grayscale})`);
  const sepia = boundedOf(filter.sepia, 0, 1);
  if (sepia !== undefined) parts.push(`sepia(${sepia})`);
  const invert = boundedOf(filter.invert, 0, 1);
  if (invert !== undefined) parts.push(`invert(${invert})`);
  const hueRotate = finiteOf(filter.hueRotate);
  if (hueRotate !== undefined) parts.push(`hue-rotate(${hueRotate}deg)`);
  return parts.length === 0 ? "none" : parts.join(" ");
}

/**
 * Clips the context to a mask, when one is asked for. The caller saved the context first.
 *
 * Both shapes lie inside `rect`, so the clip can only narrow what the picture paints. An absent mask
 * clips nothing, and so does a shape this code does not know: a JavaScript caller that passes one gets
 * the picture unmasked rather than an exception in the middle of a paint pass.
 */
function clipToMask(ctx: CanvasRenderingContext2D, rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }, mask: CanvasImageMask | null | undefined): void {
  if (mask === undefined || mask === null) return;
  if (mask.shape === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(rect.x + rect.width / 2, rect.y + rect.height / 2, rect.width / 2, rect.height / 2, 0, 0, Math.PI * 2);
    ctx.clip();
  } else if (mask.shape === "rounded-rect") {
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.width, rect.height, cornerRadiusOf(mask.radius, rect));
    ctx.clip();
  }
}

/**
 * Draws an image source into a rect, in world units.
 *
 * This is a pure paint: it neither loads nor caches. The source must already be decoded, and the
 * host keeps the decoded `ImageBitmap` (see `loadImageBitmap`). Any `CanvasImageSource` is accepted,
 * because the platform union is the one a context draws from.
 *
 * `fit` decides the rect the picture lands in. `stretch` (the default) draws it into `rect` as given.
 * `contain` takes the source's intrinsic size, scales it uniformly until it just fits, and centres it,
 * so it never leaves `rect`. A source with no readable intrinsic size is stretched instead.
 *
 * `crop` takes a normalised part of the source first, and `fit` then fits that part. The fractions are
 * read against the source's size at this call, so a source that changes size keeps the same part. A crop
 * with a non-finite field, no area, or an unknown source size is no crop: the whole picture is drawn, with
 * `fit` as usual.
 *
 * `mask` clips the picture to an ellipse inscribed in `rect`, or to a rounded rect the size of `rect`.
 * The clip lives only inside this call, so the next element is not clipped. How a shadow meets that clip
 * is the platform's, which this code does not check; a host that shadows a masked picture folds the
 * spill into `bounds` as for any shadow.
 *
 * `filter` draws the picture through CSS filter functions given as numbers, see {@link CanvasImageFilter}.
 * It is written on every call, `none` when there is none, and restored when the call returns. A blur
 * filter paints a halo around the picture's box, outside `bounds`, so a host that enables one folds the
 * blur radius into the element's bounds — the same spill rule a shadow states above.
 *
 * Video. The engine repaints only when the document changes, or when the camera or the surface does; it
 * runs no frame loop. A video frame is not a document change, so a playing video needs the host to call
 * `engine.invalidateRect(bounds)` and then `engine.paint()` on each frame it wants to show, from its own
 * `requestAnimationFrame` or `requestVideoFrameCallback`. Calls stop when the video is paused or hidden,
 * and the picture then stays on its last frame. The size is read on every call, so a video that is not
 * ready yet (`videoWidth` 0) is drawn stretched, and a new frame size is used from the next call on.
 *
 * Smoothing is written on every call, from this source's own size and not from the last call's state,
 * for the same reason the shadow is: canvas state leaks into the elements after. `high` quality is
 * used only when the picture is drawn larger than it is stored; a downscale, an equal size, an unknown
 * size and a zero size all get `low`. That rule is not a claim about what the device can do; it is the
 * choice the function makes.
 *
 * A rect with a non-finite field, or with a width or height of zero or less, returns before the context
 * is touched: no state is written and `drawImage` is not called. A zero-size source is drawn as
 * stretch, which the platform treats as a no-op, so the canvas is left as it was.
 *
 * Exceptions come from the platform, and this function does not catch them. Per the HTML standard, a
 * broken `HTMLImageElement` (one that failed to load) throws `InvalidStateError`, while an incomplete one
 * (still loading) draws nothing and throws nothing. The host never passes either, because it draws only
 * the `ImageBitmap`s it decoded.
 *
 * Export needs no separate path. `renderToBitmap` calls the same host draw as a frame does, so a source
 * the host has decoded paints into the export, and one it has not paints the host's placeholder.
 */
export function drawImage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  style?: CanvasImageStyle,
): void {
  // Checked before the context is touched: a non-finite or empty rect has nothing to paint, and the
  // state writes below would leak into the next element for no visible result.
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return;
  }

  const size = intrinsicSizeOf(source);
  // The crop is read against the size now, and what is drawn is that part of the source; with no crop,
  // the whole source. Everything below that asks about the picture's size asks about this.
  const region = cropRegionOf(size, style?.crop);
  const drawn = region ?? size;
  let x = rect.x;
  let y = rect.y;
  let width = rect.width;
  let height = rect.height;
  if (style?.fit === "contain" && drawn !== undefined) {
    const scale = Math.min(rect.width / drawn.width, rect.height / drawn.height);
    const fittedWidth = drawn.width * scale;
    const fittedHeight = drawn.height * scale;
    const fittedX = rect.x + (rect.width - fittedWidth) / 2;
    const fittedY = rect.y + (rect.height - fittedHeight) / 2;
    // A part so small that the division overflows keeps the rect it was given, stretched into it.
    // That is still inside `rect`, and it is the same answer a source of unknown size gets.
    if (
      Number.isFinite(scale) &&
      Number.isFinite(fittedWidth) &&
      Number.isFinite(fittedHeight) &&
      Number.isFinite(fittedX) &&
      Number.isFinite(fittedY)
    ) {
      x = fittedX;
      y = fittedY;
      width = fittedWidth;
      height = fittedHeight;
    }
  }

  // Every state write below sits inside this save, and the restore runs on the way out even when the
  // platform throws. Canvas state is shared by everything drawn after, so the clip, the filter, the
  // opacity and the shadow must all end where they began.
  ctx.save();
  try {
    clipToMask(ctx, rect, style?.mask);
    // The filter is written before the style, and on every call: canvas keeps the last value it was given,
    // so a missing write would leave this picture's filter on the next element.
    if ("filter" in ctx) {
      const scale = bitmapScaleOf(ctx);
      ctx.filter = filterCss(style?.filter, (scale.x + scale.y) / 2);
    }
    // The shapes' own opacity and shadow path, given only those two fields: a stale fill, stroke or
    // dash from the shape before must not reach a picture, and an image has none of its own.
    applyStyle(ctx, {
      ...(style?.opacity === undefined ? {} : { opacity: style.opacity }),
      ...(style?.shadow === undefined ? {} : { shadow: style.shadow }),
    });
    ctx.imageSmoothingEnabled = true;
    const enlarged = drawn !== undefined && (width > drawn.width || height > drawn.height);
    ctx.imageSmoothingQuality = enlarged ? "high" : "low";
    if (region === undefined) {
      ctx.drawImage(source, x, y, width, height);
    } else {
      ctx.drawImage(source, region.x, region.y, region.width, region.height, x, y, width, height);
    }
  } finally {
    ctx.restore();
  }
}

/**
 * The precision an encoded stroke keeps: 1/64 of a world unit.
 *
 * Fixed rather than adaptive because two replicas must decode the same stroke to the same
 * points, and an adaptive step would depend on the stroke's extent. 1/64 is finer than a
 * screen pixel at any zoom a person uses to draw, and coarser than any hand tremor.
 */
export const INK_PRECISION = 64;

/**
 * Encodes a stroke to bytes: quantised to {@link INK_PRECISION}, delta-coded, varint.
 *
 * Measured on a 200-point stroke: 693 bytes, 3.5 per point, against 3,553 as JSON. The
 * ratio matters because the bytes become an asset whose *charged* document mass is what
 * limits a board — `jsonMass` charges 96 per array element, and a point as `[x, y]` is
 * three nodes, so points in a document cost 225× what a reference does.
 *
 * Zig-zag on the deltas because a stroke moves a little between samples: without it, a
 * negative delta would take the full width of the varint instead of one byte.
 *
 * Two layouts. A stroke whose pressure does not vary ({@link pressureVaries}) is the plain
 * layout above, byte for byte what this encoder wrote before pressure existed, and decodes
 * without pressure. A stroke whose pressure varies starts with a three-byte header (a mark no
 * plain stroke starts with, then a version) and stores a pressure delta in
 * {@link INK_PRESSURE_PRECISION} steps after each point's coordinates. Measured on the same
 * 200-point stroke with a varying pressure: 897 bytes against 693 without, so pressure costs
 * the header and about one byte per point.
 */
export function encodeStroke(points: readonly InkPoint[]): Uint8Array {
  const bytes: number[] = [];
  const withPressure = pressureVaries(points);
  if (withPressure) bytes.push(...INK_VERSION_MARK, INK_VERSION_PRESSURE);
  const push = (value: number): void => {
    // Zig-zag: 0, -1, 1, -2, 2 … so small negatives stay one byte.
    let remaining = value < 0 ? -value * 2 - 1 : value * 2;
    while (remaining >= 0x80) {
      bytes.push((remaining % 0x80) | 0x80);
      // `Math.floor(x / 128)`, not `>>>`: a shift converts to uint32 and silently drops the
      // high bits of a delta past 2^32, which at this precision is 2^26 world units — a canvas
      // big enough to reach it, and the corruption is invisible until the stroke is drawn.
      remaining = Math.floor(remaining / 0x80);
    }
    bytes.push(remaining);
  };

  let previousX = 0;
  let previousY = 0;
  let previousPressure = 0;
  for (const point of points) {
    // A non-finite sample is skipped rather than encoded: `Math.round(NaN)` is NaN, and every
    // delta after it would be NaN - previousX — which encodes as 0 and pins the rest of the
    // stroke to the axis. One bad sample from a camera with scale 0 would otherwise flatten a
    // whole stroke, silently.
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const x = Math.round(point.x * INK_PRECISION);
    const y = Math.round(point.y * INK_PRECISION);
    push(x - previousX);
    push(y - previousY);
    previousX = x;
    previousY = y;
    if (withPressure) {
      const pressure = quantisedPressure(point);
      push(pressure - previousPressure);
      previousPressure = pressure;
    }
  }
  return Uint8Array.from(bytes);
}

/**
 * The steps a stored pressure keeps: 0..255. Finer than any width difference a person can see at the
 * widths a pen paints, and a slow change between samples is a delta of a few steps, one byte.
 */
export const INK_PRESSURE_PRECISION = 255;

/**
 * The two bytes a versioned stroke starts with: a varint 0 written in two groups. The plain format's
 * encoder writes every varint in its fewest groups, so a plain stroke never starts with them, and a
 * stroke that does is read by the version byte after them.
 */
const INK_VERSION_MARK = [0x80, 0x00] as const;

/** The version byte for points that carry a pressure delta after their coordinate deltas. */
const INK_VERSION_PRESSURE = 1;

/** A sample's pressure in stored steps. A sample without one is stored at the nominal pressure. */
function quantisedPressure(point: InkPoint): number {
  return Math.round(pressureOf(point) * INK_PRESSURE_PRECISION);
}

/**
 * Whether a stroke's pressure is worth storing: its finite samples carry pressure, and it is not the
 * same stored step on every one of them. A stroke of one pressure is a stroke of one width, which the
 * plain format already says, so it is written without the bytes.
 */
export function pressureVaries(points: readonly InkPoint[]): boolean {
  let seen: number | undefined;
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const step = quantisedPressure(point);
    if (seen === undefined) seen = step;
    // Two different steps mean at least one sample carries a pressure that is not the nominal one.
    else if (step !== seen) return true;
  }
  return false;
}

/**
 * Decodes what {@link encodeStroke} wrote.
 *
 * A truncated stream decodes to the points it fully contains rather than throwing: an
 * asset can be cut off by a failed upload, and a stroke that draws most of itself beats a
 * canvas that fails to paint because one asset is short. Trailing bits that do not form a
 * coordinate pair are dropped.
 *
 * Both layouts read here: a plain stroke decodes to points without pressure, exactly as it did
 * before pressure existed, and a versioned one to points that carry it. A version this decoder
 * does not know decodes to no points.
 */
export function decodeStroke(bytes: Uint8Array): readonly InkPoint[] {
  const points: InkPoint[] = [];
  let index = 0;
  let x = 0;
  let y = 0;
  let pressure = 0;
  let withPressure = false;
  if (bytes[0] === INK_VERSION_MARK[0] && bytes[1] === INK_VERSION_MARK[1]) {
    // A version this decoder does not know, or a mark cut off before its version, is no points:
    // guessing at a layout would draw garbage.
    if (bytes[2] !== INK_VERSION_PRESSURE) return points;
    withPressure = true;
    index = 3;
  }

  const read = (): number | undefined => {
    let result = 0;
    let scale = 1;
    let groups = 0;
    while (index < bytes.length) {
      const byte = bytes[index];
      index += 1;
      if (byte === undefined) return undefined;
      // Multiplication, not `<<`: a shift is 32-bit, so a group past the fourth lands in the
      // sign bit and a delta of 2^24 decodes as a negative number. `2^24` world units is
      // 262,144 at this precision — reachable, and the corruption is silent.
      result += (byte & 0x7f) * scale;
      groups += 1;
      if ((byte & 0x80) === 0) {
        // Undo the zig-zag: even is non-negative, odd is negative.
        return (result % 2 === 0) ? result / 2 : -(result + 1) / 2;
      }
      scale *= 0x80;
      // Eight groups is 56 bits, past any coordinate this format can carry. A longer stream is
      // malformed; stop rather than accumulate a number that is no longer exact.
      if (groups >= 8) return undefined;
    }
    return undefined;
  };

  for (;;) {
    const dx = read();
    if (dx === undefined) break;
    const dy = read();
    if (dy === undefined) break;
    x += dx;
    y += dy;
    if (!withPressure) {
      points.push({ x: x / INK_PRECISION, y: y / INK_PRECISION });
      continue;
    }
    const dp = read();
    if (dp === undefined) break;
    pressure += dp;
    points.push({ x: x / INK_PRECISION, y: y / INK_PRECISION, pressure: Math.min(1, Math.max(0, pressure / INK_PRESSURE_PRECISION)) });
  }
  return points;
}

/**
 * The box a stroke paints, with the pen's width included.
 *
 * This is the function an adapter calls to fill in `bounds` for an ink element, and it
 * exists because `bounds` must cover what is painted (a stroke's width is half its
 * painted extent outside its centre line). A zero-width or one-point stroke still gets a
 * positive box, which is what keeps it hit-testable and painted.
 *
 * With `outline` (the same value {@link drawStroke} is given), the box is the outline
 * polygon's own: exactly what the fill paints, which can reach past the centre line by more
 * than half the width where the pen pressed hard, and by less at a taper.
 */
export function strokeBounds(
  points: readonly InkPoint[],
  strokeWidth: number,
  outline?: boolean | InkOutline,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const options = outlineOptionsOf(outline, strokeWidth);
  if (options !== undefined) {
    const box = polygonBounds(strokeOutline(points, options));
    // A width of zero or a stroke of only broken samples paints nothing: the centre line's box,
    // as the plain stroke answers for a zero width.
    if (box !== undefined) return box;
    return strokeBounds(points, 0);
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let count = 0;
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    count += 1;
    if (point.x < minX) minX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.x > maxX) maxX = point.x;
    if (point.y > maxY) maxY = point.y;
  }
  if (count === 0) return { x: 0, y: 0, width: 0, height: 0 };
  // Half the width on each side: a round cap extends the stroke by its radius past the
  // last sample, and a square cap by the same.
  const safeWidth = Number.isFinite(strokeWidth) ? Math.max(0, strokeWidth) : 0;
  const pad = safeWidth / 2;
  return {
    x: minX - pad,
    y: minY - pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  };
}

/**
 * Translates **and scales** stored geometry so it paints at the element's current `bounds`.
 *
 * The rule this exists for: **`bounds` is the single source of an element's position and
 * size.** The select tool moves an element by writing `bounds`, and its corner handles resize
 * one the same way; a host that drew ink or a line from its stored points without mapping them
 * onto the current box would leave the paint where it was while the engine culled and
 * hit-tested at the new box — a shape you can select but not see.
 *
 * The mapping anchors the pen's width, which does not scale: the centre line fills the box
 * inset by the pen's radius (`padEff`), and the painted stroke outside it keeps the pen's own
 * radius, so a resized stroke is the same stroke at a different size, not a fatter line.
 * Concretely, with `natural` = {@link strokeBounds} of the same points and width:
 *
 * - `inner` = `natural` inset by `pad` (the centre line's own box; either axis may span zero),
 * - `target` = `bounds` inset by `padEff` = `min(pad, bounds / 2)` per axis,
 * - `x' = target.x + (p.x − inner.x) · sx`, with `sx = target.width / inner.width`, and a
 *   **zero-span axis takes the coefficient 1** (there is no scale to apply, so every point of
 *   that axis lands on the pad-inset edge — no centre special case; the coefficient rule is
 *   the whole rule).
 *
 * Three invariants pin it: a bounds equal to `natural` on all four fields returns a copy of
 * the points; a bounds equal to `natural` plus a translation returns exactly that translation
 * (`padEff` cancels, `sx = sy = 1`, zero-span axes included); and a bounds *thinner* than the
 * pen's width on an axis (`padEff` clamps, `sx` falls to 0) collapses that axis to the box's
 * centre line — the stroke then paints past `bounds` until it is dragged bigger again. That
 * last case is the recorded cost of "minimum size is screen pixels, pen width is world
 * units": at a high zoom an 8-px-minimum box can be narrower than the pen.
 *
 * Points are mapped, never mutated: two elements sharing decoded bytes stay independent.
 *
 * @experimental — follows the bounds-as-position rule; see the design's §14.8.
 */
export function placedGeometry(
  points: readonly InkPoint[],
  bounds: Rect,
  width: number,
  outline?: boolean | InkOutline,
): InkPoint[] {
  const options = outlineOptionsOf(outline, width);
  if (options !== undefined) return placedOutline(points, bounds, width, options);
  const natural = strokeBounds(points, width);
  // The fast path is a full four-field equality, not an origin-only test: a resize that
  // happens to keep the origin (a "se" handle dragged, say) must scale, and an origin-only
  // `dx === 0 && dy === 0` check would short-circuit it and paint outside the new bounds.
  if (
    bounds.x === natural.x &&
    bounds.y === natural.y &&
    bounds.width === natural.width &&
    bounds.height === natural.height
  ) {
    return [...points];
  }
  const pad = Math.max(0, width) / 2;
  const inner = {
    x: natural.x + pad,
    y: natural.y + pad,
    width: natural.width - pad * 2,
    height: natural.height - pad * 2,
  };
  // A bounds thinner than the pen on one axis still has to give a well-defined answer: the
  // effective pad shrinks to half the box, the coefficient falls to 0 (or 1 on a zero-span
  // axis), and the points collapse to the box's centre line.
  const padEffX = Math.min(pad, bounds.width / 2);
  const padEffY = Math.min(pad, bounds.height / 2);
  const target = {
    x: bounds.x + padEffX,
    y: bounds.y + padEffY,
    width: bounds.width - padEffX * 2,
    height: bounds.height - padEffY * 2,
  };
  const sx = inner.width > 0 ? target.width / inner.width : 1;
  const sy = inner.height > 0 ? target.height / inner.height : 1;
  return points.map((point) => ({
    ...point,
    x: target.x + (point.x - inner.x) * sx,
    y: target.y + (point.y - inner.y) * sy,
  }));
}

/** How far a painted box reaches past the centre line's box, per side. */
interface Margins {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The margins of a painted box around a centre box. */
function marginsOf(painted: Rect, centre: Rect): Margins {
  return {
    left: centre.x - painted.x,
    top: centre.y - painted.y,
    right: painted.x + painted.width - (centre.x + centre.width),
    bottom: painted.y + painted.height - (centre.y + centre.height),
  };
}

/** One axis of a placement: the centre line's span inside the box, less the margins, or its centre when the margins do not fit. */
function placedSpan(start: number, size: number, before: number, after: number): { start: number; size: number } {
  const room = size - before - after;
  if (room >= 0) return { start: start + before, size: room };
  const share = before + after > 0 ? before / (before + after) : 0.5;
  return { start: start + size * share, size: 0 };
}

/** The points mapped so their centre box fills `bounds` less the margins. A zero-span axis translates. */
function mapInto(points: readonly InkPoint[], centre: Rect, bounds: Rect, margins: Margins): InkPoint[] {
  const spanX = placedSpan(bounds.x, bounds.width, margins.left, margins.right);
  const spanY = placedSpan(bounds.y, bounds.height, margins.top, margins.bottom);
  const sx = centre.width > 0 ? spanX.size / centre.width : 1;
  const sy = centre.height > 0 ? spanY.size / centre.height : 1;
  return points.map((point) => ({
    ...point,
    x: spanX.start + (point.x - centre.x) * sx,
    y: spanY.start + (point.y - centre.y) * sy,
  }));
}

/** Rounds of margin correction an outline placement takes at most. Two settle a typical resize. */
const PLACEMENT_ROUNDS = 8;

/**
 * {@link placedGeometry} for a stroke drawn as an outline.
 *
 * The outline's reach past the centre line is not one radius on every side: it is the pressure and
 * the taper at whichever sample is outermost. So the margins are measured, not assumed: the points
 * are mapped with the natural outline's margins, the mapped outline is measured, and the mapping is
 * redone with the margins the mapped stroke really has. A move keeps every margin, so it lands in one
 * round; a resize changes the normals a little, and the rounds settle it. The width does not scale,
 * as with a plain stroke: only the centre line does.
 */
function placedOutline(points: readonly InkPoint[], bounds: Rect, width: number, options: StrokeOutlineOptions): InkPoint[] {
  const natural = strokeBounds(points, width, options);
  if (bounds.x === natural.x && bounds.y === natural.y && bounds.width === natural.width && bounds.height === natural.height) {
    return [...points];
  }
  const centreOf = (list: readonly InkPoint[]): Rect | undefined =>
    polygonBounds(list.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
  const centre = centreOf(points);
  if (centre === undefined) return [...points];
  let margins = marginsOf(natural, centre);
  let placed = mapInto(points, centre, bounds, margins);
  for (let round = 1; round < PLACEMENT_ROUNDS; round += 1) {
    const painted = polygonBounds(strokeOutline(placed, options));
    const placedCentre = centreOf(placed);
    if (painted === undefined || placedCentre === undefined) break;
    const drift = Math.max(
      Math.abs(painted.x - bounds.x),
      Math.abs(painted.y - bounds.y),
      Math.abs(painted.x + painted.width - (bounds.x + bounds.width)),
      Math.abs(painted.y + painted.height - (bounds.y + bounds.height)),
    );
    if (drift <= 1e-9 * Math.max(1, Math.abs(bounds.x), Math.abs(bounds.y), bounds.width, bounds.height)) break;
    margins = marginsOf(painted, placedCentre);
    placed = mapInto(points, centre, bounds, margins);
  }
  return placed;
}
