// Number is a foundation module: rounding, stepping, parsing and percentage
// are the same questions every numeric widget asks, so they leave the widget
// that first needed them and live here where they can be tested with plain
// values.
//
// Two rules shape the module. Stepping works in decimal places, not floating
// point, so three 0.1 steps make 0.3 rather than 0.30000000000000004. And
// parsing has a total answer: text that is not a number is undefined, never a
// NaN that leaks into a component's state.

/** The number of decimal places a number needs to be written exactly. */
export function decimalsOf(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  for (let places = 0; places <= 20; places += 1) {
    if (Number(value.toFixed(places)) === value) {
      return places;
    }
  }
  return 20;
}

/** Clamps to whichever bounds exist; an absent bound does not clamp. */
export function clampNumber(value: number, min?: number, max?: number): number {
  let next = value;
  if (min !== undefined) {
    next = Math.max(min, next);
  }
  if (max !== undefined) {
    next = Math.min(max, next);
  }
  return next;
}

/**
 * Rounds to a fixed number of decimal places, so repeated 0.1 steps never
 * render 0.30000000000000004. Places are clamped to 0..20 because a larger
 * count would ask the power of ten for a precision it cannot hold.
 */
export function roundNumber(value: number, places: number): number {
  const factor = 10 ** Math.max(0, Math.min(20, Math.trunc(places)));
  return Math.round(value * factor) / factor;
}

/**
 * Moves a number by `direction` steps of `step`, rounded to the step's own
 * precision and clamped to the range that exists.
 *
 * `direction` is a count, not a sign: PageUp is ten steps and ArrowUp is one,
 * and a caller should not have to multiply before asking. A missing or
 * non-positive step moves nowhere — a spinbutton with a zero step is a text
 * field, not a division by zero.
 */
export function stepNumber(
  value: number,
  step: number,
  direction = 1,
  min?: number,
  max?: number,
): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(step) ||
    step <= 0 ||
    !Number.isFinite(direction)
  ) {
    return clampNumber(value, min, max);
  }
  const places = decimalsOf(step);
  return clampNumber(roundNumber(value + step * direction, places), min, max);
}

/** How a typed number is read. Bounds clamp what is read; `fallback` is the
 * answer for text that names no number at all. */
export interface ParseNumberOptions {
  readonly min?: number;
  readonly max?: number;
  readonly fallback?: number;
}

/**
 * Turns a separator into the canonical decimal point, leaving grouping alone.
 *
 * The ambiguity is real: "1,234" is one thousand two hundred and so in English
 * and one and a bit in much of Europe. The rule here is positional: with both
 * separators the later one is the decimal point; with one comma and one or two
 * digits after it, it is a decimal point, otherwise it is grouping. No rule
 * distinguishes every locale, but this one never silently turns a grouping
 * comma into a fraction.
 */
function localiseNumberText(text: string): string {
  const compact = text.replace(/[\s\u00a0\u202f_]/g, "");
  if (compact === "") {
    return "";
  }
  const comma = compact.lastIndexOf(",");
  const dot = compact.lastIndexOf(".");
  if (comma !== -1 && dot !== -1) {
    return comma > dot
      ? compact.replace(/\./g, "").replace(",", ".")
      : compact.replace(/,/g, "");
  }
  if (comma !== -1) {
    const after = compact.length - comma - 1;
    const commas = compact.split(",").length - 1;
    if (commas === 1 && after > 0 && after <= 2) {
      return compact.replace(",", ".");
    }
    return compact.replace(/,/g, "");
  }
  return compact;
}

/**
 * Reads a number out of typed text: empty or unreadable input is undefined
 * (or the fallback), and the result is clamped to the bounds that exist.
 *
 * `Number` is tried first so exponent forms and the runtime's own grammar keep
 * working exactly as they did; the localised pass only handles text `Number`
 * rejects, such as "1 234,5". A custom parser stays the host's job — this is the
 * default, not the only reading.
 */
export function parseNumber(
  text: string,
  options: ParseNumberOptions = {},
): number | undefined {
  if (typeof text !== "string") {
    return options.fallback;
  }
  const trimmed = text.trim();
  if (trimmed === "") {
    return options.fallback;
  }
  let value = Number(trimmed);
  if (!Number.isFinite(value)) {
    value = Number(localiseNumberText(trimmed));
  }
  if (!Number.isFinite(value)) {
    return options.fallback;
  }
  return clampNumber(value, options.min, options.max);
}

/** The options `formatNumber` accepts: Intl's, plus the two a host needs. */
export interface FormatNumberOptions extends Intl.NumberFormatOptions {
  /** A BCP 47 tag or tags; the runtime's default locale when absent. */
  readonly locale?: string | string[];
  /** What to show for a non-finite value; the value as text when absent. */
  readonly fallback?: string;
}

/**
 * Formats a number through `Intl.NumberFormat`, so thousands separators,
 * decimal marks, currency and compact notation are the platform's, not ours.
 *
 * A non-finite value has no useful Intl rendering ("NaN" is not what a host
 * wants in a label), so it takes the fallback. An invalid locale or option is
 * a host bug, not a reason to throw inside a render: it also takes the
 * fallback.
 */
export function formatNumber(value: number, options: FormatNumberOptions = {}): string {
  const { locale, fallback, ...format } = options;
  if (!Number.isFinite(value)) {
    return fallback ?? String(value);
  }
  try {
    return new Intl.NumberFormat(locale, format).format(value);
  } catch {
    return fallback ?? String(value);
  }
}

/**
 * The share of the range a value covers, 0..100, rounded to two decimals so it
 * can be written into an attribute and compared in a test without noise.
 *
 * A collapsed or inverted range is empty (0) rather than negative or NaN: a
 * bar over no span has nothing to fill. This is the same number a progress
 * element paints and the same one the gauge module reports.
 */
export function percentOf(value: number, min: number, max: number): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    max <= min
  ) {
    return 0;
  }
  const ratio = (value - min) / (max - min);
  return Math.round(Math.min(1, Math.max(0, ratio)) * 10000) / 100;
}
