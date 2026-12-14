import type { InkBrushPaint, InkStampLayer } from "./brushes";
import { hash01 } from "./random";
import { responseInputValue } from "./responses";
import type { InkSample } from "./types";

/** How many variants of each dab texture there are; a stamp picks one by its hash. */
export const STAMP_VARIANTS = 4;

/** One textured dab. */
export interface InkStamp {
  readonly x: number;
  readonly y: number;
  /** Across the path, world units. */
  readonly width: number;
  /** Along the path, world units. */
  readonly length: number;
  readonly rotation: number;
  /** 0..1 before the stroke's opacity. */
  readonly alpha: number;
  readonly variant: number;
  /** Particle threshold used by the fragment response. */
  readonly threshold: number;
  /** Random mask tile offset, for masks whose descriptor randomises their origin. */
  readonly maskX: number;
  readonly maskY: number;
  /** Horizontal texture range within the variant, used to bend long ribbon tiles along the path. */
  readonly uvStart: number;
  readonly uvEnd: number;
  /** Dynamic texture aspect ratio from the stroke point, independent of the quad dimensions. */
  readonly aspect: number;
  /** Whether the particle kernel adjusts alpha at stroke endpoints. */
  readonly adjustEndCapAlpha: boolean;
  /** 1 for the first particle of a stroke; the packer marks the terminal particle as 2. */
  readonly endpoint: number;
  /** 0 for the primary particle system, 1 for the secondary one. */
  readonly layer: 0 | 1;
}

type StampedPaint = Extract<InkBrushPaint, { kind: "stamped" }>;

/**
 * Lays dabs along samples as they arrive. It remembers where it stopped, so calling `walk` after
 * each new sample emits only the new dabs, and the dabs it emits are the ones a single walk over
 * the finished samples would have emitted up to that point.
 */
export interface InkStampWalker {
  /** Emits every dab between where the walk stopped and sample `upTo - 1`. */
  walk(samples: readonly InkSample[], upTo: number, emit: (stamp: InkStamp) => void, terminal?: boolean): void;
  /** How many dabs have been emitted. */
  readonly count: number;
  /**
   * A copy that carries on from here without moving this walker, over an array whose first sample
   * is sample `rebase` of the one walked so far. Use it for dabs that will be thrown away.
   */
  fork(rebase: number): InkStampWalker;
}

const TAU = Math.PI * 2;

/** Circular interpolation matching the particle kernel's wrap-aware azimuth interpolation. */
function interpolateAngle(a: number, b: number, t: number): number {
  let end = b;
  if (Math.abs(b - a) > Math.PI) end = a > b ? b + TAU : b - TAU;
  return a + (end - a) * t;
}

interface WalkState { segment: number; offset: number; count: number; started: boolean }

/** A walker for one stroke painted with `paint` and seeded with `seed`. */
export function createStampWalker(paint: StampedPaint, seed: number, nibAngle = 0): InkStampWalker {
  const primary = layerWalker(paint, seed, { segment: 0, offset: 0, count: 0, started: false }, 0, nibAngle);
  if (paint.secondary === undefined) return primary;
  const secondary = layerWalker(paint.secondary, seed + 911, { segment: 0, offset: 0, count: 0, started: false }, 1, nibAngle);
  return composeWalkers(primary, secondary);
}

function composeWalkers(primary: InkStampWalker, secondary: InkStampWalker, progress = 0): InkStampWalker {
  return {
    get count() { return primary.count + secondary.count; },
    fork(rebase) { return composeWalkers(primary.fork(rebase), secondary.fork(rebase), Math.max(0, progress - rebase)); },
    walk(samples, upTo, emit, terminal) {
      const end = Math.min(upTo, samples.length);
      // Interleave the two particle systems one path segment at a time. The emission order is then
      // a property of the stroke, not of how many pointer batches happened to arrive in a frame.
      while (progress < end) {
        progress += 1;
        primary.walk(samples, progress, emit, false);
        secondary.walk(samples, progress, emit, false);
      }
      if (terminal) {
        primary.walk(samples, end, emit, true);
        secondary.walk(samples, end, emit, true);
      }
    },
  };
}

function layerWalker(layer: InkStampLayer, seed: number, state: WalkState, layerIndex: 0 | 1, nibAngle: number): InkStampWalker {
  let { segment, offset, count, started } = state;
  const widthOf = (sample: InkSample): number => layerIndex === 1 ? sample.width2 ?? sample.width : sample.width;

  const cap = (sample: InkSample, width: number, angle: number, start: boolean, emit: (stamp: InkStamp) => void): void => {
    const variant = start ? layer.capStartVariant : layer.capEndVariant;
    const ratio = start ? layer.capStartLengthRatio : layer.capEndLengthRatio;
    if (variant === undefined || ratio === undefined) return;
    const length = width * ratio;
    const direction = start ? -1 : 1;
    // Caps butt against the first body slice; overlap slightly so both antialiased edges cannot
    // leave a vertical seam at the joint.
    const overlap = Math.min(0.5, width * 0.04);
    emit({
      x: sample.x + Math.cos(angle) * (length / 2 - overlap) * direction,
      y: sample.y + Math.sin(angle) * (length / 2 - overlap) * direction,
      width,
      length,
      rotation: angle,
      alpha: layer.alpha * sample.alpha,
      variant,
      threshold: sample.threshold ?? 0,
      maskX: 0,
      maskY: 0,
      uvStart: -1,
      uvEnd: 1,
      aspect: sample.aspectRatio ?? 1,
      adjustEndCapAlpha: layer.adjustEndCapAlpha === true,
      endpoint: 0,
      layer: layerIndex,
    });
  };

  const stamp = (sample: InkSample, x: number, y: number, width: number, alpha: number, angle: number, emit: (stamp: InkStamp) => void): void => {
    const n = count;
    count += 1;
    const side = (hash01(seed, n, 1) - 0.5) * 2 * layer.scatter * width;
    const fixed = layer.spin === "fixed" || layer.spin === "user" || layer.spin === "travelPerpendicular";
    const size = width * (layer.lengthScale ?? 1);
    // Without measured stylus azimuth the input pipeline synthesises it from travel direction.
    // A nonzero host-selected nib angle remains an explicit override.
    const azimuth = sample.azimuth ?? (nibAngle === 0 ? angle : nibAngle);
    // Stylus azimuth uses the source input's opposite rotational handedness from canvas rotation.
    const userRotation = sample.azimuth === undefined ? azimuth : -azimuth;
    const rotation = layer.spin === "user" ? userRotation : layer.spin === "fixed" ? layer.angle ?? 0 : layer.spin === "random" ? hash01(seed, n, 3) * TAU : layer.spin === "travelRandom" ? angle + hash01(seed, 0, 3) * TAU : layer.spin === "travelPerpendicular" ? angle + Math.PI / 2 : angle;
    const variants = Math.max(1, layer.variants ?? STAMP_VARIANTS);
    const aspect = sample.aspectRatio ?? 1;
    const edgeRandom = Math.min(1, hash01(seed, n, 9) * 0.5);
    const edge = (sample.edgeWidth ?? 0) * edgeRandom * (2 * edgeRandom) * (3 - 2 * edgeRandom);
    if (layer.tileLengthRatio !== undefined) {
      const slices = 16;
      const slice = n % slices;
      const tile = Math.floor(n / slices);
      const small = layer.smallWidthThreshold !== undefined && width < layer.smallWidthThreshold && layer.smallTileLengthRatio !== undefined;
      const ratio = small ? layer.smallTileLengthRatio! : layer.tileLengthRatio;
      const bodyVariants = Math.max(1, layer.bodyVariantCount ?? variants);
      const localVariants = small ? Math.max(1, layer.smallVariantCount ?? bodyVariants) : bodyVariants;
      const variantBase = small ? bodyVariants : 0;
      const length = size * ratio / slices;
      emit({
        x: x - Math.sin(angle) * (side + edge) + Math.cos(angle) * length / 2,
        y: y + Math.cos(angle) * (side + edge) + Math.sin(angle) * length / 2,
        width: size,
        length: length + 0.15,
        rotation,
        alpha: layer.alpha * alpha,
        variant: variantBase + Math.min(localVariants - 1, Math.floor(hash01(seed, tile, 5) * localVariants)),
        threshold: sample.threshold ?? 0,
        maskX: hash01(seed, tile, 11),
        maskY: hash01(seed, tile, 13),
        uvStart: slice / slices,
        uvEnd: (slice + 1) / slices,
        aspect,
        adjustEndCapAlpha: layer.adjustEndCapAlpha === true,
        endpoint: layer.adjustEndCapAlpha === true && n === 0 ? 1 : 0,
        layer: layerIndex,
      });
      return;
    }
    emit({
      x: x - Math.sin(angle) * (side + edge),
      y: y + Math.cos(angle) * (side + edge),
      width: fixed ? size * layer.stretch : size,
      length: fixed ? size : size * layer.stretch,
      rotation,
      alpha: layer.alpha * alpha,
      variant: Math.min(variants - 1, Math.floor(hash01(seed, n, 5) * variants)),
      threshold: sample.threshold ?? 0,
      maskX: hash01(seed, 0, 11),
      maskY: hash01(seed, 0, 13),
      uvStart: -1,
      uvEnd: 1,
      aspect,
      adjustEndCapAlpha: layer.adjustEndCapAlpha === true,
      endpoint: layer.adjustEndCapAlpha === true && n === 0 ? 1 : 0,
      layer: layerIndex,
    });
  };

  const spacingFor = (width: number): number => {
    if (layer.tileLengthRatio !== undefined) {
      const small = layer.smallWidthThreshold !== undefined && width < layer.smallWidthThreshold && layer.smallTileLengthRatio !== undefined;
      return Math.max(0.25, width * (small ? layer.smallTileLengthRatio! : layer.tileLengthRatio) / 16);
    }
    if (layer.radiusSpacing === undefined) return layer.spacing * width;
    const radius = width / 2;
    const scale = layer.radiusSpacing.response === undefined ? 1 : responseInputValue(layer.radiusSpacing.response, radius);
    return radius * layer.radiusSpacing.base * scale;
  };

  return {
    get count() { return count; },
    fork(rebase) {
      return layerWalker(layer, seed, { segment: Math.max(0, segment - rebase), offset, count, started }, layerIndex, nibAngle);
    },
    walk(samples, upTo, emit, terminal = false) {
      const end = Math.min(upTo, samples.length);
      if (end === 0) return;
      if (!started) {
        started = true;
        const first = samples[0]!;
        const firstAngle = samples[1]?.angle ?? first.angle;
        cap(first, widthOf(first), firstAngle, true, emit);
        stamp(first, first.x, first.y, widthOf(first), first.alpha, firstAngle, emit);
        offset = Math.max(0.25, spacingFor(widthOf(first)));
      }
      while (segment + 1 < end) {
        const a = samples[segment]!;
        const b = samples[segment + 1]!;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        while (offset <= length) {
          const t = length === 0 ? 0 : offset / length;
          const widthA = widthOf(a), widthB = widthOf(b);
          const width = widthA + (widthB - widthA) * t;
          const interpolated: InkSample = {
            ...b,
            threshold: (a.threshold ?? 0) + ((b.threshold ?? 0) - (a.threshold ?? 0)) * t,
            edgeWidth: (a.edgeWidth ?? 0) + ((b.edgeWidth ?? 0) - (a.edgeWidth ?? 0)) * t,
            aspectRatio: (a.aspectRatio ?? 1) + ((b.aspectRatio ?? 1) - (a.aspectRatio ?? 1)) * t,
            ...(a.azimuth !== undefined || b.azimuth !== undefined ? { azimuth: interpolateAngle(a.azimuth ?? b.azimuth ?? 0, b.azimuth ?? a.azimuth ?? 0, t) } : {}),
          };
          stamp(interpolated, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, width, a.alpha + (b.alpha - a.alpha) * t, b.angle, emit);
          offset += Math.max(0.25, spacingFor(width));
        }
        offset -= length;
        segment += 1;
      }
      if (terminal) {
        const last = samples[end - 1]!;
        cap(last, widthOf(last), last.angle, false, emit);
      }
    },
  };
}
