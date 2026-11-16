// Piecewise interpolation over a progress axis.
//
// A keyframe list is data, not a machine: sampling it is a pure function of
// (frames, progress), so a motion can be built from design tokens (a spring, an
// easing, a hand-tuned multi-stop curve) and still be tested by calling one
// function. The alternative — each keyframe owning a timer — needs a clock per
// segment and cannot be sampled backwards.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { linear, type Easing } from "./easing";
import { DEFAULT_SPRING, springEasing, type SpringConfig } from "./spring";

/**
 * One stop on the progress axis. `easing` shapes the segment that *starts* here;
 * the last frame's easing is never used because there is no segment after it.
 */
export interface Keyframe {
  /** Position on the timeline, 0..1. Must increase strictly from frame to frame. */
  readonly at: number;
  /** Value to show at `at`. */
  readonly value: number;
  /** Curve for the segment leaving this frame. Defaults to linear. */
  readonly easing?: Easing;
}

/**
 * Samples a keyframe list at `progress`.
 *
 * Progress outside 0..1 clamps to the first/last value; progress before the first
 * frame holds the first value (which is how a keyframe list expresses a delay) and
 * progress exactly on a frame returns that frame's value without interpolation, so
 * a motion that ends at the target ends *on* the target.
 *
 * Throws a RangeError for an empty or malformed list (unsorted `at`, values outside
 * 0..1, last frame not at 1) and for a non-finite progress: silently returning a
 * plausible number for bad data is how broken animations ship.
 */
export function sampleFrames(frames: readonly Keyframe[], progress: number): number {
  if (!Number.isFinite(progress)) {
    throw new RangeError(`sampleFrames needs a finite progress, received ${progress}`);
  }
  const first = validateFrames(frames);

  if (progress <= first.at) return first.value;
  const last = frames[frames.length - 1];
  if (!last) throw new RangeError("sampleFrames needs at least two keyframes");
  if (progress >= last.at) return last.value;

  for (let index = 1; index < frames.length; index += 1) {
    const previous = frames[index - 1];
    const next = frames[index];
    if (!previous || !next) throw new RangeError("sampleFrames needs at least two keyframes");
    if (progress <= next.at) {
      const local = (progress - previous.at) / (next.at - previous.at);
      const easing = previous.easing ?? linear;
      return previous.value + (next.value - previous.value) * easing(local);
    }
  }
  return last.value;
}

/** Validates a frame list and returns its first frame, which the sampler needs up front. */
function validateFrames(frames: readonly Keyframe[]): Keyframe {
  const first = frames[0];
  const last = frames[frames.length - 1];
  if (!first || !last || frames.length < 2) {
    throw new RangeError("a keyframe list needs at least two frames");
  }
  let previous = Number.NEGATIVE_INFINITY;
  for (const frame of frames) {
    if (!Number.isFinite(frame.at) || frame.at < 0 || frame.at > 1) {
      throw new RangeError(`keyframe 'at' must be within 0..1, received ${frame.at}`);
    }
    if (frame.at <= previous) {
      throw new RangeError("keyframe 'at' must increase strictly");
    }
    if (!Number.isFinite(frame.value)) {
      throw new RangeError(`keyframe 'value' must be finite, received ${frame.value}`);
    }
    previous = frame.at;
  }
  if (last.at !== 1) {
    throw new RangeError(`the last keyframe must be at 1, received ${last.at}`);
  }
  return first;
}

/**
 * Expresses an easing as a keyframe list. This is exact, not a resampling: the
 * easing lives on the single segment, so sampling the result reproduces the curve
 * to the last bit.
 *
 * Rejected: sampling the curve into N linear segments. It quantises the motion
 * (visible on a long spring) and still needs a frame count the caller has to
 * choose without knowing the motion's duration.
 */
export function framesFromEasing(
  easing: Easing,
  from: number,
  to: number,
): readonly Keyframe[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    throw new RangeError(`framesFromEasing needs finite endpoints, received ${from}..${to}`);
  }
  return [
    { at: 0, value: from, easing },
    { at: 1, value: to },
  ];
}

/**
 * Expresses a spring as a keyframe list, using the same normalisation as
 * {@link springEasing}. `from` and `to` come from the config (default 0 and 1),
 * because a spring's endpoints are part of its physical description.
 */
export function framesFromSpring(config: SpringConfig = {}): readonly Keyframe[] {
  const from = config.from ?? DEFAULT_SPRING.from;
  const to = config.to ?? DEFAULT_SPRING.to;
  return framesFromEasing(springEasing(config), from, to);
}
