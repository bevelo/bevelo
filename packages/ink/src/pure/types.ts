// The ink data model. Everything here is plain, immutable data that can be stored,
// synced and compared; the live layer turns it into pixels.

/** A position in world units. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** An axis-aligned box in world units. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The input modality a pointer sample came from. */
export type InkInputKind = "stylus" | "touch" | "forceTouch";

/** One pointer sample as the host read it, already in world units. */
export interface InkInput extends Point {
  /** Milliseconds on any monotonic clock; only differences are used. */
  readonly time: number;
  /** 0..1. Absent for a mouse, which has no pressure; the brush then draws at its nominal width. */
  readonly pressure?: number;
  /** Radians the stylus leans away from upright: 0 is upright, π/2 lies flat. */
  readonly tilt?: number;
  /** Radians around the stylus axis, when the platform provides them. */
  readonly azimuth?: number;
  /** Input modality; absent samples are inferred from whether stylus-only channels exist. */
  readonly kind?: InkInputKind;
}

/** One point of a finished stroke: where the nib was and what it laid down there. */
export interface InkSample extends Point {
  /** Milliseconds since the stroke began. */
  readonly time: number;
  /** Full width of the primary particle/nib at this point, in world units. */
  readonly width: number;
  /** Full width of a brush's secondary particle system, absent when it follows `width`. */
  readonly width2?: number;
  /** 0..1, how much pigment this point deposits. */
  readonly alpha: number;
  /** Direction of travel in radians. */
  readonly angle: number;
  /** Particle threshold at this point, for brushes whose texture edge is dynamic. */
  readonly threshold?: number;
  /** Lateral graphite edge width in world units. */
  readonly edgeWidth?: number;
  /** Dynamic particle aspect ratio where the descriptor makes it input-dependent. */
  readonly aspectRatio?: number;
  /** Azimuth output in radians. */
  readonly azimuth?: number;
}

/** The brushes this package draws. */
export type BrushId = "pen" | "fineliner" | "marker" | "pencil" | "crayon" | "fountain" | "calligraphy" | "watercolor" | "basic" | "basicRounded" | "basicSquare" | "chalk" | "dryBrush" | "featheredBrush";

/** A pixel-eraser pass over one stroke: the area under `path` at `width` is cut away. */
export interface InkErasure {
  readonly id: string;
  readonly path: readonly Point[];
  readonly width: number;
}

/** A freehand stroke. A new object is a new stroke as far as caches are concerned. */
export interface InkStroke {
  readonly id: string;
  readonly brush: BrushId;
  /** CSS colour. */
  readonly color: string;
  /** 0..1, applied to the whole stroke so it never darkens where it crosses itself. */
  readonly opacity: number;
  /** Nominal width in world units, one of the brush's sizes or any other. */
  readonly size: number;
  /** Radians. The angle of a flat or oval nib for brushes whose nib angle is the user's choice. */
  readonly nibAngle: number;
  /** Seeds the stroke's texture so it repaints identically everywhere. */
  readonly seed: number;
  readonly samples: readonly InkSample[];
  /** Strokes sharing a group move, select and recolour together. */
  readonly group?: string;
  readonly erasures?: readonly InkErasure[];
}

/** A paint-bucket fill: closed rings painted even-odd, so islands inside stay open. */
export interface InkFill {
  readonly id: string;
  readonly color: string;
  readonly opacity: number;
  readonly rings: readonly (readonly Point[])[];
  readonly bounds: Rect;
  readonly group?: string;
}

/** A straightedge laid on the board; strokes near its edge are pulled onto it. */
export interface InkRuler {
  readonly center: Point;
  /** Radians. */
  readonly angle: number;
  /** World units of usable edge. */
  readonly length: number;
}

/** A 2D affine transform, in the same order as `DOMMatrix` (a b c d e f). */
export interface InkMatrix {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}
