// The slider's decisions as pure functions of its values and range: where a
// thumb may go, what a key does to it, which thumb a press picks and where a
// pointer falls along the track. No DOM, no state.
//
// A slider holds one value per thumb, sorted. Thumbs never pass each other,
// so "minimum price" stays the first thumb and keeps its focus, and two
// neighbours stay `minStepsBetweenThumbs` steps apart.
//
// Internal module: not a public subpath.

import { decimalsOf, roundNumber } from "../foundation/number";

/** The numbers every thumb is settled against. */
export interface SliderRange {
  readonly min: number;
  readonly max: number;
  /** How far one step moves, from `min`. Always positive. */
  readonly step: number;
  /** How far Page Up, Page Down and Shift with an arrow move. */
  readonly largeStep: number;
  /** How many steps apart neighbouring thumbs stay. */
  readonly minStepsBetweenThumbs: number;
}

/** The settled range a slider's options describe. */
export function sliderRange(options: {
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly step?: number | undefined;
  readonly largeStep?: number | undefined;
  readonly minStepsBetweenThumbs?: number | undefined;
}): SliderRange {
  const min = options.min ?? 0;
  const max = options.max ?? 100;
  const step = options.step !== undefined && options.step > 0 ? options.step : 1;
  return {
    min,
    max,
    step,
    largeStep: options.largeStep !== undefined && options.largeStep > 0 ? options.largeStep : step * 10,
    minStepsBetweenThumbs: Math.max(0, options.minStepsBetweenThumbs ?? 0),
  };
}

/** Where one thumb may go: between its neighbours, inside the range. */
export interface ThumbLimits {
  readonly lower: number;
  readonly upper: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rounds to the step, in the step's own decimal precision, so a 0.1 step
 * never renders 0.30000000000000004. */
export function snap(value: number, min: number, step: number): number {
  if (!(step > 0)) {
    return value;
  }
  const places = Math.max(decimalsOf(step), decimalsOf(min));
  return roundNumber(min + Math.round((value - min) / step) * step, places);
}

/** The highest value on the step grid that is not past `max`. */
export function gridEnd(range: Pick<SliderRange, "min" | "max" | "step">): number {
  if (!(range.max > range.min) || !(range.step > 0)) {
    return range.max;
  }
  const steps = Math.floor((range.max - range.min) / range.step + 1e-9);
  return roundNumber(
    range.min + steps * range.step,
    Math.max(decimalsOf(range.step), decimalsOf(range.min)),
  );
}

/** Snaps onto the grid and keeps the result inside the range. */
export function settle(value: number, range: Pick<SliderRange, "min" | "max" | "step">): number {
  const end = gridEnd(range);
  return clamp(snap(clamp(value, range.min, end), range.min, range.step), range.min, end);
}

/**
 * Where a thumb may go when the thumbs on either side sit at `before` and
 * `after`. When they are too close to keep the gap, as `[0, 0]` from a host
 * may be, the range wins.
 */
export function limitsBetween(
  before: number | undefined,
  after: number | undefined,
  range: SliderRange,
): ThumbLimits {
  const gap = range.minStepsBetweenThumbs * range.step;
  const end = gridEnd(range);
  const lower = clamp(before === undefined ? range.min : before + gap, range.min, end);
  const upper = clamp(after === undefined ? end : after - gap, lower, end);
  return { lower, upper };
}

/** Where the thumb at `index` may go. */
export function thumbLimits(values: readonly number[], index: number, range: SliderRange): ThumbLimits {
  return limitsBetween(index > 0 ? values[index - 1] : undefined, values[index + 1], range);
}

/** Moves one thumb, settled and held between its neighbours. The same array
 * comes back when the thumb does not move. */
export function placeThumb(
  values: readonly number[],
  index: number,
  target: number,
  range: SliderRange,
): readonly number[] {
  const { lower, upper } = thumbLimits(values, index, range);
  const next = clamp(snap(target, range.min, range.step), lower, upper);
  if (Object.is(next, values[index])) {
    return values;
  }
  const result = values.slice();
  result[index] = next;
  return result;
}

/** Values from outside, sorted, then each thumb settled from the first. */
export function settleValues(values: readonly number[], range: SliderRange): readonly number[] {
  const sorted = values
    .filter((value) => Number.isFinite(value))
    .map((value) => clamp(value, range.min, range.max))
    .sort((a, b) => a - b);
  let result: readonly number[] = sorted;
  for (let index = 0; index < sorted.length; index += 1) {
    result = placeThumb(result, index, result[index] ?? range.min, range);
  }
  return result;
}

/** The indexes of the thumbs that share the value of the thumb at `index`. */
export function stackOf(values: readonly number[], index: number): number[] {
  const stack: number[] = [];
  values.forEach((value, other) => {
    if (value === values[index]) {
      stack.push(other);
    }
  });
  return stack;
}

/**
 * The thumb a press on the track moves: the nearest one. Of thumbs stacked on
 * one value, the press's side picks: the lowest below them, the highest above.
 * A press right on the stack picks none yet (`index` null), and the first
 * move's direction decides.
 */
export function thumbForPress(
  values: readonly number[],
  pressed: number,
): { readonly index: number | null; readonly stack: readonly number[] } {
  let nearest = 0;
  values.forEach((value, index) => {
    if (Math.abs(value - pressed) < Math.abs((values[nearest] ?? 0) - pressed)) {
      nearest = index;
    }
  });
  const stack = stackOf(values, nearest);
  const at = values[nearest] ?? 0;
  if (stack.length === 1) {
    return { index: nearest, stack };
  }
  if (pressed < at) {
    return { index: stack[0] ?? nearest, stack };
  }
  if (pressed > at) {
    return { index: stack[stack.length - 1] ?? nearest, stack };
  }
  return { index: null, stack };
}

/** Which thumb of a stack a drag in `direction` (a sign) moves. */
export function thumbForDirection(stack: readonly number[], direction: number): number {
  return (direction < 0 ? stack[0] : stack[stack.length - 1]) ?? 0;
}

/** Where a key sends a thumb, or null for a key a slider leaves alone. Every
 * arrow moves it whatever its orientation, as on a native range; Left and
 * Right swap right to left on a horizontal one. Home and End go to the
 * thumb's own limits. */
export function keyTarget(
  input: {
    readonly key: string;
    readonly shiftKey?: boolean;
    readonly rtl?: boolean;
    readonly orientation?: "horizontal" | "vertical";
  },
  value: number,
  limits: ThumbLimits,
  range: SliderRange,
): number | null {
  const flip = input.rtl === true && input.orientation !== "vertical";
  let direction = 0;
  let amount = input.shiftKey === true ? range.largeStep : range.step;
  switch (input.key) {
    case "ArrowUp":
      direction = 1;
      break;
    case "ArrowDown":
      direction = -1;
      break;
    case "ArrowRight":
      direction = flip ? -1 : 1;
      break;
    case "ArrowLeft":
      direction = flip ? 1 : -1;
      break;
    case "PageUp":
      direction = 1;
      amount = range.largeStep;
      break;
    case "PageDown":
      direction = -1;
      amount = range.largeStep;
      break;
    case "Home":
      return limits.lower;
    case "End":
      return limits.upper;
    default:
      return null;
  }
  return value + direction * amount;
}

/** Where a value sits between the bounds, from 0 to 100, for positioning. */
export function percentAlong(value: number, range: Pick<SliderRange, "min" | "max">): number {
  if (!(range.max > range.min)) {
    return 0;
  }
  const share = ((clamp(value, range.min, range.max) - range.min) / (range.max - range.min)) * 100;
  return Math.round(share * 1e4) / 1e4;
}

/** Where a point falls along a box, from 0 at its start to 1 at its end:
 * left to right, right to left, or bottom to top. */
export function fractionAlong(
  point: { readonly x: number; readonly y: number },
  box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number },
  options: { readonly rtl?: boolean; readonly vertical?: boolean } = {},
): number {
  const fraction = options.vertical === true
    ? (box.top + box.height - point.y) / box.height
    : options.rtl === true
      ? (box.left + box.width - point.x) / box.width
      : (point.x - box.left) / box.width;
  return Number.isFinite(fraction) ? clamp(fraction, 0, 1) : 0;
}

/** The value at a fraction of the track, unsnapped, so a press picks a
 * thumb by its true distance. */
export function valueAt(fraction: number, range: Pick<SliderRange, "min" | "max">): number {
  return range.min + clamp(fraction, 0, 1) * (range.max - range.min);
}

/** One form value for several numbers: `"start/end"`, like an ISO interval. */
export function joinRange(values: readonly number[]): string {
  return values.map((value) => String(value)).join("/");
}

/** Reads `"50"` or `"20/80"` back, or null when it is not numbers. */
export function parseRange(text: string): number[] | null {
  const parts = text.split("/").map((part) => part.trim());
  if (parts.length === 0 || parts.some((part) => part === "")) {
    return null;
  }
  const values = parts.map(Number);
  return values.every((value) => Number.isFinite(value)) ? values : null;
}
