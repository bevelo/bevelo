// A 2D context that writes SVG instead of pixels: the drawing target of the vector export.
//
// The engine never knows what a shape is, so a vector export cannot ask each element for its SVG. It
// can only hand the host's own renderer a context, and this is that context: it implements the part of
// `CanvasRenderingContext2D` the draw helpers and the example renderer call, and turns each paint into
// an SVG element. One paint path per shape, whichever target it lands on.
//
// Geometry follows canvas rules exactly. A path point is transformed by the matrix current when it is
// added, and kept in that device space; a fill is written in device space, and a stroke is written in
// the user space current at the stroke, with that matrix as its `transform`, because the line width and
// the dash are user-space lengths there. Arcs and ellipses become cubic Béziers, which stay exact under
// any affine matrix.
//
// State follows canvas rules too: `save`/`restore` snapshot everything, a clip intersects with the clips
// already on, and an assignment canvas would ignore (a NaN width, an alpha past 1) is ignored. Shadow
// offsets and blur are bitmap lengths in canvas, so they become an `feDropShadow` filter on a group with
// no transform, in the SVG's own units. `ctx.filter` becomes a CSS `filter` on such a group.
//
// What is not here: gradients and patterns (a non-string `fillStyle` throws), `Path2D`, compositing
// modes, `arcTo`, `putImageData` and the rest of the interface. A member this context does not implement
// throws an error naming it, read or written, so a renderer that needs one fails loudly instead of
// exporting a picture with a part missing. Text is written as `<text>` in the context's font; the viewer
// shapes it, so a font the viewer lacks falls back as it would in any SVG. `measureText` reports only a
// width. `imageSmoothingQuality` is accepted and has no SVG counterpart.
//
// @experimental — may change in any minor release.

import { intrinsicSizeOf } from "./draw";
import type { MeasureText } from "./draw";

/** What {@link createSvgContext} takes. */
export interface SvgContextOptions {
  /** The SVG's width, in its own units. A shadow's filter region covers the whole picture. */
  readonly width: number;
  /** The SVG's height, in its own units. */
  readonly height: number;
  /**
   * Answers `ctx.measureText`. Defaults to a scratch canvas's own `measureText` in the context's font,
   * which needs a DOM; a caller without one must supply this or a renderer that measures throws.
   */
  readonly measure?: MeasureText;
  /**
   * The URL an `<image>` points at for a drawn source. Defaults to a PNG data URL of the source (read
   * through a scratch canvas), so the SVG stands alone; an image the scratch canvas cannot read back
   * (cross-origin) falls back to its own `src`, which a viewer showing the SVG as an image will not load.
   */
  readonly imageHref?: (source: CanvasImageSource) => string;
  /** Prefixes every `id` in the SVG, so two exports inlined in one page cannot collide. `"canvas-"` by default. */
  readonly idPrefix?: string;
}

/** A recording SVG target: the context to draw into, and the SVG drawn so far. */
export interface SvgCanvas {
  /** The context to paint through. Only the implemented members exist; any other throws. */
  readonly context: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  /** The whole document drawn so far: an `<svg>` root with its size and a `0 0 width height` viewBox. */
  toSvg(): string;
}

/** An affine matrix as canvas writes it: `[a, b, c, d, e, f]`. */
type Matrix = readonly [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

interface Point {
  readonly x: number;
  readonly y: number;
}

/** One path command, with its points in device space. */
interface Segment {
  readonly command: "M" | "L" | "Q" | "C" | "Z";
  readonly points: readonly Point[];
}

/** Everything `save` snapshots. */
interface State {
  transform: Matrix;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  dash: readonly number[];
  alpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  shadowColor: string;
  shadowOffsetX: number;
  shadowOffsetY: number;
  shadowBlur: number;
  filter: string;
  smoothing: boolean;
  smoothingQuality: ImageSmoothingQuality;
  /** The clip-path ids in force, outermost first. */
  clips: readonly string[];
}

/** Canvas's miter limit, which this context does not let a caller change. SVG's own default is 4. */
const MITER_LIMIT = 10;

const TEXT_ALIGNS: ReadonlySet<string> = /* @__PURE__ */ new Set(["start", "end", "left", "right", "center"]);
const TEXT_BASELINES: ReadonlySet<string> = /* @__PURE__ */ new Set(["top", "hanging", "middle", "alphabetic", "ideographic", "bottom"]);
const LINE_CAPS: ReadonlySet<string> = /* @__PURE__ */ new Set(["butt", "round", "square"]);
const LINE_JOINS: ReadonlySet<string> = /* @__PURE__ */ new Set(["miter", "round", "bevel"]);

/** The SVG baseline for a canvas one. `alphabetic` is SVG's default and needs no attribute. */
const BASELINES: Readonly<Record<CanvasTextBaseline, string | undefined>> = {
  top: "text-before-edge",
  hanging: "hanging",
  middle: "central",
  alphabetic: undefined,
  ideographic: "ideographic",
  bottom: "text-after-edge",
};

/** `m` after `n`: the matrix that applies `n` first, as canvas composes a transform onto the current one. */
function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** The inverse, or `undefined` for a matrix that flattens the plane (canvas then paints nothing). */
function invert(m: Matrix): Matrix | undefined {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (det === 0 || !Number.isFinite(det)) return undefined;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

function apply(m: Matrix, x: number, y: number): Point {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

function isIdentity(m: Matrix): boolean {
  return m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
}

function finite(...values: readonly number[]): boolean {
  return values.every((value) => Number.isFinite(value));
}

/** A number as SVG text: three decimals at most, no `-0`. */
function num(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

/** Escapes text for an attribute value or an element's content. */
function escape(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Attributes as markup, skipping the undefined ones. */
function attributes(pairs: ReadonlyArray<readonly [string, string | undefined]>): string {
  let out = "";
  for (const [name, value] of pairs) {
    if (value !== undefined) out += ` ${name}="${escape(value)}"`;
  }
  return out;
}

function matrixAttribute(m: Matrix): string | undefined {
  return isIdentity(m) ? undefined : `matrix(${m.map(num).join(" ")})`;
}

/** Path data for segments, each point mapped through `m` first. */
function pathData(segments: readonly Segment[], m: Matrix): string {
  const parts: string[] = [];
  for (const segment of segments) {
    const coords = segment.points.map((point) => {
      const mapped = apply(m, point.x, point.y);
      return `${num(mapped.x)} ${num(mapped.y)}`;
    });
    parts.push(coords.length === 0 ? segment.command : `${segment.command}${coords.join(" ")}`);
  }
  return parts.join("");
}

/** Whether a colour paints nothing: the keyword, or a function whose alpha is 0. */
function isInvisible(colour: string): boolean {
  const value = colour.trim().toLowerCase();
  if (value === "transparent") return true;
  return /^(?:rgba|hsla|rgb|hsl)\(.*[,/]\s*0(?:\.0*)?%?\s*\)$/u.test(value);
}

/** A scratch 2D context for the defaults that need one, built on first use. */
let scratch: CanvasRenderingContext2D | null | undefined;

function scratchContext(): CanvasRenderingContext2D | null {
  if (scratch !== undefined) return scratch;
  const doc = (globalThis as { document?: Document }).document;
  scratch = doc === undefined ? null : doc.createElement("canvas").getContext("2d");
  return scratch;
}

const defaultMeasure: MeasureText = (text, font) => {
  const ctx = scratchContext();
  if (ctx === null) {
    throw new Error("createSvgContext: measureText needs a DOM canvas here; pass a measure option");
  }
  ctx.font = font ?? "10px sans-serif";
  return ctx.measureText(text).width;
};

/** A PNG data URL of a source, through a canvas of its own size; the source's `src` when that fails. */
function defaultImageHref(source: CanvasImageSource): string {
  const probe = source as unknown as { toDataURL?: (type?: string) => string; currentSrc?: unknown; src?: unknown };
  if (typeof probe.toDataURL === "function") return probe.toDataURL("image/png");
  const size = intrinsicSizeOf(source);
  const doc = (globalThis as { document?: Document }).document;
  if (size !== undefined && doc !== undefined) {
    const canvas = doc.createElement("canvas");
    canvas.width = Math.ceil(size.width);
    canvas.height = Math.ceil(size.height);
    const ctx = canvas.getContext("2d");
    if (ctx !== null) {
      try {
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      } catch {
        // A cross-origin source taints the canvas; its own URL is the next best answer.
      }
    }
  }
  const src = typeof probe.currentSrc === "string" && probe.currentSrc !== "" ? probe.currentSrc : probe.src;
  if (typeof src === "string" && src !== "") return src;
  throw new Error("createSvgContext: cannot turn this image source into a URL; pass an imageHref option");
}

/** The error for a member this context does not implement. */
function unsupported(name: string): Error {
  return new Error(`createSvgContext: CanvasRenderingContext2D.${name} is not supported by the SVG context`);
}

/**
 * Creates a recording SVG target of the given size.
 *
 * Paint through `context` exactly as through a canvas's 2D context, then read the document with
 * `toSvg()`. Reading does not end the recording: more paint can follow, and the next `toSvg()` has it.
 */
export function createSvgContext(options: SvgContextOptions): SvgCanvas {
  const { width, height } = options;
  if (!(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0)) {
    throw new Error("createSvgContext: width and height must be finite numbers above 0");
  }
  const measure = options.measure ?? defaultMeasure;
  const imageHref = options.imageHref ?? defaultImageHref;
  const prefix = options.idPrefix ?? "canvas-";

  let state: State = {
    transform: IDENTITY,
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    dash: [],
    alpha: 1,
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    shadowColor: "rgba(0, 0, 0, 0)",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
    filter: "none",
    smoothing: true,
    smoothingQuality: "low",
    clips: [],
  };
  const stack: State[] = [];

  let segments: Segment[] = [];
  let current: Point | undefined;
  let subpathStart: Point | undefined;

  const defs: string[] = [];
  const shadowIds = new Map<string, string>();
  const hrefs = new WeakMap<object, string>();
  let clipCount = 0;
  let body = "";
  /** The clip groups open in `body`, outermost first. */
  let open: readonly string[] = [];

  // ---- path building, in device space ----

  const moveDevice = (point: Point): void => {
    segments.push({ command: "M", points: [point] });
    current = point;
    subpathStart = point;
  };

  /** Canvas's "ensure there is a subpath": a draw with no current point starts one at its first point. */
  const ensure = (point: Point): void => {
    if (current === undefined) moveDevice(point);
  };

  const lineDevice = (point: Point): void => {
    if (current === undefined) {
      moveDevice(point);
      return;
    }
    segments.push({ command: "L", points: [point] });
    current = point;
  };

  /**
   * An elliptical arc as cubic Béziers of a quarter turn or less, from a line to its start if a subpath
   * is open. Angles follow canvas: the sweep is clamped to one full turn and wraps the other way.
   */
  const ellipseArc = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rotation: number,
    start: number,
    end: number,
    anticlockwise: boolean,
  ): void => {
    const turn = Math.PI * 2;
    let sweep = end - start;
    if (!anticlockwise) {
      if (sweep >= turn) sweep = turn;
      else {
        sweep %= turn;
        if (sweep < 0) sweep += turn;
      }
    } else if (-sweep >= turn) sweep = -turn;
    else {
      sweep %= turn;
      if (sweep > 0) sweep -= turn;
    }
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    /** The point at parameter `t`, in user space. */
    const at = (t: number): Point => {
      const x = rx * Math.cos(t);
      const y = ry * Math.sin(t);
      return { x: cx + x * cos - y * sin, y: cy + x * sin + y * cos };
    };
    /** The derivative at `t`, scaled by `k`, in user space. */
    const tangent = (t: number, k: number): Point => {
      const x = -rx * Math.sin(t) * k;
      const y = ry * Math.cos(t) * k;
      return { x: x * cos - y * sin, y: x * sin + y * cos };
    };
    const startUser = at(start);
    const first = apply(state.transform, startUser.x, startUser.y);
    if (current === undefined) moveDevice(first);
    else if (Math.abs(current.x - first.x) > 1e-9 || Math.abs(current.y - first.y) > 1e-9) lineDevice(first);
    if (sweep === 0) return;
    // Quarter turns at most: the cubic's error for a quarter circle is under 0.03% of the radius.
    const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const step = sweep / pieces;
    const k = (4 / 3) * Math.tan(step / 4);
    for (let index = 0; index < pieces; index += 1) {
      const t1 = start + step * index;
      const t2 = t1 + step;
      const p1 = at(t1);
      const p2 = at(t2);
      const d1 = tangent(t1, k);
      const d2 = tangent(t2, k);
      const end = apply(state.transform, p2.x, p2.y);
      segments.push({
        command: "C",
        points: [apply(state.transform, p1.x + d1.x, p1.y + d1.y), apply(state.transform, p2.x - d2.x, p2.y - d2.y), end],
      });
      current = end;
    }
  };

  // ---- output ----

  /** Opens and closes clip groups so the next element sits inside exactly the clips in force. */
  const syncClips = (clips: readonly string[]): void => {
    let shared = 0;
    while (shared < open.length && shared < clips.length && open[shared] === clips[shared]) shared += 1;
    body += "</g>".repeat(open.length - shared);
    for (const id of clips.slice(shared)) body += `<g clip-path="url(#${id})">`;
    open = clips;
  };

  /** The drop-shadow filter for the current state, or `undefined` when the shadow draws nothing. */
  const shadowFilter = (): string | undefined => {
    const { shadowColor, shadowOffsetX: dx, shadowOffsetY: dy, shadowBlur: blur } = state;
    if (isInvisible(shadowColor) || (dx === 0 && dy === 0 && blur === 0)) return undefined;
    const key = `${shadowColor}|${num(dx)}|${num(dy)}|${num(blur)}`;
    const known = shadowIds.get(key);
    if (known !== undefined) return known;
    const id = `${prefix}shadow-${String(shadowIds.size + 1)}`;
    shadowIds.set(key, id);
    // Canvas blurs with a Gaussian of standard deviation blur / 2. The region is the whole picture,
    // so a long offset or a wide blur is never cut at the shape's own box.
    defs.push(
      `<filter${attributes([
        ["id", id],
        ["filterUnits", "userSpaceOnUse"],
        ["x", "0"],
        ["y", "0"],
        ["width", num(width)],
        ["height", num(height)],
        ["color-interpolation-filters", "sRGB"],
      ])}><feDropShadow${attributes([
        ["dx", num(dx)],
        ["dy", num(dy)],
        ["stdDeviation", num(blur / 2)],
        ["flood-color", shadowColor],
      ])}/></filter>`,
    );
    return id;
  };

  /** Appends one painted element, inside its clips, its CSS filter and its shadow. */
  const emit = (element: string): void => {
    let wrapped = element;
    if (state.filter !== "none" && state.filter !== "") wrapped = `<g${attributes([["style", `filter:${state.filter}`]])}>${wrapped}</g>`;
    const shadow = shadowFilter();
    if (shadow !== undefined) wrapped = `<g filter="url(#${shadow})">${wrapped}</g>`;
    syncClips(state.clips);
    body += wrapped;
  };

  const opacity = (): string | undefined => (state.alpha < 1 ? num(state.alpha) : undefined);

  /** The stroke attributes canvas state implies. Defaults SVG shares are left out. */
  const strokeAttributes = (): Array<readonly [string, string | undefined]> => [
    ["fill", "none"],
    ["stroke", state.strokeStyle],
    ["stroke-width", state.lineWidth === 1 ? undefined : num(state.lineWidth)],
    ["stroke-linecap", state.lineCap === "butt" ? undefined : state.lineCap],
    ["stroke-linejoin", state.lineJoin === "miter" ? undefined : state.lineJoin],
    ["stroke-miterlimit", state.lineJoin === "miter" ? String(MITER_LIMIT) : undefined],
    ["stroke-dasharray", state.dash.length === 0 ? undefined : state.dash.map(num).join(" ")],
  ];

  /** Whether a paint in this colour would show at all. */
  const visible = (colour: string): boolean => state.alpha > 0 && !isInvisible(colour);

  const fillRuleOf = (rule: unknown): CanvasFillRule => {
    if (rule === undefined || rule === "nonzero" || rule === "evenodd") return rule ?? "nonzero";
    // `fill(path)` and `clip(path)` take a Path2D first, which this context does not record.
    throw unsupported("fill/clip with a Path2D");
  };

  const text = (value: string, x: number, y: number, maxWidth: number | undefined, mode: "fill" | "stroke"): void => {
    if (maxWidth !== undefined) throw unsupported(`${mode}Text with a maxWidth`);
    const colour = mode === "fill" ? state.fillStyle : state.strokeStyle;
    if (value === "" || !finite(x, y) || !visible(colour) || invert(state.transform) === undefined) return;
    const anchor = state.textAlign === "center" ? "middle" : state.textAlign === "right" || state.textAlign === "end" ? "end" : undefined;
    const paint: Array<readonly [string, string | undefined]> =
      mode === "fill" ? [["fill", colour]] : strokeAttributes();
    emit(
      `<text${attributes([
        ["x", num(x)],
        ["y", num(y)],
        ["transform", matrixAttribute(state.transform)],
        ["style", `font:${state.font};white-space:pre`],
        ["text-anchor", anchor],
        ["dominant-baseline", BASELINES[state.textBaseline]],
        ...paint,
        ["opacity", opacity()],
      ])}>${escape(value)}</text>`,
    );
  };

  const hrefOf = (source: CanvasImageSource): string => {
    const key = source as unknown as object;
    const known = hrefs.get(key);
    if (known !== undefined) return known;
    const href = imageHref(source);
    hrefs.set(key, href);
    return href;
  };

  // ---- the context ----

  const methods = {
    save(): void {
      stack.push({ ...state });
    },
    restore(): void {
      const previous = stack.pop();
      if (previous !== undefined) state = previous;
    },
    getTransform(): DOMMatrix {
      const [a, b, c, d, e, f] = state.transform;
      return { a, b, c, d, e, f, is2D: true, isIdentity: isIdentity(state.transform) } as unknown as DOMMatrix;
    },
    setTransform(...args: unknown[]): void {
      if (args.length === 1 && typeof args[0] === "object" && args[0] !== null) {
        const m = args[0] as { a?: number; b?: number; c?: number; d?: number; e?: number; f?: number };
        args = [m.a ?? 1, m.b ?? 0, m.c ?? 0, m.d ?? 1, m.e ?? 0, m.f ?? 0];
      }
      const values = args.map(Number);
      if (values.length !== 6 || !finite(...values)) return;
      state.transform = values as unknown as Matrix;
    },
    translate(x: number, y: number): void {
      if (finite(x, y)) state.transform = multiply(state.transform, [1, 0, 0, 1, x, y]);
    },
    scale(x: number, y: number): void {
      if (finite(x, y)) state.transform = multiply(state.transform, [x, 0, 0, y, 0, 0]);
    },
    rotate(angle: number): void {
      if (!finite(angle)) return;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      state.transform = multiply(state.transform, [cos, sin, -sin, cos, 0, 0]);
    },

    beginPath(): void {
      segments = [];
      current = undefined;
      subpathStart = undefined;
    },
    moveTo(x: number, y: number): void {
      if (finite(x, y)) moveDevice(apply(state.transform, x, y));
    },
    lineTo(x: number, y: number): void {
      if (finite(x, y)) lineDevice(apply(state.transform, x, y));
    },
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
      if (!finite(cpx, cpy, x, y)) return;
      const control = apply(state.transform, cpx, cpy);
      ensure(control);
      const end = apply(state.transform, x, y);
      segments.push({ command: "Q", points: [control, end] });
      current = end;
    },
    bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
      if (!finite(c1x, c1y, c2x, c2y, x, y)) return;
      const c1 = apply(state.transform, c1x, c1y);
      ensure(c1);
      const end = apply(state.transform, x, y);
      segments.push({ command: "C", points: [c1, apply(state.transform, c2x, c2y), end] });
      current = end;
    },
    arc(x: number, y: number, radius: number, start: number, end: number, anticlockwise = false): void {
      if (!finite(x, y, radius, start, end)) return;
      if (radius < 0) throw new RangeError("createSvgContext: arc radius is negative");
      ellipseArc(x, y, radius, radius, 0, start, end, anticlockwise);
    },
    ellipse(
      x: number,
      y: number,
      rx: number,
      ry: number,
      rotation: number,
      start: number,
      end: number,
      anticlockwise = false,
    ): void {
      if (!finite(x, y, rx, ry, rotation, start, end)) return;
      if (rx < 0 || ry < 0) throw new RangeError("createSvgContext: ellipse radius is negative");
      ellipseArc(x, y, rx, ry, rotation, start, end, anticlockwise);
    },
    rect(x: number, y: number, w: number, h: number): void {
      if (!finite(x, y, w, h)) return;
      moveDevice(apply(state.transform, x, y));
      lineDevice(apply(state.transform, x + w, y));
      lineDevice(apply(state.transform, x + w, y + h));
      lineDevice(apply(state.transform, x, y + h));
      methods.closePath();
      moveDevice(apply(state.transform, x, y));
    },
    roundRect(x: number, y: number, w: number, h: number, radii: number | readonly number[] = 0): void {
      const list = typeof radii === "number" ? [radii] : [...radii];
      if (list.length !== 1 || typeof list[0] !== "number") throw unsupported("roundRect with per-corner radii");
      const requested = list[0];
      if (!finite(x, y, w, h, requested)) return;
      if (requested < 0) throw new RangeError("createSvgContext: roundRect radius is negative");
      // Canvas scales the radius down so two corners never overlap on one side.
      const r = Math.min(requested, Math.abs(w) / 2, Math.abs(h) / 2);
      const sx = Math.sign(w) || 1;
      const sy = Math.sign(h) || 1;
      const rx = r * sx;
      const ry = r * sy;
      if (r === 0) {
        methods.rect(x, y, w, h);
        return;
      }
      const quarter = Math.PI / 2;
      moveDevice(apply(state.transform, x + rx, y));
      lineDevice(apply(state.transform, x + w - rx, y));
      // The corner arcs turn the way the rect runs, so a flipped rect keeps its outline.
      const ccw = sx * sy < 0;
      const corner = (cx: number, cy: number, from: number): void => {
        ellipseArc(cx, cy, r, r, 0, from, from + (ccw ? -quarter : quarter), ccw);
      };
      const angle = (dx: number, dy: number): number => Math.atan2(dy, dx);
      corner(x + w - rx, y + ry, angle(0, -sy));
      lineDevice(apply(state.transform, x + w, y + h - ry));
      corner(x + w - rx, y + h - ry, angle(sx, 0));
      lineDevice(apply(state.transform, x + rx, y + h));
      corner(x + rx, y + h - ry, angle(0, sy));
      lineDevice(apply(state.transform, x, y + ry));
      corner(x + rx, y + ry, angle(-sx, 0));
      methods.closePath();
      moveDevice(apply(state.transform, x, y));
    },
    closePath(): void {
      if (current === undefined || subpathStart === undefined) return;
      segments.push({ command: "Z", points: [] });
      current = subpathStart;
    },

    fill(rule?: unknown): void {
      const fillRule = fillRuleOf(rule);
      if (segments.length === 0 || !visible(state.fillStyle)) return;
      emit(
        `<path${attributes([
          ["d", pathData(segments, IDENTITY)],
          ["fill", state.fillStyle],
          ["fill-rule", fillRule === "evenodd" ? "evenodd" : undefined],
          ["opacity", opacity()],
        ])}/>`,
      );
    },
    stroke(): void {
      const inverse = invert(state.transform);
      if (segments.length === 0 || !visible(state.strokeStyle) || inverse === undefined) return;
      emit(
        `<path${attributes([
          ["d", pathData(segments, inverse)],
          ["transform", matrixAttribute(state.transform)],
          ...strokeAttributes(),
          ["opacity", opacity()],
        ])}/>`,
      );
    },
    clip(rule?: unknown): void {
      const fillRule = fillRuleOf(rule);
      clipCount += 1;
      const id = `${prefix}clip-${String(clipCount)}`;
      // Device-space path data and no transform: the groups that reference a clip carry none either.
      defs.push(
        `<clipPath${attributes([["id", id], ["clipPathUnits", "userSpaceOnUse"]])}><path${attributes([
          ["d", pathData(segments, IDENTITY)],
          ["clip-rule", fillRule === "evenodd" ? "evenodd" : undefined],
        ])}/></clipPath>`,
      );
      state.clips = [...state.clips, id];
    },
    fillRect(x: number, y: number, w: number, h: number): void {
      if (!finite(x, y, w, h) || w === 0 || h === 0 || !visible(state.fillStyle)) return;
      if (invert(state.transform) === undefined) return;
      emit(
        `<rect${attributes([
          ["x", num(Math.min(x, x + w))],
          ["y", num(Math.min(y, y + h))],
          ["width", num(Math.abs(w))],
          ["height", num(Math.abs(h))],
          ["transform", matrixAttribute(state.transform)],
          ["fill", state.fillStyle],
          ["opacity", opacity()],
        ])}/>`,
      );
    },
    strokeRect(x: number, y: number, w: number, h: number): void {
      if (!finite(x, y, w, h) || !visible(state.strokeStyle) || invert(state.transform) === undefined) return;
      // A path rather than a <rect>: a zero-width rect strokes as a line in canvas, and SVG draws no
      // <rect> without area.
      const d = `M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}Z`;
      emit(
        `<path${attributes([
          ["d", d],
          ["transform", matrixAttribute(state.transform)],
          ...strokeAttributes(),
          ["opacity", opacity()],
        ])}/>`,
      );
    },
    fillText(value: string, x: number, y: number, maxWidth?: number): void {
      text(String(value), x, y, maxWidth, "fill");
    },
    strokeText(value: string, x: number, y: number, maxWidth?: number): void {
      text(String(value), x, y, maxWidth, "stroke");
    },
    measureText(value: string): TextMetrics {
      return { width: measure(String(value), state.font) } as TextMetrics;
    },
    setLineDash(segmentsIn: readonly number[]): void {
      if (!segmentsIn.every((length) => Number.isFinite(length) && length >= 0)) return;
      // An odd list repeats, as in canvas; SVG would repeat it too, and writing it out keeps the two equal.
      state.dash = segmentsIn.length % 2 === 1 ? [...segmentsIn, ...segmentsIn] : [...segmentsIn];
    },
    drawImage(source: CanvasImageSource, ...args: number[]): void {
      if (!finite(...args)) return;
      if (state.alpha === 0 || invert(state.transform) === undefined) return;
      const size = intrinsicSizeOf(source);
      let sourceRect: readonly [number, number, number, number] | undefined;
      let dest: readonly [number, number, number, number];
      if (args.length === 2) {
        if (size === undefined) return;
        dest = [args[0] ?? 0, args[1] ?? 0, size.width, size.height];
      } else if (args.length === 4) {
        dest = [args[0] ?? 0, args[1] ?? 0, args[2] ?? 0, args[3] ?? 0];
      } else if (args.length === 8) {
        sourceRect = [args[0] ?? 0, args[1] ?? 0, args[2] ?? 0, args[3] ?? 0];
        dest = [args[4] ?? 0, args[5] ?? 0, args[6] ?? 0, args[7] ?? 0];
      } else {
        throw new TypeError("createSvgContext: drawImage takes 3, 5 or 9 arguments");
      }
      const [dx, dy, dw, dh] = dest;
      if (dw === 0 || dh === 0) return;
      const href = hrefOf(source);
      const rendering = state.smoothing ? undefined : "pixelated";
      const placement: Array<readonly [string, string | undefined]> = [
        ["x", num(Math.min(dx, dx + dw))],
        ["y", num(Math.min(dy, dy + dh))],
        ["width", num(Math.abs(dw))],
        ["height", num(Math.abs(dh))],
      ];
      if (sourceRect === undefined || size === undefined) {
        emit(
          `<image${attributes([
            ...placement,
            ["href", href],
            ["preserveAspectRatio", "none"],
            ["transform", matrixAttribute(state.transform)],
            ["image-rendering", rendering],
            ["opacity", opacity()],
          ])}/>`,
        );
        return;
      }
      // A part of the source: a nested viewport whose viewBox is that part, over the whole picture.
      const [sx, sy, sw, sh] = sourceRect;
      emit(
        `<g${attributes([
          ["transform", matrixAttribute(state.transform)],
          ["opacity", opacity()],
        ])}><svg${attributes([
          ...placement,
          ["viewBox", `${num(sx)} ${num(sy)} ${num(sw)} ${num(sh)}`],
          ["preserveAspectRatio", "none"],
          ["overflow", "hidden"],
        ])}><image${attributes([
          ["width", num(size.width)],
          ["height", num(size.height)],
          ["href", href],
          ["preserveAspectRatio", "none"],
          ["image-rendering", rendering],
        ])}/></svg></g>`,
      );
    },
  };

  const target: Record<string, unknown> = { ...methods };
  /** A state field as an accessor: the getter reads it, the setter writes it when `accept` says canvas would. */
  const field = <K extends keyof State>(name: string, key: K, accept: (value: unknown) => State[K] | undefined): void => {
    Object.defineProperty(target, name, {
      enumerable: true,
      get: () => state[key],
      set: (value: unknown) => {
        const accepted = accept(value);
        if (accepted !== undefined) state[key] = accepted;
      },
    });
  };
  const colour = (name: string) => (value: unknown): string => {
    if (typeof value !== "string") throw unsupported(`${name} as a gradient or pattern`);
    return value;
  };
  const positive = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
  const real = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
  const among = <V extends string>(set: ReadonlySet<string>) => (value: unknown): V | undefined =>
    typeof value === "string" && set.has(value) ? (value as V) : undefined;

  field("fillStyle", "fillStyle", colour("fillStyle"));
  field("strokeStyle", "strokeStyle", colour("strokeStyle"));
  field("lineWidth", "lineWidth", positive);
  field("lineCap", "lineCap", among<CanvasLineCap>(LINE_CAPS));
  field("lineJoin", "lineJoin", among<CanvasLineJoin>(LINE_JOINS));
  field("globalAlpha", "alpha", (value) => (typeof value === "number" && value >= 0 && value <= 1 ? value : undefined));
  field("font", "font", (value) => (typeof value === "string" && value !== "" ? value : undefined));
  field("textAlign", "textAlign", among<CanvasTextAlign>(TEXT_ALIGNS));
  field("textBaseline", "textBaseline", among<CanvasTextBaseline>(TEXT_BASELINES));
  field("shadowColor", "shadowColor", (value) => (typeof value === "string" ? value : undefined));
  field("shadowOffsetX", "shadowOffsetX", real);
  field("shadowOffsetY", "shadowOffsetY", real);
  field("shadowBlur", "shadowBlur", (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined));
  field("filter", "filter", (value) => (typeof value === "string" ? value : undefined));
  field("imageSmoothingEnabled", "smoothing", (value) => Boolean(value));
  field("imageSmoothingQuality", "smoothingQuality", among<ImageSmoothingQuality>(new Set(["low", "medium", "high"])));

  const context = new Proxy(target, {
    get(object, name, receiver) {
      if (typeof name === "symbol" || name in object) return Reflect.get(object, name, receiver);
      // `then` is probed by anything that awaits a value; answering undefined keeps the context awaitable-safe.
      if (name === "then") return undefined;
      throw unsupported(name);
    },
    set(object, name, value, receiver) {
      if (typeof name === "symbol" || name in object) return Reflect.set(object, name, value, receiver);
      throw unsupported(name);
    },
  }) as unknown as CanvasRenderingContext2D;

  return {
    context,
    width,
    height,
    toSvg(): string {
      const head = `<svg${attributes([
        ["xmlns", "http://www.w3.org/2000/svg"],
        ["width", num(width)],
        ["height", num(height)],
        ["viewBox", `0 0 ${num(width)} ${num(height)}`],
      ])}>`;
      const definitions = defs.length === 0 ? "" : `<defs>${defs.join("")}</defs>`;
      return `${head}${definitions}${body}${"</g>".repeat(open.length)}</svg>`;
    },
  };
}
