import type { InkBrushPaint } from "./brushes";
import { hash01 } from "./random";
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
}

type StampedPaint = Extract<InkBrushPaint, { kind: "stamped" }>;

/**
 * Lays dabs along samples as they arrive. It remembers where it stopped, so calling `walk` after
 * each new sample emits only the new dabs, and the dabs it emits are the ones a single walk over
 * the finished samples would have emitted up to that point.
 */
export interface InkStampWalker {
  /** Emits every dab between where the walk stopped and sample `upTo - 1`. */
  walk(samples: readonly InkSample[], upTo: number, emit: (stamp: InkStamp) => void): void;
  /** How many dabs have been emitted. */
  readonly count: number;
  /**
   * A copy that carries on from here without moving this walker, over an array whose first sample
   * is sample `rebase` of the one walked so far. Use it for dabs that will be thrown away.
   */
  fork(rebase: number): InkStampWalker;
}

const TAU = Math.PI * 2;

/** A walker for one stroke painted with `paint` and seeded with `seed`. */
export function createStampWalker(paint: StampedPaint, seed: number): InkStampWalker {
  return walkerFrom(paint, seed, { segment: 0, offset: 0, count: 0, started: false });
}

interface WalkState { segment: number; offset: number; count: number; started: boolean }

function walkerFrom(paint: StampedPaint, seed: number, state: WalkState): InkStampWalker {
  let { segment, offset, count, started } = state;

  const stamp = (x: number, y: number, width: number, alpha: number, angle: number, emit: (stamp: InkStamp) => void): void => {
    const n = count;
    count += 1;
    const side = (hash01(seed, n, 1) - 0.5) * 2 * paint.scatter * width;
    const fixed = paint.spin === "fixed";
    // Small size jitter: dabs that vary much scallop the stroke's outline. A held nib has none.
    const size = fixed ? width : width * (0.95 + 0.1 * hash01(seed, n, 2));
    const rotation = fixed ? paint.angle ?? 0 : paint.spin === "random" ? hash01(seed, n, 3) * TAU : angle + (hash01(seed, n, 3) - 0.5) * 0.06;
    emit({
      x: x - Math.sin(angle) * side,
      y: y + Math.cos(angle) * side,
      width: fixed ? size * paint.stretch : size,
      length: fixed ? size : size * paint.stretch,
      rotation,
      alpha: paint.alpha * alpha * (0.8 + 0.4 * hash01(seed, n, 4)),
      variant: Math.min(STAMP_VARIANTS - 1, Math.floor(hash01(seed, n, 5) * STAMP_VARIANTS)),
    });
  };

  return {
    get count() { return count; },
    fork(rebase) {
      return walkerFrom(paint, seed, { segment: Math.max(0, segment - rebase), offset, count, started });
    },
    walk(samples, upTo, emit) {
      const end = Math.min(upTo, samples.length);
      if (end === 0) return;
      if (!started) {
        started = true;
        const first = samples[0]!;
        stamp(first.x, first.y, first.width, first.alpha, samples[1]?.angle ?? first.angle, emit);
        offset = Math.max(0.25, paint.spacing * first.width);
      }
      while (segment + 1 < end) {
        const a = samples[segment]!;
        const b = samples[segment + 1]!;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        while (offset <= length) {
          const t = length === 0 ? 0 : offset / length;
          const width = a.width + (b.width - a.width) * t;
          stamp(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, width, a.alpha + (b.alpha - a.alpha) * t, b.angle, emit);
          offset += Math.max(0.25, paint.spacing * width);
        }
        offset -= length;
        segment += 1;
      }
    },
  };
}
