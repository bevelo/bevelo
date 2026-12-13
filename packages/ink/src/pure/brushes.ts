import type { BrushId } from "./types";

/** The shape of the nib as it is swept along the stroke. */
export type InkNib =
  /** A disc. */
  | { readonly kind: "round" }
  /**
   * An oval whose minor axis is `aspect` times its major axis. `angle: "fixed"` holds the nib at
   * `fixedAngle`; `angle: "user"` holds it at the stroke's `nibAngle`. Either way the line is broad
   * across the nib and thin along it, which is what makes calligraphic contrast.
   */
  | { readonly kind: "oval"; readonly aspect: number; readonly angle: "fixed" | "user"; readonly fixedAngle: number };

/** The procedural textures a stamp brush can lay. */
export type InkStampTexture = "graphite" | "wax" | "wash" | "felt" | "reed";

/** How a brush turns samples into pixels. */
export type InkBrushPaint =
  /** A swept nib filled as one shape: crisp and uniform, with no overlap inside the stroke. */
  | { readonly kind: "swept"; readonly nib: InkNib }
  /**
   * Textured dabs laid along the path. `spacing` is the gap between dabs as a fraction of the
   * width; `alpha` is what one dab deposits at full pressure; `scatter` moves each dab sideways by
   * up to that fraction of the width; `stretch` lengthens dabs along the path.
   *
   * `spin: "fixed"` holds every dab at `angle`, as a chisel or a flat reed is held, and makes it as
   * long as the width and `stretch` times that thick. Dabs then pile up most where the stroke runs
   * along the nib and comes out thin, and wherever the stroke crosses itself.
   */
  | {
      readonly kind: "stamped";
      readonly texture: InkStampTexture;
      readonly spacing: number;
      readonly alpha: number;
      readonly scatter: number;
      readonly stretch: number;
      readonly spin: "travel" | "random" | "fixed";
      readonly angle?: number;
    };

/** What the paper does to the pigment: 0 leaves it alone, 1 lets only the tooth's peaks take it. */
export interface InkGrain {
  readonly depth: number;
  /** World units one texel of the paper covers. Larger is coarser paper. */
  readonly scale: number;
  /** 0..1: 0 leaves clean pits, 1 lets each pit shade softly to grey, as wax smeared over tooth does. */
  readonly softness?: number;
}

/** Everything that makes one brush look and respond the way it does. */
export interface InkBrush {
  readonly id: BrushId;
  readonly label: string;
  /** The widths offered in a picker, in world units. */
  readonly sizes: readonly number[];
  readonly defaultSize: number;
  /** The drawn width, at half pressure, of one unit of `size`: what a size means for this brush. */
  readonly widthScale: number;
  readonly paint: InkBrushPaint;
  readonly grain?: InkGrain;
  /** 0..1: how much thinner a stroke going up the page is than one coming down, as a split nib draws. */
  readonly downstroke?: number;
  /** How the stroke meets what is below it. Multiply lets earlier ink show through, as a highlighter does. */
  readonly blend: "normal" | "multiply";
  /** The opacity a new stroke starts with. */
  readonly defaultOpacity: number;
  /** 0..1: how far pressure moves the width away from nominal. */
  readonly pressureWidth: number;
  /** 0..1: how far pressure moves the deposit away from full. */
  readonly pressureAlpha: number;
  /** 0..1: how much a fast stroke thins. */
  readonly speedThinning: number;
  /** 0..1: how much leaning the stylus widens the nib (and lightens it, like shading with a pencil's side). */
  readonly tiltWidth: number;
  /** Lengths of the entry and exit tapers, as multiples of the width. 0 is a blunt end. */
  readonly taper: { readonly start: number; readonly end: number };
  /** 0..1: how strongly the line lags behind the pointer to iron out jitter. */
  readonly smoothing: number;
}

const round: InkNib = { kind: "round" };

/**
 * The built-in brushes. Responses were chosen by drawing with each one on a tablet and a mouse
 * until it read as its namesake; `widthScale` was then set by measuring each brush's drawn width so
 * a size reads the same across brushes. No value is taken from another product's data.
 */
export const INK_BRUSHES: Readonly<Record<BrushId, InkBrush>> = {
  pen: {
    id: "pen", label: "Pen", sizes: [1, 2, 4, 6, 10], defaultSize: 4, widthScale: 0.75,
    paint: { kind: "swept", nib: round }, blend: "normal", defaultOpacity: 1,
    pressureWidth: 0.55, pressureAlpha: 0, speedThinning: 0.3, tiltWidth: 0,
    taper: { start: 1.5, end: 3 }, smoothing: 0.45,
  },
  fineliner: {
    id: "fineliner", label: "Fineliner", sizes: [0.5, 1, 2, 3, 4], defaultSize: 0.5, widthScale: 1.9,
    paint: { kind: "swept", nib: round }, blend: "normal", defaultOpacity: 1,
    pressureWidth: 0, pressureAlpha: 0, speedThinning: 0, tiltWidth: 0,
    taper: { start: 0, end: 0 }, smoothing: 0.3,
  },
  marker: {
    id: "marker", label: "Marker", sizes: [10, 17, 24, 32, 40], defaultSize: 24, widthScale: 1.15,
    paint: { kind: "stamped", texture: "felt", spacing: 0.025, alpha: 0.085, scatter: 0, stretch: 0.28, spin: "fixed", angle: 0 },
    blend: "multiply", defaultOpacity: 1,
    pressureWidth: 0.15, pressureAlpha: 0, speedThinning: 0, tiltWidth: 0.25,
    taper: { start: 0, end: 0 }, smoothing: 0.4,
  },
  pencil: {
    id: "pencil", label: "Pencil", sizes: [1, 2, 3, 5, 8], defaultSize: 3, widthScale: 1.5,
    paint: { kind: "stamped", texture: "graphite", spacing: 0.12, alpha: 0.9, scatter: 0.05, stretch: 1, spin: "random" },
    grain: { depth: 0.6, scale: 0.25 }, blend: "normal", defaultOpacity: 1,
    pressureWidth: 0.25, pressureAlpha: 0.5, speedThinning: 0, tiltWidth: 2.2,
    taper: { start: 0.8, end: 1.2 }, smoothing: 0.35,
  },
  crayon: {
    id: "crayon", label: "Crayon", sizes: [10, 20, 30, 40, 50], defaultSize: 30, widthScale: 1.9,
    paint: { kind: "stamped", texture: "wax", spacing: 0.08, alpha: 0.5, scatter: 0.04, stretch: 1, spin: "random" },
    grain: { depth: 0.3, scale: 0.75, softness: 0.55 }, blend: "normal", defaultOpacity: 1,
    pressureWidth: 0.2, pressureAlpha: 0.25, speedThinning: 0, tiltWidth: 0.6,
    taper: { start: 0.25, end: 0.4 }, smoothing: 0.3,
  },
  fountain: {
    id: "fountain", label: "Fountain pen", sizes: [1.5, 2.5, 4, 8, 14], defaultSize: 4, widthScale: 2,
    paint: { kind: "swept", nib: round },
    downstroke: 0.8, blend: "normal", defaultOpacity: 1,
    pressureWidth: 0.35, pressureAlpha: 0, speedThinning: 0.15, tiltWidth: 0,
    taper: { start: 0.6, end: 1.4 }, smoothing: 0.6,
  },
  calligraphy: {
    id: "calligraphy", label: "Calligraphy", sizes: [5, 12, 18, 29, 40], defaultSize: 18, widthScale: 2.05,
    paint: { kind: "stamped", texture: "reed", spacing: 0.012, alpha: 0.85, scatter: 0, stretch: 0.06, spin: "fixed", angle: 0 },
    blend: "normal", defaultOpacity: 1,
    pressureWidth: 0.3, pressureAlpha: 0, speedThinning: 0.2, tiltWidth: 0,
    taper: { start: 0, end: 0.3 }, smoothing: 0.55,
  },
  watercolor: {
    id: "watercolor", label: "Watercolor", sizes: [10, 20, 40, 60, 80], defaultSize: 40, widthScale: 1.15,
    paint: { kind: "stamped", texture: "wash", spacing: 0.1, alpha: 0.16, scatter: 0.03, stretch: 1, spin: "random" },
    blend: "multiply", defaultOpacity: 0.9,
    pressureWidth: 0.45, pressureAlpha: 0.3, speedThinning: 0.25, tiltWidth: 0,
    taper: { start: 0.2, end: 0.5 }, smoothing: 0.25,
  },
};

/** The brushes in the order a picker shows them. */
export const INK_BRUSH_ORDER: readonly BrushId[] = ["pen", "fineliner", "marker", "pencil", "crayon", "fountain", "calligraphy", "watercolor"];

/** Whether `value` names a built-in brush; for data read back from storage. */
export function isBrushId(value: unknown): value is BrushId {
  return typeof value === "string" && Object.hasOwn(INK_BRUSHES, value);
}

/**
 * The nib whose sweep covers what a brush paints: a swept brush's own nib, the oval a fixed dab
 * traces, or a disc.
 */
export function outlineNib(brush: InkBrush): InkNib {
  const paint = brush.paint;
  if (paint.kind === "swept") return paint.nib;
  if (paint.spin === "fixed") return { kind: "oval", aspect: paint.stretch, angle: "fixed", fixedAngle: paint.angle ?? 0 };
  return round;
}
