import type { InkInputKind } from "./types";

/** Inputs a brush response can read. */
export type InkResponseChannel = "force" | "altitude" | "velocity" | "direction" | "durationToStart" | "durationToEnd" | "inkAzimuth";

/**
 * A response made of one or more cubic Bézier spans. `points` is the control polygon in
 * normalised input/output coordinates; spans share every third point.
 */
export interface InkBezierResponse {
  readonly kind: "bezier-points";
  readonly input: InkResponseChannel;
  readonly points: readonly (readonly [number, number])[];
  readonly output: readonly [number, number];
  /** Multiplies the input before evaluation; velocity responses use this to normalise units/sec. */
  readonly inputScale?: number;
  /** Input domain over which the normalised controls are evaluated. */
  readonly maxInput?: readonly [number, number];
  /** Output range at the widest brush weight when it differs from `output`. */
  readonly maxOutput?: readonly [number, number];
  /** Input at which radius responses are normalised to 1, preserving the brush's nominal width. */
  readonly baseline?: number;
  readonly combine?: "multiply" | "multiplyTowardsOne" | "max" | "min" | "add";
  /** Input modalities this descriptor entry applies to; absent means all modalities. */
  readonly inputKinds?: readonly InkInputKind[];
  readonly disabled?: boolean;
}

/** A piecewise cubic response with absolute input/output stops and per-span easing controls. */
export interface InkPiecewiseResponse {
  readonly kind: "piecewise";
  readonly input: InkResponseChannel;
  readonly inputStops: readonly number[];
  readonly outputStops: readonly number[];
  /** Output stops at the widest brush weight when they differ from `outputStops`. */
  readonly maxOutputStops?: readonly number[];
  readonly controls: readonly number[];
  readonly inputScale?: number;
  readonly baseline?: number;
  readonly combine?: "multiply" | "multiplyTowardsOne" | "max" | "min" | "add";
  /** Input modalities this descriptor entry applies to; absent means all modalities. */
  readonly inputKinds?: readonly InkInputKind[];
  readonly disabled?: boolean;
}

export type InkResponse = InkBezierResponse | InkPiecewiseResponse;

export interface InkResponseState {
  readonly force: number;
  /** Radians the stylus leans from upright; normalized Bézier responses rescale this domain. */
  readonly altitude: number;
  /** World units per second unless a response scales it. */
  readonly velocity: number;
  /** Direction of travel in 0..1 over a full turn. */
  readonly direction: number;
  /** Seconds since the stroke began. */
  readonly durationToStart: number;
  /** Seconds until the stroke ends, or a large value while the end is unknown. */
  readonly durationToEnd: number;
  /** Stylus or selected nib azimuth in 0..1 over a full turn. */
  readonly inkAzimuth: number;
  /** Brush width position from -1 at the narrowest UI width to 1 at the widest. */
  readonly weight?: number;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function cubic(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const q = 1 - t;
  return q * q * q * p0 + 3 * q * q * t * p1 + 3 * q * t * t * p2 + t * t * t * p3;
}

/** Finds the first cubic x(t) crossing in parameter order, then returns y(t). */
function cubicY(x0: number, x1: number, x2: number, x3: number, y0: number, y1: number, y2: number, y3: number, x: number): number {
  const atX = (t: number) => cubic(x0, x1, x2, x3, t);
  const atY = (t: number) => cubic(y0, y1, y2, y3, t);
  const steps = 160;
  let previousT = 0;
  let previousX = atX(0);
  if (Math.abs(previousX - x) < 1e-9) return atY(0);
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const currentX = atX(t);
    if ((previousX <= x && x <= currentX) || (currentX <= x && x <= previousX)) {
      const span = currentX - previousX;
      const solved = Math.abs(span) < 1e-9 ? t : previousT + (x - previousX) / span * (t - previousT);
      return atY(solved);
    }
    previousT = t;
    previousX = currentX;
  }
  return atY(Math.abs(x - x0) < Math.abs(x - x3) ? 0 : 1);
}

function evaluatePoints(points: readonly (readonly [number, number])[], x: number): number {
  if (points.length < 4) return points.at(-1)?.[1] ?? 0;
  const spans = Math.floor((points.length - 1) / 3);
  const input = clamp01(x);
  for (let span = 0; span < spans; span += 1) {
    const at = span * 3;
    const end = points[at + 3]!;
    if (span < spans - 1 && input > end[0]) continue;
    const p0 = points[at]!, p1 = points[at + 1]!, p2 = points[at + 2]!, p3 = end;
    return cubicY(p0[0], p1[0], p2[0], p3[0], p0[1], p1[1], p2[1], p3[1], input);
  }
  return points.at(-1)![1];
}

function evaluatePiecewise(response: InkPiecewiseResponse, input: number, outputStops = response.outputStops): number {
  const stops = response.inputStops;
  const outputs = outputStops;
  if (stops.length === 0 || outputs.length === 0) return 0;
  if (input <= stops[0]!) return outputs[0]!;
  const last = stops.length - 1;
  if (input >= stops[last]!) return outputs[last]!;
  let segment = 0;
  while (segment < last - 1 && input > stops[segment + 1]!) segment += 1;
  const x0 = stops[segment]!, x1 = stops[segment + 1]!;
  const y0 = outputs[segment]!, y1 = outputs[segment + 1]!;
  const x = clamp01((input - x0) / Math.max(1e-9, x1 - x0));
  const c0 = response.controls[segment * 4] ?? 0;
  const c1 = response.controls[segment * 4 + 1] ?? 0;
  const c2 = response.controls[segment * 4 + 2] ?? 1;
  const c3 = response.controls[segment * 4 + 3] ?? 1;
  const progress = cubicY(0, c0, c2, 1, 0, c1, c3, 1, x);
  return y0 + (y1 - y0) * progress;
}

/** The uncombined value of one response at `state`. */
export function responseValue(response: InkResponse, state: InkResponseState): number {
  let input = state[response.input] * (response.inputScale ?? 1);
  if (response.kind !== "piecewise" && response.input === "altitude") input = clamp01(input / (Math.PI / 2));
  const weight = Math.min(1, Math.max(-1, state.weight ?? 0));
  if (response.kind === "piecewise") {
    const narrow = evaluatePiecewise(response, input);
    if (!response.maxOutputStops) return narrow;
    const wide = evaluatePiecewise(response, input, response.maxOutputStops);
    return narrow + (wide - narrow) * (weight + 1) / 2;
  }
  const domain = response.maxInput ?? [0, 1] as const;
  const x = clamp01((input - domain[0]) / Math.max(1e-9, domain[1] - domain[0]));
  const progress = evaluatePoints(response.points, x);
  const maxOutput = response.maxOutput ?? response.output;
  const narrow = response.output[0] + (response.output[1] - response.output[0]) * progress;
  const wide = maxOutput[0] + (maxOutput[1] - maxOutput[0]) * progress;
  return narrow + (wide - narrow) * (weight + 1) / 2;
}

/** Evaluates a response as a function of one explicit input value, for spacing curves. */
export function responseInputValue(response: InkResponse, input: number): number {
  const state = { force: 0, altitude: 0, velocity: 0, direction: 0, durationToStart: 0, durationToEnd: 0, inkAzimuth: 0, weight: 0, [response.input]: input } as InkResponseState;
  return responseValue(response, state);
}

/**
 * Combines one response list. Descriptor functions multiply unless they say otherwise; piecewise
 * absolute-radius responses are normalized at their baseline before composition.
 */
export function combineResponses(responses: readonly InkResponse[] | undefined, state: InkResponseState, fallback = 1, normalise = false): number {
  const active = responses?.filter((response) => response.disabled !== true) ?? [];
  if (active.length === 0) return fallback;
  const defaultCombine = (response: InkResponse) => response.combine ?? "multiply";
  const first = defaultCombine(active[0]!);
  let combined = first === "multiply" ? 1 : 0;
  for (const response of active) {
    let value = responseValue(response, state);
    if (normalise && response.kind === "piecewise") {
      const baselineInput = response.baseline ?? (response.input === "force" ? 0.5 : response.input === "direction" ? 0.25 : 0);
      const baselineState = { ...state, [response.input]: baselineInput };
      const baseline = responseValue(response, baselineState);
      if (Math.abs(baseline) > 1e-6) value /= baseline;
    }
    switch (defaultCombine(response)) {
      case "add": combined += value; break;
      case "max": combined = Math.max(combined, value); break;
      case "min": combined = Math.min(combined, value); break;
      case "multiplyTowardsOne": combined = 1 - value * (1 - combined); break;
      case "multiply": combined *= value; break;
    }
  }
  return combined;
}
