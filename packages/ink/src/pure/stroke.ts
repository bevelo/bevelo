import type { InkBrush } from "./brushes";
import { combineResponses, type InkResponseState } from "./responses";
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
 * Positions are averaged along a short stretch of the path around each input, so samples trail
 * the pointer by that stretch and a corner drawn quickly comes out rounded. Every value a sample holds
 * depends only on input already seen, so a sample never changes after `add` returns it: a live renderer can paint each one once. The exit taper is the exception (a
 * stroke's end is not known until the pointer lifts) and is applied by `finish`.
 */
export interface InkStrokeBuilder {
  /** Adds one input sample. Returns the number of samples now in the stroke. */
  add(input: InkInput): number;
  /** The samples so far, entry taper applied, exit taper not. */
  readonly samples: readonly InkSample[];
  /**
   * Where the stroke would run past `samples` if it ended now, up to the last input. These samples
   * change as input arrives: paint them each frame apart from `samples`, so the line keeps up with
   * the pointer while the samples behind it settle.
   */
  tail(): InkSample[];
  /** The finished samples: the last input reached exactly and the exit taper applied. */
  finish(): InkSample[];
}

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** The narrowest a taper pinches a stroke, as a fraction of its width there. */
const TAPER_FLOOR = 0.18;
/** Pressure a mouse is treated as having: the brush's nominal width and deposit. */
const NO_PRESSURE = 1;
/** Distance along the path either side of an input that its smoothed position averages, at no smoothing and at full. */
const REACH_MIN = 4;
const REACH_SPAN = 50;
/** The reach is capped at the distance covered this many milliseconds either side, so slow writing keeps its corners. */
const REACH_TIME = 80;
/** Inputs ahead after which a sample is emitted however little time they span, for input without times. */
const LOOKAHEAD_INPUTS = 12;
/** Taps of the smoothing window and their weights, a triangle centred on the input. */
const TAPS = [-4, -3, -2, -1, 0, 1, 2, 3, 4] as const;

interface WidthResult {
  readonly width: number;
  readonly width2: number;
  readonly alpha: number;
  readonly threshold: number;
  readonly edgeWidth: number;
  readonly aspectRatio: number;
  readonly azimuth: number;
}

interface EvaluatedSample {
  readonly input: InkInput;
  readonly distance: number;
  readonly angle: number;
  readonly speed: number;
  readonly result: WidthResult;
}

/** A builder for one stroke of `brush` at nominal width `size`. */
export function createStrokeBuilder(brush: InkBrush, size: number, options: InkStrokeBuilderOptions = {}): InkStrokeBuilder {
  const minDistance = Math.max(0, options.minDistance ?? 0.35);
  const legacyReach = REACH_MIN + brush.smoothing * REACH_SPAN;
  const inputKind = (input: InkInput) => input.kind ?? (input.tilt !== undefined || input.pressure !== undefined || input.azimuth !== undefined ? "stylus" : "touch");
  const reachFor = (input: InkInput): number => {
    const exact = brush.inputSmoothing;
    return exact === undefined ? legacyReach : inputKind(input) === "stylus" ? exact.stylus : exact.touch;
  };
  const samples: InkSample[] = [];
  const evaluated: EvaluatedSample[] = [];
  // Every input, with its time made relative to the first and never decreasing, and its distance along the path.
  const raw: { readonly x: number; readonly y: number; readonly t: number; readonly s: number; readonly input: InkInput }[] = [];
  let emitted = 0;
  let cursor = 0;
  let start = 0;
  let speed = 0;
  let arc = 0;
  let lastInput: InkInput | undefined;

  // The first input at or after `value` of `key`: O(1) for monotonic advances, O(log N) otherwise.
  const seek = (key: "s" | "t", value: number): number => {
    const last = raw.length - 1;
    if (cursor <= last && raw[cursor]![key] <= value && (cursor === last || raw[cursor + 1]![key] > value)) {
      return cursor;
    }
    if (cursor < last && raw[cursor + 1]![key] <= value && (cursor + 1 === last || raw[cursor + 2]![key] > value)) {
      cursor += 1;
      return cursor;
    }
    let lo = 0;
    let hi = last;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (raw[mid]![key] <= value) lo = mid;
      else hi = mid - 1;
    }
    cursor = lo;
    return lo;
  };

  // The input path at distance `value` along it.
  const at = (value: number): { x: number; y: number } => {
    const last = raw.length - 1;
    if (value <= 0) return raw[0]!;
    if (value >= raw[last]!.s) return raw[last]!;
    const a = raw[seek("s", value)]!;
    const b = raw[Math.min(last, cursor + 1)]!;
    const span = b.s - a.s;
    const f = span > 0 ? (value - a.s) / span : 0;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };
  const distanceAt = (t: number): number => {
    const last = raw.length - 1;
    if (t >= raw[last]!.t) return raw[last]!.s;
    const a = raw[seek("t", t)]!;
    const b = raw[Math.min(last, cursor + 1)]!;
    const span = b.t - a.t;
    return a.s + (b.s - a.s) * (span > 0 ? Math.max(0, t - a.t) / span : 0);
  };

  // Input i's position averaged along the path around it. The window is symmetric and no longer
  // than the path already drawn before i or known after it, so the ends stay where the pointer
  // was, and no longer than the pointer covers in a moment, so a corner drawn quickly rounds while
  // one drawn slowly stays sharp.
  const smoothed = (index: number): { x: number; y: number } => {
    const here = raw[index]!;
    const reachHere = reachFor(here.input);
    const moving = raw.length > 1 && raw.at(-1)!.t > 0 ? (distanceAt(here.t + REACH_TIME) - distanceAt(here.t - REACH_TIME)) / 2 : reachHere;
    const half = Math.min(reachHere, moving, here.s, raw.at(-1)!.s - here.s);
    if (!(half > 0)) return here;
    let x = 0, y = 0, total = 0;
    for (const tap of TAPS) {
      const weight = 5 - Math.abs(tap);
      const point = at(here.s + (tap / 4) * half);
      x += point.x * weight;
      y += point.y * weight;
      total += weight;
    }
    return { x: x / total, y: y / total };
  };

  const velocityAt = (index: number): number => {
    const smoothing = brush.inputSmoothing?.velocity;
    if (smoothing === undefined || raw.length < 2) return speed;
    const here = raw[index]!;
    const windowMs = smoothing * 1000;
    const from = Math.max(0, here.t - windowMs);
    const to = Math.min(raw.at(-1)!.t, here.t + windowMs);
    const elapsed = to - from;
    return elapsed > 0 ? (distanceAt(to) - distanceAt(from)) / elapsed : 0;
  };

  const widthAt = (input: InkInput, distance: number, angle: number, speedValue: number, durationToEnd = 1): WidthResult => {
    const pressure = clamp01(input.pressure ?? NO_PRESSURE);
    const turn = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    // Direction input is perpendicular to travel: a horizontal rightward stroke is pi/2.
    const narrowest = brush.sizes[0] ?? size;
    const widest = brush.sizes.at(-1) ?? size;
    const weight = widest === narrowest ? 0 : clamp01((size - narrowest) / (widest - narrowest)) * 2 - 1;
    const state: InkResponseState = {
      force: pressure,
      altitude: Math.min(Math.PI / 2, Math.max(0, input.tilt ?? 0)),
      velocity: speedValue * 1000,
      direction: (turn + Math.PI / 2) % (Math.PI * 2) / (Math.PI * 2),
      durationToStart: Math.max(0, (input.time - start) / 1000),
      durationToEnd,
      inkAzimuth: (((input.azimuth ?? 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2),
      weight,
    };
    const inputKind = input.kind ?? (input.tilt !== undefined || input.pressure !== undefined || input.azimuth !== undefined ? "stylus" : "touch");
    // Altitude applies only when the input actually carries tilt. Touch and mouse force use the
    // nominal full-force reading, matching input devices that report no pressure resolution.
    const available = (responses: typeof brush.dynamics.radius) => responses?.filter((response) =>
      (input.tilt !== undefined || response.input !== "altitude") &&
      (input.pressure !== undefined || inputKind === "touch" || response.input !== "force") &&
      (input.azimuth !== undefined || response.input !== "inkAzimuth") &&
      (response.inputKinds === undefined || response.inputKinds.includes(inputKind)));
    const response = combineResponses(available(brush.dynamics.radius), state, 1, true);
    const response2 = brush.dynamics.radius2 === undefined ? response : combineResponses(available(brush.dynamics.radius2), state, 1, true);
    const deposit = combineResponses(available(brush.dynamics.opacity), state, 1);
    const threshold = combineResponses(available(brush.dynamics.threshold), state, 0);
    const edgeWidth = combineResponses(available(brush.dynamics.edgeWidth), state, 0);
    const aspectRatio = combineResponses(available(brush.dynamics.aspectRatio), state, 1);
    const azimuth = combineResponses(available(brush.dynamics.azimuth), state, input.azimuth ?? 0);
    const entry = brush.taper.start > 0 ? TAPER_FLOOR + (1 - TAPER_FLOOR) * smoothstep(0, brush.taper.start * size, distance) : 1;
    const capFade = (elapsed: number, duration: number, fade: number): number => {
      if (duration <= 0 || elapsed >= duration) return 1;
      const progress = Math.max(0, elapsed / duration);
      return 1 - fade * (1 - progress);
    };
    const feathering = brush.feathering;
    const capAlpha = feathering === undefined ? 1 :
      capFade(state.durationToStart, feathering.startCapTime, feathering.startCapFade) *
      capFade(durationToEnd, feathering.endCapTime, feathering.endCapFade);
    return {
      width: Math.max(0.05, size * brush.widthScale * response * entry),
      width2: Math.max(0.05, size * brush.widthScale * response2 * entry),
      alpha: clamp01(brush.baseAlpha * deposit * capAlpha),
      threshold: clamp01(threshold),
      edgeWidth: Math.max(0, edgeWidth * size),
      aspectRatio: Math.max(0.01, aspectRatio),
      azimuth,
    };
  };

  const push = (x: number, y: number, input: InkInput): void => {
    const previous = samples.at(-1);
    const angle = previous === undefined ? Math.PI / 2 : Math.atan2(y - previous.y, x - previous.x);
    const result = widthAt(input, arc, angle, speed);
    const { width, width2, alpha, threshold, edgeWidth, aspectRatio, azimuth } = result;
    const smoothedWidth = previous === undefined ? width : previous.width + (width - previous.width) * 0.5;
    const smoothedWidth2 = previous === undefined ? width2 : (previous.width2 ?? previous.width) + (width2 - (previous.width2 ?? previous.width)) * 0.5;
    samples.push({ x, y, time: input.time - start, width: smoothedWidth, width2: smoothedWidth2, alpha, angle, threshold, edgeWidth, aspectRatio, ...(input.azimuth === undefined ? {} : { azimuth }) });
    evaluated.push({ input, distance: arc, angle, speed, result });
  };

  const emit = (index: number): void => {
    const { input } = raw[index]!;
    const previous = samples.at(-1);
    if (previous === undefined) {
      push(input.x, input.y, input);
      return;
    }
    const { x, y } = smoothed(index);
    const distance = Math.hypot(x - previous.x, y - previous.y);
    if (distance < minDistance) return;
    speed = brush.inputSmoothing === undefined ? speed + (distance / Math.max(1, raw[index]!.t - previous.time) - speed) * 0.35 : velocityAt(index);
    arc += distance;
    push(x, y, input);
  };

  const flush = (): void => {
    while (emitted < raw.length) {
      emit(emitted);
      emitted += 1;
    }
  };

  // Ends `out` exactly on the last input.
  const close = (out: InkSample[]): EvaluatedSample | undefined => {
    const last = out.at(-1);
    if (last === undefined || lastInput === undefined) return undefined;
    const gap = Math.hypot(lastInput.x - last.x, lastInput.y - last.y);
    if (gap <= 1e-3) return undefined;
    arc += gap;
    const angle = Math.atan2(lastInput.y - last.y, lastInput.x - last.x);
    const result = widthAt(lastInput, arc, angle, speed);
    const { width, width2, alpha, threshold, edgeWidth, aspectRatio, azimuth } = result;
    const lastWidth2 = last.width2 ?? last.width;
    out.push({
      x: lastInput.x, y: lastInput.y, time: Math.max(last.time, lastInput.time - start),
      width: last.width + (width - last.width) * 0.5,
      width2: lastWidth2 + (width2 - lastWidth2) * 0.5,
      alpha, angle, threshold, edgeWidth, aspectRatio, ...(lastInput.azimuth === undefined ? {} : { azimuth }),
    });
    return { input: lastInput, distance: arc, angle, speed, result };
  };

  return {
    get samples() { return samples; },
    add(input) {
      if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) return samples.length;
      if (raw.length === 0) start = Number.isFinite(input.time) ? input.time : 0;
      const time = Number.isFinite(input.time) ? input.time - start : 0;
      const before = raw.at(-1);
      const along = before === undefined ? 0 : before.s + Math.hypot(input.x - before.x, input.y - before.y);
      raw.push({ x: input.x, y: input.y, t: Math.max(before?.t ?? 0, time), s: along, input });
      lastInput = input;
      const latest = raw.at(-1)!;
      const ready = (index: number): boolean => {
        const pending = raw[index]!;
        return index === 0 || latest.s >= pending.s + reachFor(pending.input) || latest.t >= pending.t + REACH_TIME || raw.length - 1 - index >= LOOKAHEAD_INPUTS;
      };
      while (emitted < raw.length && ready(emitted)) {
        emit(emitted);
        emitted += 1;
      }
      return samples.length;
    },
    tail() {
      const kept = { length: samples.length, emitted, speed, arc };
      flush();
      close(samples);
      const ahead = samples.splice(kept.length);
      evaluated.length = kept.length;
      ({ emitted, speed, arc } = kept);
      return ahead;
    },
    finish() {
      flush();
      const out = [...samples];
      const closing = close(out);
      const finalEvaluated = [...evaluated];
      if (closing !== undefined) finalEvaluated.push(closing);
      if (out.length > 1) out[0] = { ...out[0]!, angle: out[1]!.angle };
      // End-dependent inputs are unknowable while drawing. Once the final time exists, revise each
      // sample's responses by the ratio their raw evaluation changes, preserving the live width smoothing.
      const totalTime = Math.max(0, ((lastInput?.time ?? start) - start) / 1000);
      const endCapActive = brush.feathering === undefined || totalTime > brush.feathering.endCapTime * 2;
      for (let index = 0; index < out.length; index += 1) {
        const sample = out[index]!;
        const meta = finalEvaluated[index];
        if (meta === undefined) continue;
        const secondsToEnd = Math.max(0, totalTime - sample.time / 1000);
        const revised = widthAt(meta.input, meta.distance, meta.angle, meta.speed, endCapActive ? secondsToEnd : 1);
        const widthRatio = revised.width / Math.max(1e-6, meta.result.width);
        const widthRatio2 = revised.width2 / Math.max(1e-6, meta.result.width2);
        out[index] = {
          ...sample,
          width: sample.width * widthRatio,
          width2: (sample.width2 ?? sample.width) * widthRatio2,
          alpha: revised.alpha,
          threshold: revised.threshold,
          edgeWidth: revised.edgeWidth,
          aspectRatio: revised.aspectRatio,
          ...(sample.azimuth === undefined ? {} : { azimuth: revised.azimuth }),
        };
      }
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
          const taper = TAPER_FLOOR + (1 - TAPER_FLOOR) * smoothstep(0, exit, fromEnd);
          out[index] = { ...sample, width: sample.width * taper, width2: (sample.width2 ?? sample.width) * taper };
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
