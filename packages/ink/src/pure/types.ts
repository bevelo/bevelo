// Shared ink data model: input samples, brush definitions and renderer-independent plans.
// @experimental — may change in any minor release.

/** The built-in brush family. */
export type InkBrushId =
  | "basic"
  | "basicRounded"
  | "basicSquare"
  | "pen"
  | "pencil"
  | "crayon"
  | "calligraphy"
  | "chalk"
  | "dryBrush"
  | "featheredBrush";

/** The input device that produced a sample. */
export type InkInputType = "pen" | "touch" | "mouse" | "unknown";

/** One pointer sample in world units. Time is milliseconds and angles are radians. */
export interface InkInputPoint {
  readonly x: number;
  readonly y: number;
  readonly time?: number;
  readonly pressure?: number;
  readonly altitude?: number;
  readonly azimuth?: number;
  readonly inputType?: InkInputType;
}

/** A complete authored stroke. Rendering is deterministic for the same data. */
export interface InkStroke {
  readonly brush: InkBrushId;
  readonly color: string;
  readonly width: number;
  readonly points: readonly InkInputPoint[];
  readonly seed?: number;
  readonly lineEnd?: InkLineEndKind;
  readonly startLineEnd?: InkLineEndKind;
  readonly opacity?: number;
}

/** One normalized control point of a response curve. */
export interface InkCurvePoint {
  readonly x: number;
  readonly y: number;
}

/** Inputs a response curve can read. */
export type InkCurveInput = "force" | "altitude" | "azimuth" | "velocity" | "direction" | "durationToStart" | "durationToEnd";

/** How successive response values are combined. */
export type InkCurveMath = "multiply" | "multiplyTowardsOne" | "max";

/** A normalized response curve, mapped into an output range. */
export interface InkResponseCurve {
  readonly input: InkCurveInput;
  readonly controls: readonly InkCurvePoint[];
  readonly output: readonly [number, number];
  readonly math?: InkCurveMath;
  readonly maxInput?: readonly [number, number];
}

/** Smoothing coefficients for position and dynamic inputs. */
export interface InkSmoothing {
  readonly stylus: number;
  readonly touch: number;
  readonly velocity: number;
  readonly direction: number;
  readonly radius: number;
}

/** Per-sample dynamic response of a brush. */
export interface InkDynamics {
  readonly radius: readonly InkResponseCurve[];
  readonly opacity: readonly InkResponseCurve[];
  readonly radius2: readonly InkResponseCurve[];
  readonly threshold: readonly InkResponseCurve[];
  readonly aspectRatio: readonly InkResponseCurve[];
  readonly edgeWidth: readonly InkResponseCurve[];
}

/** Texture generation and tiling semantics for a stamp brush. */
export interface InkTextureSpec {
  readonly tileRatio: number;
  readonly smallTileRatio: number;
  readonly smallWidthThreshold: number;
  readonly variants: number;
  readonly smallVariants: number;
  readonly grain: number;
  readonly fiber: number;
  readonly edgeNoise: number;
  readonly edgeFade: number;
  readonly density: number;
  readonly randomRotation: boolean;
  readonly initialRandomOffset: boolean;
  readonly maskMovement: number;
  readonly maskScale: number;
  readonly maskDepth: number;
  readonly blendMode: "sourceOver" | "multiply";
  readonly particleBlendMode: "add" | "max";
  readonly fixedTileWidth: boolean;
  readonly startRatio?: number;
  readonly endRatio?: number;
}

/** Vector stroke rendering semantics. */
export interface InkVectorRendering {
  readonly kind: "vector";
  readonly cap: "butt" | "round" | "square";
  readonly taperStart: number;
  readonly taperEnd: number;
  readonly thinning: number;
  readonly nibAngle?: number;
  readonly nibScale?: number;
  readonly fixedWidth?: boolean;
}

/** Texture stamp rendering semantics. */
export interface InkTextureRendering {
  readonly kind: "texture";
  readonly texture: InkTextureSpec;
  readonly cap: "butt" | "round" | "square";
}

/** How a brush paints. */
export type InkRendering = InkVectorRendering | InkTextureRendering;

/** A complete brush definition. Widths are nominal world units. */
export interface InkBrushDefinition {
  readonly id: InkBrushId;
  readonly label: string;
  readonly defaultWidth: number;
  readonly minWidth: number;
  readonly maxWidth: number;
  readonly rendering: InkRendering;
  readonly dynamics: InkDynamics;
  readonly smoothing: InkSmoothing;
  readonly supportsCombiningStrokes: boolean;
}

/** The supported line-end marker geometry families. */
export type InkLineEndKind =
  | "line"
  | "filledArrow"
  | "simpleArrow"
  | "openArrow"
  | "invertedArrow"
  | "filledSquare"
  | "openSquare"
  | "filledCircle"
  | "openCircle"
  | "filledDiamond";

/** A synthesized sample with every dynamic quantity resolved. */
export interface InkSample {
  readonly x: number;
  readonly y: number;
  readonly time: number;
  readonly force: number;
  readonly altitude: number;
  readonly azimuth: number;
  readonly velocity: number;
  readonly direction: number;
  readonly radius: number;
  readonly radius2: number;
  readonly opacity: number;
  readonly aspectRatio: number;
  readonly edgeWidth: number;
  readonly threshold: number;
  readonly distance: number;
}

/** A positioned texture stamp along a stroke. */
export interface InkStamp {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly length: number;
  readonly width: number;
  readonly opacity: number;
  readonly variant: number;
  readonly small: boolean;
  readonly maskOffset: number;
  readonly rotation: number;
  readonly role: "start" | "middle" | "end";
  readonly startDistance: number;
  readonly endDistance: number;
  readonly textureStart: number;
  readonly textureEnd: number;
}

/** A polygon in world units. */
export interface InkPolygon {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly opacity: number;
}

/** A line-end marker instance in world units. */
export interface InkLineEndInstance {
  readonly kind: InkLineEndKind;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly width: number;
  readonly atStart: boolean;
}

/** Renderer-independent paint data for one stroke. */
export interface InkPaintPlan {
  readonly brush: InkBrushDefinition;
  readonly color: string;
  readonly width: number;
  readonly opacity: number;
  readonly samples: readonly InkSample[];
  readonly polygons: readonly InkPolygon[];
  readonly stamps: readonly InkStamp[];
  readonly lineEnds: readonly InkLineEndInstance[];
  readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** A grayscale alpha texture tile. */
export interface InkTextureTile {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Generated tiles for one brush and size. */
export interface InkTextureSet {
  readonly brush: InkBrushId;
  readonly tiles: readonly InkTextureTile[];
  readonly smallTiles: readonly InkTextureTile[];
}
