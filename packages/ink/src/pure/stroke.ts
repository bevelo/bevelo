import type { InkBrush } from "./brushes";
import type { InkInput, InkSample } from "./types";

/** How a builder filters its input. */
export interface InkStrokeBuilderOptions {
  /**
   * Samples closer than this many world units to the previous one are merged into it. Pass the
   * size of a device pixel in world units so a zoomed-in stroke keeps its detail.
   */
  readonly minDistance?: number;
}

/**
 * Turns pointer input into samples while the stroke is drawn.
 *
 * Every value a sample holds depends only on input already seen, so a sample never changes after
 * `add` returns it: a live renderer can paint each one once. The exit taper is the exception (a
 * stroke's end is not known until the pointer lifts) and is applied by `finish`.
 */
export interface InkStrokeBuilder {
  /** Adds one input sample. Returns the number of samples now in the stroke. */
  add(input: InkInput): number;
  /** The samples so far, entry taper applied, exit taper not. */
  readonly samples: readonly InkSample[];
  /** The finished samples: the last input reached exactly and the exit taper applied. */
  finish(): InkSample[];
}

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Speeds, in world units per millisecond, between which a brush thins from none to fully. */
const SLOW = 0.3;
const FAST = 3.5;
/** The narrowest a taper pinches a stroke, as a fraction of its width there. */
const TAPER_FLOOR = 0.18;
/** Pressure a mouse is treated as having: the brush's nominal width and deposit. */
const NO_PRESSURE = 0.5;

/** A builder for one stroke of `brush` at nominal width `size`. */
export function createStrokeBuilder(brush: InkBrush, size: number, options: InkStrokeBuilderOptions = {}): InkStrokeBuilder {
  const minDistance = Math.max(0, options.minDistance ?? 0.35);
  const follow = 1 - brush.smoothing * 0.85;
  const samples: InkSample[] = [];
  let start = 0;
  let speed = 0;
  let arc = 0;
  let lastInput: InkInput | undefined;

  const widthAt = (input: InkInput, distance: number, angle: number): { width: number; alpha: number } => {
    const pressure = clamp01(input.pressure ?? NO_PRESSURE);
    const lean = Math.sin(clamp01((input.tilt ?? 0) / (Math.PI / 2)) * (Math.PI / 2)) ** 2;
    const pressureFactor = Math.max(0.1, 1 + brush.pressureWidth * (pressure * 2 - 1));
    const speedFactor = 1 - brush.speedThinning * smoothstep(SLOW, FAST, speed);
    const tiltFactor = 1 + brush.tiltWidth * lean;
    // Down the page the nib is pressed and spread; going up it skates on one tine.
    const stroke = brush.downstroke === undefined ? 1 : 1 - brush.downstroke * (1 - smoothstep(-0.35, 0.75, Math.sin(angle)));
    const entry = brush.taper.start > 0 ? TAPER_FLOOR + (1 - TAPER_FLOOR) * smoothstep(0, brush.taper.start * size, distance) : 1;
    const alpha = clamp01(1 - brush.pressureAlpha * (1 - Math.min(1, pressure / 0.7))) * (1 - (brush.tiltWidth > 0 ? 0.5 * lean : 0));
    return { width: Math.max(0.05, size * brush.widthScale * pressureFactor * speedFactor * tiltFactor * stroke * entry), alpha };
  };

  const push = (x: number, y: number, input: InkInput): void => {
    const previous = samples.at(-1);
    const angle = previous === undefined ? Math.PI / 2 : Math.atan2(y - previous.y, x - previous.x);
    const { width, alpha } = widthAt(input, arc, angle);
    const smoothedWidth = previous === undefined ? width : previous.width + (width - previous.width) * 0.5;
    samples.push({ x, y, time: input.time - start, width: smoothedWidth, alpha, angle });
  };

  return {
    get samples() { return samples; },
    add(input) {
      if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) return samples.length;
      const previous = samples.at(-1);
      if (previous === undefined) {
        start = Number.isFinite(input.time) ? input.time : 0;
        lastInput = input;
        push(input.x, input.y, input);
        return samples.length;
      }
      const x = previous.x + (input.x - previous.x) * follow;
      const y = previous.y + (input.y - previous.y) * follow;
      const distance = Math.hypot(x - previous.x, y - previous.y);
      const elapsed = Math.max(1, input.time - start - previous.time);
      lastInput = input;
      if (distance < minDistance) return samples.length;
      speed += (distance / elapsed - speed) * 0.35;
      arc += distance;
      push(x, y, input);
      return samples.length;
    },
    finish() {
      const out = [...samples];
      const last = out.at(-1);
      if (last !== undefined && lastInput !== undefined) {
        const gap = Math.hypot(lastInput.x - last.x, lastInput.y - last.y);
        if (gap > 1e-3) {
          arc += gap;
          const angle = Math.atan2(lastInput.y - last.y, lastInput.x - last.x);
          const { width, alpha } = widthAt(lastInput, arc, angle);
          out.push({
            x: lastInput.x, y: lastInput.y, time: Math.max(last.time, lastInput.time - start),
            width: last.width + (width - last.width) * 0.5, alpha, angle,
          });
        }
      }
      if (out.length > 1) out[0] = { ...out[0]!, angle: out[1]!.angle };
      const exit = brush.taper.end * size;
      if (exit > 0 && out.length > 1) {
        let fromEnd = 0;
        for (let index = out.length - 1; index >= 0; index -= 1) {
          const sample = out[index]!;
          if (index < out.length - 1) {
            const next = out[index + 1]!;
            fromEnd += Math.hypot(next.x - sample.x, next.y - sample.y);
          }
          if (fromEnd >= exit) break;
          out[index] = { ...sample, width: sample.width * (TAPER_FLOOR + (1 - TAPER_FLOOR) * smoothstep(0, exit, fromEnd)) };
        }
      }
      return out;
    },
  };
}

/** The finished samples for a whole recorded input sequence; the one-shot form of the builder. */
export function buildSamples(inputs: readonly InkInput[], brush: InkBrush, size: number, options?: InkStrokeBuilderOptions): InkSample[] {
  const builder = createStrokeBuilder(brush, size, options);
  for (const input of inputs) builder.add(input);
  return builder.finish();
}
