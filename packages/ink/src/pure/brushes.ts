import type { InkBezierResponse, InkPiecewiseResponse, InkResponse } from "./responses";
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
export type InkStampTexture = "graphite" | "wax" | "wash" | "washCore" | "felt" | "reed" | "penRibbon" | "pencilRibbon" | "crayonRibbon" | "basicRibbon" | "basicRoundedRibbon" | "basicSquareRibbon" | "chalkRibbon" | "dryRibbon" | "featheredRibbon";

/** World-space masks that modulate stamped particles. */
export type InkMaskTexture = "crayonMask" | "reedMask";

/** One layer of textured dabs laid along the path. */
export interface InkStampLayer {
  readonly texture: InkStampTexture;
  readonly spacing: number;
  readonly radiusSpacing?: {
    readonly base: number;
    readonly response?: InkPiecewiseResponse;
  };
  readonly alpha: number;
  readonly scatter: number;
  readonly stretch: number;
  /** Scales both dab axes without changing their ratio; 1 makes a fixed dab as long as the stroke width. */
  readonly lengthScale?: number;
  /** Lays one butt-joined ribbon tile whose along-path length is this multiple of the stroke width. */
  readonly tileLengthRatio?: number;
  /** Width below which a ribbon uses its small sections, where the source art provides them. */
  readonly smallWidthThreshold?: number;
  readonly smallTileLengthRatio?: number;
  /** Number of large and small body sections before terminal-cap variants in the atlas. */
  readonly bodyVariantCount?: number;
  readonly smallVariantCount?: number;
  /** Atlas variants and length ratios of the start and end sections, when the source art has them. */
  readonly capStartVariant?: number;
  readonly capEndVariant?: number;
  readonly capStartLengthRatio?: number;
  readonly capEndLengthRatio?: number;
  /** How many independent variants the texture atlas carries. */
  readonly variants?: number;
  /** How one particle adds to the stroke's coverage before colour is applied. */
  readonly particleBlend?: "sourceOver" | "add" | "max";
  /** Fades the outer side and strengthens the inner side of the first and last particle. */
  readonly adjustEndCapAlpha?: boolean;
  readonly spin: "travel" | "travelPerpendicular" | "travelRandom" | "random" | "fixed" | "user";
  readonly angle?: number;
  /** World-space luminance mask sampled by the particle fragment path. */
  readonly mask?: {
    readonly texture: InkMaskTexture;
    readonly depth: number;
    /** Weight-dependent contribution to the world units covered by one mask tile. */
    readonly scale: number;
    /** Constant contribution to the world units covered by one mask tile. */
    readonly scaleConstant: number;
    /** How much the mask follows the particle corners instead of only their centres. */
    readonly movement: number;
  };
}

/** How a brush turns samples into pixels. */
export type InkBrushPaint =
  /** A swept nib filled as one shape: crisp and uniform, with no overlap inside the stroke. */
  | { readonly kind: "swept"; readonly nib: InkNib }
  /**
   * Textured dabs laid along the path. `spacing` is the gap between dabs as a fraction of the
   * width. When `radiusSpacing` is present it replaces that approximation: the gap is the dab
   * radius times its base spacing and any radius-dependent spacing response.
   *
   * `alpha` is what one dab deposits at full pressure; `scatter` moves each dab sideways by up to
   * that fraction of the width; `stretch` is the across-to-along ratio of a fixed dab.
   */
  | (InkStampLayer & {
      readonly kind: "stamped";
      /** A second particle system, laid with the primary width's `radius2` output where one exists. */
      readonly secondary?: InkStampLayer;
    });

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
  /** The drawn width at nominal input of one unit of `size`. */
  readonly widthScale: number;
  readonly paint: InkBrushPaint;
  readonly grain?: InkGrain;
  /** Evidence-shaped responses; each response carries the composition operator from its descriptor. */
  readonly dynamics: {
    readonly radius?: readonly InkResponse[];
    readonly radius2?: readonly InkResponse[];
    readonly opacity?: readonly InkResponse[];
    readonly threshold?: readonly InkResponse[];
    readonly edgeWidth?: readonly InkResponse[];
    readonly aspectRatio?: readonly InkResponse[];
    readonly azimuth?: readonly InkResponse[];
  };
  /** Multiplies the opacity response before clamping. */
  readonly baseAlpha: number;
  /** Scales the finished coverage alpha before the stroke colour is applied. */
  readonly blendAlpha?: number;
  /** How the stroke meets what is below it. Multiply lets earlier ink show through, as a highlighter does. */
  readonly blend: "normal" | "multiply";
  /** The opacity a new stroke starts with. */
  readonly defaultOpacity: number;
  /** Lengths of the entry and exit tapers, as multiples of the width. 0 is a blunt end. */
  readonly taper: { readonly start: number; readonly end: number };
  /** Normalized positional smoothing used when no exact v2 smoothing window is present. */
  readonly smoothing: number;
  /** Exact v2 smoothing windows: positions in world units and velocity in seconds. */
  readonly inputSmoothing?: { readonly stylus: number; readonly touch: number; readonly velocity: number };
  /** Transient width growth after each input arrives: duration in seconds and final-relative size delta. */
  readonly animation?: { readonly duration: number; readonly sizeDelta: number };
  /** Time-based opacity feathering at the stroke caps; times are seconds and fades are end-point deltas. */
  readonly feathering?: {
    readonly startCapTime: number;
    readonly startCapFade: number;
    readonly endCapTime: number;
    readonly endCapFade: number;
  };
}

const round: InkNib = { kind: "round" };
const VELOCITY_SCALE = 1 / 5000;

/** The shared smooth force/altitude ramp used by the modern ink descriptors. */
const SMOOTH_POINTS = [[0, 0], [0.25, 0], [0.75, 1], [1, 1]] as const;

const bezier = (input: InkBezierResponse["input"], output: readonly [number, number], points: readonly (readonly [number, number])[], extra: Partial<InkBezierResponse> = {}): InkBezierResponse => ({
  kind: "bezier-points", input, output, points, ...extra,
});

const piecewise = (input: InkPiecewiseResponse["input"], inputStops: readonly number[], outputStops: readonly number[], controls: readonly number[], extra: Partial<InkPiecewiseResponse> = {}): InkPiecewiseResponse => ({
  kind: "piecewise", input, inputStops, outputStops, controls, ...extra,
});

const CRAYON_DIRECTION = [
  [0, 0], [0.2459239130434783, 0.005434782608695676], [0.2745728600543478, 1.001790081521739], [0.5, 1],
  [0.7254271399456522, 0.9982099184782609], [0.7771739130434783, 0], [1, 0],
] as const;

const FOUNTAIN_DIRECTION = [
  [0, 0.5], [0.06, 0.68], [0.16, 1], [0.25, 1], [0.44, 1], [0.56, 0], [0.75, 0], [0.84, 0], [0.94, 0.32], [1, 0.5],
] as const;

const WATERCOLOUR_ALTITUDE = [[0, 0], [0.1, 0.16], [0.56, 1], [1, 1]] as const;
const WATERCOLOUR_RADIUS_VELOCITY = [[0, 0], [0.125, 0], [0.375, 1], [0.5, 1]] as const;
const WATERCOLOUR_OPACITY_VELOCITY = [[0, 1], [0.25, 1], [0, 0], [1, 0]] as const;
const REED_RADIUS_VELOCITY = [
  [0.1236413043478261, 1], [0.1711956521739131, 0.751358695652174], [0.3790760869565217, 0], [0.7649456521739131, 0],
] as const;
const REED_OPACITY_FORCE = [
  [0, 0], [0.1277173913043479, 0.5244565217391304], [0.5692934782608694, 1], [0.8192934782608695, 1],
] as const;
const REED_OPACITY_VELOCITY = [
  [0, 0], [0.1902173913043478, 0], [0.4198369565217391, 0.6861413043478262], [0.5285326086956522, 1],
] as const;
const REED_THRESHOLD_VELOCITY = [
  [0, 1], [0.3084239130434783, 1], [0.3872282608695652, 0], [1, 0],
] as const;
const REED_THRESHOLD_FORCE = [
  [0, 0.4986413043478261], [0.1222826086956522, 0.7364130434782609], [0.2513586956521739, 1], [0.501358695652174, 1],
] as const;
const REED_THRESHOLD_START = [
  [0, 0], [0.33, 0], [0.4507608695652174, 1], [0.7907608695652174, 1],
] as const;
const REED_THRESHOLD_END = [
  [0, 1], [0, 0.3790760869565217], [0.1032608695652174, 0.1766304347826086], [0.2255434782608696, 0],
] as const;
const REED_AZIMUTH = [[0, 0], [0.33, 0.33], [0.66, 0.66], [1, 1]] as const;


const vectorRibbonBrush = (
  id: BrushId,
  label: string,
  texture: InkStampTexture,
  tileLengthRatio: number,
  variants: number,
  sizes: readonly number[],
  defaultSize: number,
  extra: Partial<InkStampLayer> = {},
): InkBrush => ({
  id, label, sizes, defaultSize, widthScale: 1,
  paint: { kind: "stamped", texture, spacing: 0, alpha: 1, scatter: 0, stretch: 1, tileLengthRatio, variants, spin: "travel", ...extra },
  dynamics: {}, baseAlpha: 1, blend: "normal", defaultOpacity: 1,
  taper: { start: 0, end: 0 }, smoothing: 0.35,
});

/**
 * The built-in brushes. Their response shapes, width lists, particle spacing, variant counts,
 * rotations and blend modes are calibrated from observed ink behavior. Ribbon brushes use vector
 * sections reconstructed from supplied brush resources; particle textures remain procedural reconstructions.
 */
export const INK_BRUSHES: Readonly<Record<BrushId, InkBrush>> = {
  basic: vectorRibbonBrush("basic", "Basic", "basicRibbon", 4.667, 1, [1, 2, 4, 6, 10], 4),
  basicRounded: vectorRibbonBrush("basicRounded", "Basic rounded", "basicRoundedRibbon", 4.667, 3, [1, 2, 4, 6, 10], 4, { bodyVariantCount: 1, capStartVariant: 1, capEndVariant: 2, capStartLengthRatio: 0.52, capEndLengthRatio: 0.52 }),
  basicSquare: vectorRibbonBrush("basicSquare", "Basic square", "basicSquareRibbon", 4.667, 3, [1, 2, 4, 6, 10], 4, { bodyVariantCount: 1, capStartVariant: 1, capEndVariant: 2, capStartLengthRatio: 0.501, capEndLengthRatio: 0.501 }),
  chalk: vectorRibbonBrush("chalk", "Chalk", "chalkRibbon", 7.043, 8, [10, 20, 30, 40, 50], 30, { smallWidthThreshold: 5, smallTileLengthRatio: 5.174, bodyVariantCount: 3, smallVariantCount: 3, capStartVariant: 6, capEndVariant: 7, capStartLengthRatio: 1.84, capEndLengthRatio: 1.94 }),
  dryBrush: vectorRibbonBrush("dryBrush", "Dry brush", "dryRibbon", 7.226, 1, [10, 20, 30, 40, 50], 30),
  featheredBrush: vectorRibbonBrush("featheredBrush", "Feathered brush", "featheredRibbon", 7.226, 1, [10, 20, 30, 40, 50], 30),
  pen: {
    id: "pen", label: "Pen", sizes: [1, 2, 4, 6, 10], defaultSize: 4, widthScale: 0.9,
    paint: { kind: "swept", nib: round },
    dynamics: {
      radius: [
        piecewise("velocity", [600, 5000], [1, 2.3464 / 3.0844], [0.06, 0.53, 0.37, 0.88], { baseline: 600, inputKinds: ["touch", "forceTouch"] }),
        piecewise("velocity", [600, 5000], [1, 2.1825 / 2.6], [0.06, 0.53, 0.37, 0.88], { baseline: 600, inputKinds: ["stylus"] }),
        piecewise("force", [0, 3], [1, 1.1], [0.06, 0.53, 0.37, 0.88], { baseline: 0.5 }),
      ],
    },
    baseAlpha: 0.97, blend: "normal", defaultOpacity: 1,
    taper: { start: 0, end: 0 }, smoothing: 0.45,
  },
  fineliner: {
    id: "fineliner", label: "Fineliner", sizes: [0.5, 1, 2, 3, 4], defaultSize: 0.5, widthScale: 1.9,
    paint: { kind: "swept", nib: round }, dynamics: {}, baseAlpha: 1, blend: "normal", defaultOpacity: 1,
    taper: { start: 0, end: 0 }, smoothing: 0.3, inputSmoothing: { stylus: 0.12, touch: 0.16, velocity: 0.05 },
  },
  marker: {
    id: "marker", label: "Marker", sizes: [10, 17, 24, 32, 40], defaultSize: 24, widthScale: 2.1,
    paint: {
      kind: "stamped", texture: "felt", spacing: 0.025,
      radiusSpacing: {
        base: 1.5,
        response: piecewise("velocity", [5, 30], [0.07, 0.03], [0, 0, 1, 1]),
      },
      alpha: 1, scatter: 0, stretch: 0.375, lengthScale: 0.75, variants: 1, adjustEndCapAlpha: true, particleBlend: "add", spin: "user",
    },
    dynamics: {
      radius: [piecewise("altitude", [0.9, 1.1], [1, 1.5], [0, 0, 1, 1], { baseline: 0 })],
      opacity: [piecewise("force", [0, 1], [0.3, 1], [0, 0, 1, 1], { inputKinds: ["stylus"], combine: "add" })],
      aspectRatio: [piecewise("altitude", [0.9, 1.1], [1, 2], [0, 0, 1, 1])],
    },
    baseAlpha: 0.35, blendAlpha: 0.85, blend: "multiply", defaultOpacity: 1,
    taper: { start: 0, end: 0 }, smoothing: 0.4,
    feathering: { startCapTime: 0.1, startCapFade: -0.5, endCapTime: 0.05, endCapFade: 0.4 },
  },
  pencil: {
    id: "pencil", label: "Pencil", sizes: [1, 2, 3, 5, 8], defaultSize: 3, widthScale: 2,
    paint: {
      kind: "stamped", texture: "graphite", spacing: 0,
      radiusSpacing: { base: 0.6, response: piecewise("velocity", [1, 8], [1, 0.1], [0, 1, 0, 1]) },
      alpha: 1, scatter: 0, stretch: 1, variants: 16, spin: "random",
    },
    dynamics: {
      radius: [piecewise("altitude", [0.85, 1.1], [1, 2], [0.42, 0, 0.58, 1], { baseline: 0 })],
      edgeWidth: [piecewise("altitude", [0.85, 1.1], [0, 1.5], [0.42, 0, 0.58, 1], { combine: "add" })],
      opacity: [
        piecewise("velocity", [300, 1000], [0.5, 0.2], [0, 0, 1, 1], { inputKinds: ["touch"], combine: "add" }),
        piecewise("force", [0, 1, 2], [0.03, 0.55, 0.8], [0, 0, 1, 1, 0, 0, 1, 1], { maxOutputStops: [0.03, 0.1, 0.2], inputKinds: ["stylus"], combine: "add" }),
        piecewise("force", [0, 7.5], [0.18, 0.7], [0, 0, 1, 1], { inputScale: 7.5, inputKinds: ["forceTouch"], combine: "add" }),
      ],
    },
    baseAlpha: 2, blend: "normal", defaultOpacity: 1,
    taper: { start: 0, end: 0 }, smoothing: 0.35,
  },
  crayon: {
    id: "crayon", label: "Crayon", sizes: [10, 20, 30, 40, 50], defaultSize: 30, widthScale: 2,
    paint: {
      kind: "stamped", texture: "wax", spacing: 0.042,
      alpha: 0.75, scatter: 0, stretch: 1, variants: 1, particleBlend: "add", spin: "travelRandom", angle: Math.PI / 4,
      mask: { texture: "crayonMask", depth: 1, scale: 0, scaleConstant: 250, movement: 1 },
    },
    dynamics: {
      radius: [
        bezier("force", [0.8934081196784973, 1.187938332557678], SMOOTH_POINTS),
        bezier("altitude", [0.2987377345561981, 1], SMOOTH_POINTS),
        bezier("direction", [0.6157082915306091, 1], CRAYON_DIRECTION),
      ],
      opacity: [bezier("force", [0.09887798130512238, 1], SMOOTH_POINTS, { combine: "add" })],
    },
    baseAlpha: 1, blend: "normal", defaultOpacity: 1,
    taper: { start: 0, end: 0 }, smoothing: 0.3, inputSmoothing: { stylus: 0, touch: 0, velocity: 0.06 },
  },
  fountain: {
    id: "fountain", label: "Fountain pen", sizes: [1.5, 2.5, 4, 8, 14], defaultSize: 4, widthScale: 2.3,
    paint: { kind: "swept", nib: { kind: "oval", aspect: 0.25, angle: "fixed", fixedAngle: 0 } },
    dynamics: {
      radius: [bezier("direction", [0.3, 1], FOUNTAIN_DIRECTION, { maxOutput: [0.15, 1] })],
    },
    baseAlpha: 1, blend: "normal", defaultOpacity: 1,
    taper: { start: 0, end: 0 }, smoothing: 0.6, inputSmoothing: { stylus: 8, touch: 8, velocity: 0.05 },
  },
  calligraphy: {
    id: "calligraphy", label: "Calligraphy", sizes: [5, 12, 18, 29, 40], defaultSize: 29, widthScale: 2.05,
    paint: {
      kind: "stamped", texture: "reed", spacing: 0.027,
      alpha: 1, scatter: 0, stretch: 0.1195652112364769, variants: 6, particleBlend: "add", spin: "user",
      mask: { texture: "reedMask", depth: 0.9252716898918152, scale: 28.40769958496094, scaleConstant: 390.6250305175781, movement: 0.01012447196990252 },
    },
    dynamics: {
      radius: [bezier("velocity", [0.8436687588691711, 1.001277446746826], REED_RADIUS_VELOCITY, { inputScale: VELOCITY_SCALE, combine: "multiply" })],
      opacity: [
        bezier("force", [0, 0.4198369681835175], REED_OPACITY_FORCE, { combine: "multiply" }),
        bezier("velocity", [0, 1], REED_OPACITY_VELOCITY, { inputScale: VELOCITY_SCALE, combine: "multiplyTowardsOne" }),
      ],
      threshold: [
        bezier("velocity", [0.5366848111152649, 1], REED_THRESHOLD_VELOCITY, { inputScale: VELOCITY_SCALE, combine: "multiplyTowardsOne" }),
        bezier("durationToEnd", [0.1928471177816391, 1], REED_THRESHOLD_END, { maxInput: [0, 0.4172510504722595], combine: "max" }),
        bezier("force", [0.3008415102958679, 1], REED_THRESHOLD_FORCE, { combine: "multiplyTowardsOne" }),
        bezier("durationToStart", [0, 1], REED_THRESHOLD_START, { combine: "multiply" }),
      ],
      azimuth: [bezier("inkAzimuth", [0, Math.PI * 2], REED_AZIMUTH, { combine: "multiply" })],
    },
    baseAlpha: 1, blend: "multiply", defaultOpacity: 0.9,
    taper: { start: 0, end: 0 }, smoothing: 0.55, inputSmoothing: { stylus: 10.44608688354492, touch: 11.57304382324219, velocity: 0.02418478392064571 },
    animation: { duration: 0.07336956262588501, sizeDelta: -0.09239131212234497 },
  },
  watercolor: {
    id: "watercolor", label: "Watercolor", sizes: [10, 20, 40, 60, 80], defaultSize: 40, widthScale: 1.7,
    paint: {
      kind: "stamped", texture: "wash", spacing: 0.185, radiusSpacing: { base: 0.37 },
      alpha: 1, scatter: 0, stretch: 1, variants: 1, particleBlend: "add", spin: "random",
      secondary: {
        texture: "washCore", spacing: 0.115, radiusSpacing: { base: 0.23 },
        alpha: 1, scatter: 0, stretch: 1, variants: 1, particleBlend: "max", spin: "random",
      },
    },
    dynamics: {
      radius: [
        bezier("force", [0.4025245308876038, 1], SMOOTH_POINTS),
        bezier("altitude", [0.5, 1.333], WATERCOLOUR_ALTITUDE),
        bezier("velocity", [0.5007012486457825, 1], WATERCOLOUR_RADIUS_VELOCITY, { inputScale: VELOCITY_SCALE, inputKinds: ["stylus"] }),
      ],
      radius2: [
        bezier("force", [0.3183730840682983, 0.8709677457809448], SMOOTH_POINTS),
        bezier("altitude", [0.32, 1.333], WATERCOLOUR_ALTITUDE),
        bezier("velocity", [0.4137447476387024, 1.00280499458313], WATERCOLOUR_RADIUS_VELOCITY, { inputScale: VELOCITY_SCALE, inputKinds: ["stylus"] }),
      ],
      opacity: [
        bezier("force", [0, 0.2377279102802277], SMOOTH_POINTS, { combine: "add" }),
        bezier("velocity", [0, 0.191444605588913], WATERCOLOUR_OPACITY_VELOCITY, { inputScale: VELOCITY_SCALE, inputKinds: ["stylus"], combine: "add" }),
      ],
    },
    baseAlpha: 3.2, blend: "multiply", defaultOpacity: 1,
    taper: { start: 0, end: 0 }, smoothing: 0.25, inputSmoothing: { stylus: 0.12, touch: 0.16, velocity: 0.1072931289672852 },
    animation: { duration: 0.1591865420341492, sizeDelta: -0.8415147066116333 },
  },
};

/** The brushes in the order a picker shows them. */
export const INK_BRUSH_ORDER: readonly BrushId[] = ["pen", "fineliner", "marker", "pencil", "crayon", "fountain", "calligraphy", "watercolor", "basic", "basicRounded", "basicSquare", "chalk", "dryBrush", "featheredBrush"];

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
  if (paint.spin === "fixed" || paint.spin === "user") return { kind: "oval", aspect: paint.stretch, angle: paint.spin === "user" ? "user" : "fixed", fixedAngle: paint.angle ?? 0 };
  return round;
}
