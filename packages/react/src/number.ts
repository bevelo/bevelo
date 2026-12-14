/** @stable */
// Numbers for a React host: parse what a field holds, format what it shows,
// and move a value along the grid its bounds and step describe.
import {
  clampNumber,
  decimalsOf,
  formatNumber,
  formatNumberRange,
  parseNumber,
  percentOf,
  roundNumber,
  stepNumber,
} from "@bevelo/core/foundation/number";

export {
  clampNumber,
  decimalsOf,
  formatNumber,
  formatNumberRange,
  parseNumber,
  percentOf,
  roundNumber,
  stepNumber,
};
export type { FormatNumberOptions, ParseNumberOptions } from "@bevelo/core/foundation/number";

/** Keeps a value between `min` and `max`. */
export function clamp(value: number, min: number, max: number): number {
  return clampNumber(value, min, max);
}

/** Rounds to a number of decimals, dropping floating point noise. */
export function roundTo(value: number, decimals: number): number {
  return roundNumber(value, decimals);
}

/** The number formatting a control accepts: options, or a formatter of its own. */
export type NumberFormat = Intl.NumberFormatOptions | ((value: number) => string);

const formatters = /* @__PURE__ */ new Map<string, Intl.NumberFormat>();

/** The cached formatter for a locale and options. */
export function numberFormatter(
  locale?: string,
  options: Intl.NumberFormatOptions = {},
): Intl.NumberFormat {
  const key = `${locale ?? ""}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (formatter === undefined) {
    formatter = new Intl.NumberFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}

/** A value's formatted pieces, or one literal piece for a function formatter. */
export function formatNumberToParts(
  value: number | null,
  locale?: string,
  format?: NumberFormat,
): Intl.NumberFormatPart[] {
  if (value === null || !Number.isFinite(value)) {
    return [];
  }
  if (typeof format === "function") {
    return [{ type: "literal", value: format(value) }];
  }
  return numberFormatter(locale, format).formatToParts(value);
}

/** Whether a field holds a number still being typed, like `"-"`, `"1."` or `"1e"`. */
export function isPartialNumber(text: string): boolean {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d*)?$/iu.test(text.trim()) ||
    ["", "-", "+", ".", "-.", "+."].includes(text.trim());
}

/** The bounds and step a numeric control shares. */
export interface StepRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

function stepBase(range: StepRange): number {
  return Number.isFinite(range.min) ? range.min : 0;
}

function precisionOf(range: StepRange): number {
  return Math.max(decimalsOf(range.step), decimalsOf(stepBase(range)));
}

function stepCount(distance: number, step: number): number {
  return Number((distance / step).toPrecision(15));
}

function onGrid(value: number, range: StepRange, round: (steps: number) => number = Math.round): number {
  if (!(range.step > 0)) {
    return value;
  }
  const base = stepBase(range);
  return roundTo(base + round(stepCount(value - base, range.step)) * range.step, precisionOf(range));
}

function snapToStep(value: number, range: StepRange): number {
  if (!(range.step > 0)) {
    return clamp(value, range.min, range.max);
  }
  return roundTo(clamp(onGrid(value, range), range.min, maxOnGrid(range)), precisionOf(range));
}

/** The highest value on the step grid, which is `max` only when the grid lands on it. */
export function maxOnGrid(range: StepRange): number {
  if (!Number.isFinite(range.max) || !(range.step > 0)) {
    return range.max;
  }
  const base = stepBase(range);
  const steps = Math.floor(stepCount(range.max - base, range.step));
  return roundTo(base + steps * range.step, precisionOf(range));
}

/** The value `steps` steps away on the grid, within the bounds. */
export function stepValue(value: number, steps: number, range: StepRange): number {
  if (!(range.step > 0)) {
    return clamp(value + steps, range.min, range.max);
  }
  const base = stepBase(range);
  const position = stepCount(value - base, range.step);
  const from = Number.isInteger(position)
    ? position
    : steps > 0
      ? Math.floor(position)
      : Math.ceil(position);
  const next = base + (from + steps) * range.step;
  return roundTo(clamp(next, range.min, maxOnGrid(range)), precisionOf(range));
}

/** How positions map to values. */
export type NumberScale =
  | "linear"
  | "log"
  | { to: (value: number) => number; from: (position: number) => number };

const scales = {
  linear: { to: (value: number) => value, from: (position: number) => position },
  log: { to: Math.log, from: Math.exp },
} satisfies Record<
  "linear" | "log",
  { readonly to: (value: number) => number; readonly from: (position: number) => number }
>;

/** Where a value sits between its bounds, from 0 to 1, along a scale. */
export function fractionOf(
  value: number,
  range: { readonly min: number; readonly max: number },
  scale: NumberScale = "linear",
): number {
  const { to } = typeof scale === "string" ? scales[scale] : scale;
  const low = to(range.min);
  const span = to(range.max) - low;
  const fraction = (to(clamp(value, range.min, range.max)) - low) / span;
  return Number.isFinite(fraction) ? clamp(fraction, 0, 1) : 0;
}

/** The value at a fraction from 0 to 1 between the bounds, along a scale. */
export function valueAt(
  fraction: number,
  range: { readonly min: number; readonly max: number },
  scale: NumberScale = "linear",
): number {
  const { to, from } = typeof scale === "string" ? scales[scale] : scale;
  const low = to(range.min);
  const value = from(low + clamp(fraction, 0, 1) * (to(range.max) - low));
  return clamp(value, range.min, range.max);
}

/** Wraps a value into the loop from `min` up to `max`. */
export function wrap(value: number, min: number, max: number): number {
  const span = max - min;
  if (!(span > 0)) {
    return min;
  }
  return (((value - min) % span) + span) % span + min;
}

/** What a key or gesture asks a numeric control to do. */
export type NumberMove =
  | { readonly direction: 1 | -1; readonly size: "step" | "large" | "small" }
  | { readonly bound: "min" | "max" };

/** Values a scrub lands on when it comes close. */
export interface NumberSnap {
  readonly points: readonly number[];
  readonly threshold: number;
}

/** A step range with larger and smaller steps and its snap points. */
export interface NumberRange extends StepRange {
  readonly largeStep?: number | undefined;
  readonly smallStep?: number | undefined;
  readonly snap?: NumberSnap | undefined;
}

function stepOnGrid(
  value: number,
  move: { readonly direction: 1 | -1; readonly size: "step" | "large" | "small" },
  range: NumberRange,
): number {
  if (move.size === "large") {
    return snapToStep(
      clamp(value + move.direction * (range.largeStep ?? range.step * 10), range.min, range.max),
      range,
    );
  }
  if (move.size === "small" && range.smallStep !== undefined) {
    return stepValue(value, move.direction, { ...range, step: range.smallStep });
  }
  return stepValue(value, move.direction, range);
}

/** The value a move lands on, on the step grid or at a bound. */
export function stepBy(
  value: number,
  move: NumberMove,
  range: NumberRange,
  { snap = true }: { readonly snap?: boolean | undefined } = {},
): number {
  if ("bound" in move) {
    return move.bound === "min" ? range.min : maxOnGrid(range);
  }
  const next = stepOnGrid(value, move, range);
  if (!snap || range.snap === undefined) {
    return next;
  }
  const { points, threshold } = range.snap;
  const direction = move.direction;
  let stop: number | undefined;
  for (const point of points) {
    const ahead = (point - value) * direction > 0;
    const reached = (next + direction * threshold - point) * direction >= 0;
    if (ahead && reached && (stop === undefined || (point - stop) * direction < 0)) {
      stop = point;
    }
  }
  return stop === undefined ? next : clamp(stop, range.min, range.max);
}

/** Where a scrub is: its value, and the snap point it is pulled to. */
export interface NumberScrub {
  readonly value: number;
  readonly point: number | undefined;
}

/** Where a value lands in a range, snapped to a point or the step grid. */
export function scrubTo(
  value: number,
  range: NumberRange,
  {
    snap = true,
    ease,
  }: {
    readonly snap?: boolean | undefined;
    readonly ease?: boolean | ((closeness: number) => number) | undefined;
  } = {},
): NumberScrub {
  let nearest: number | undefined;
  const threshold = range.snap?.threshold ?? 0;
  if (snap && range.snap !== undefined) {
    for (const point of range.snap.points) {
      if (
        Math.abs(point - value) <= threshold &&
        (nearest === undefined || Math.abs(point - value) < Math.abs(nearest - value))
      ) {
        nearest = point;
      }
    }
  }
  if (nearest === undefined) {
    return { value: snapToStep(value, range), point: undefined };
  }
  const point = clamp(nearest, range.min, range.max);
  if (!ease || !(threshold > 0)) {
    return { value: point, point };
  }
  const closeness = 1 - Math.abs(point - value) / threshold;
  const pull = ease === true ? closeness : ease(closeness);
  return {
    value: clamp(value + (point - value) * pull, range.min, range.max),
    point,
  };
}

/** How a numeric control lays out and which arrows it takes. */
export interface NumberKeyOptions {
  readonly orientation?: "horizontal" | "vertical" | undefined;
  readonly dir?: "ltr" | "rtl" | undefined;
  readonly arrows?: "all" | "horizontal" | "vertical" | undefined;
}

/** The move a key asks of a numeric control, or null for keys it leaves alone. */
export function stepFromKey(
  event: {
    readonly key: string;
    readonly shiftKey?: boolean | undefined;
    readonly altKey?: boolean | undefined;
    readonly isComposing?: boolean | undefined;
  },
  { orientation = "horizontal", dir = "ltr", arrows = "all" }: NumberKeyOptions = {},
): NumberMove | null {
  if (event.isComposing === true) {
    return null;
  }
  if (event.key === "Home") {
    return { bound: "min" };
  }
  if (event.key === "End") {
    return { bound: "max" };
  }
  if (event.key === "PageUp" || event.key === "PageDown") {
    return { direction: event.key === "PageUp" ? 1 : -1, size: "large" };
  }
  const flip = dir === "rtl" && orientation === "horizontal" ? -1 : 1;
  const vertical =
    arrows === "horizontal"
      ? 0
      : event.key === "ArrowUp"
        ? 1
        : event.key === "ArrowDown"
          ? -1
          : 0;
  const horizontal =
    arrows === "vertical"
      ? 0
      : event.key === "ArrowRight"
        ? flip
        : event.key === "ArrowLeft"
          ? -flip
          : 0;
  const direction = vertical || horizontal;
  if (direction === 0) {
    return null;
  }
  const signedDirection: 1 | -1 = direction > 0 ? 1 : -1;
  return {
    direction: signedDirection,
    size: event.shiftKey ? "large" : event.altKey ? "small" : "step",
  };
}
