// Number is a foundation module: rounding, stepping, parsing and percentage
// are the same questions every numeric widget asks, so they leave the widget
// that first needed them and live here where they can be tested with plain
// values.
//
// Two rules shape the module. Stepping works in decimal places, not floating
// point, so three 0.1 steps make 0.3 rather than 0.30000000000000004. And
// parsing has a total answer: text that is not a number is undefined, never a
// NaN that leaks into a component's state.
//
// @stable — follows semver: components already ship on this module and a host
// may import it directly.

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
  /** The locale the text was typed in. Its group and decimal separators are
   * learned from `Intl` rather than guessed, so "1,5" reads as one and a half in
   * German and as fifteen in English. */
  readonly locale?: string | string[];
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

/** The separators a locale writes numbers with. */
interface Separators {
  readonly group: string;
  readonly decimal: string;
}

const separators = new Map<string, Separators | null>();

/**
 * A locale's own group and decimal separators, learned from `Intl` instead of
 * assumed: "12345.6" formatted in the locale is the only honest source of
 * truth, and every hand-written table of separators is out of date somewhere.
 * Cached per locale because building a formatter is the expensive part and the
 * answer cannot change within a run.
 */
function separatorsFor(locale: string | string[]): Separators | null {
  const key = typeof locale === "string" ? locale : locale.join(",");
  const cached = separators.get(key);
  if (cached !== undefined) {
    return cached;
  }
  let found: Separators | null = null;
  try {
    const parts = new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }).formatToParts(
      12345.6,
    );
    const decimal = parts.find((part) => part.type === "decimal")?.value;
    if (decimal !== undefined) {
      found = {
        group: parts.find((part) => part.type === "group")?.value ?? ",",
        decimal,
      };
    }
  } catch {
    // An unknown locale is the host's typo, not a reason to throw while parsing.
    found = null;
  }
  separators.set(key, found);
  return found;
}

/**
 * Reads text in a named locale's conventions.
 *
 * The separators come from the locale, so the positional guess in
 * `localiseNumberText` is not needed and cannot be wrong in the same way: in
 * `de-DE` a "." is always grouping and a "," is always the decimal point. A
 * locale `Intl` does not know falls back to the positional rule rather than
 * failing the read.
 */
function localiseNumberIn(text: string, locale: string | string[]): string {
  const symbols = separatorsFor(locale);
  if (symbols === null) {
    return localiseNumberText(text);
  }
  // Grouping spaces are typed as ordinary, non-breaking or narrow spaces
  // depending on the keyboard and the app the text was pasted from.
  let work = text.replace(/[\s\u00a0\u202f\u2009\u2007]/g, "");
  if (symbols.group !== "") {
    work = work.split(symbols.group).join("");
  }
  if (symbols.decimal !== ".") {
    work = work.split(symbols.decimal).join(".");
  }
  return work;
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
    value = Number(
      options.locale === undefined
        ? localiseNumberText(trimmed)
        : localiseNumberIn(trimmed, options.locale),
    );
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

/**
 * Formats at most `digits` significant digits, the way a statistic or a compact
 * readout needs: 0.000123456 to three digits is "0.000123", and 1234567 to three
 * is "1,230,000" — not "1234567", which claims a precision the value does not
 * have.
 *
 * Significant digits rather than decimal places for the same reason: decimal
 * places say how many digits after the point, which is a different promise at
 * every magnitude. The count is clamped to 1..21, the range `Intl` accepts.
 */
export function formatSignificant(
  value: number,
  digits: number,
  options: FormatNumberOptions = {},
): string {
  const precision = Number.isFinite(digits)
    ? Math.min(21, Math.max(1, Math.trunc(digits)))
    : 3;
  return formatNumber(value, { ...options, maximumSignificantDigits: precision });
}

/**
 * A range as the locale writes it: "$5 – $10", "3–5", "1.2K–1.5K", with what both
 * ends share written once. That shared unit is the point — "5 dollars to 10
 * dollars" reads worse than "$5–$10", and only `Intl` knows where the currency
 * goes in a given language.
 *
 * `formatRange` is newer than the ES2022 typed surface and missing from older
 * engines, so the fallback joins two formatted values. It is a worse sentence but
 * never a wrong number.
 */
export function formatNumberRange(
  from: number,
  to: number,
  options: FormatNumberOptions = {},
): string {
  const { locale, fallback: fallbackText, ...format } = options;
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    return fallbackText ?? "";
  }
  try {
    const formatter = new Intl.NumberFormat(locale, format) as Intl.NumberFormat & {
      formatRange?: (start: number, end: number) => string;
    };
    if (typeof formatter.formatRange === "function") {
      return formatter.formatRange(from, to);
    }
    return `${formatter.format(from)} – ${formatter.format(to)}`;
  } catch {
    return fallbackText ?? `${from} – ${to}`;
  }
}

/**
 * A fraction written as a percentage in the locale: 0.42 is "42%", and 0.425
 * with `maximumFractionDigits: 1` is "42.5%". The input is the 0..1 fraction
 * `Intl`'s "percent" style takes, not the 0..100 number `percentOf` returns:
 * one of the two has to be converted, and the boundary that converts is the
 * caller's, not a function that would have to guess which it was handed.
 */
export function formatPercent(
  fraction: number,
  options: FormatNumberOptions = {},
): string {
  const { locale, fallback, ...format } = options;
  if (!Number.isFinite(fraction)) {
    return fallback ?? String(fraction);
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 0,
      ...format,
    }).format(fraction);
  } catch {
    return fallback ?? `${Math.round(fraction * 100)}%`;
  }
}

/**
 * A ratio as people write one, "3:4", with both numbers formatted in the locale
 * so a four-digit count keeps its separators.
 *
 * A ratio, not a fraction: 3 of 4 is "3:4" on a spec sheet and "75%" in a
 * progress bar, and only the host knows which one it is showing. `formatPercent`
 * formats the other.
 */
export function formatRatio(
  part: number,
  whole: number,
  options: FormatNumberOptions = {},
): string {
  const { locale, fallback, ...format } = options;
  if (!Number.isFinite(part) || !Number.isFinite(whole)) {
    return fallback ?? "";
  }
  const text = (value: number): string => {
    try {
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 2, ...format }).format(
        value,
      );
    } catch {
      return String(value);
    }
  };
  return `${text(part)}:${text(whole)}`;
}

/**
 * The nearest value on a step grid that starts at `base`, then clamped to the
 * bounds that exist.
 *
 * The grid is anchored rather than assumed to start at zero. A range from 5 with a
 * step of 3 steps 5, 8, 11; a zero-anchored grid would give 6, 9, 12 and quietly
 * disagree with the control's own min. Clamping happens before snapping so a value
 * outside the range snaps near the range rather than back into it from the wrong
 * side; the final clamp is what makes a bound an exact answer even when it sits
 * off the grid.
 */
export function snapNumber(
  value: number,
  step: number,
  base = 0,
  min?: number,
  max?: number,
): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(step) ||
    step <= 0 ||
    !Number.isFinite(base)
  ) {
    return clampNumber(value, min, max);
  }
  const places = Math.max(decimalsOf(step), decimalsOf(base));
  const anchored = clampNumber(value, min, max);
  const steps = Math.round((anchored - base) / step);
  return clampNumber(roundNumber(base + steps * step, places), min, max);
}

/** Everything a numeric control settles a value against: the bounds, the step
 * grid it lands on, and the precision it is written with. */
export interface NumberSettlement {
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  /** Where the step grid starts; 0 when absent. */
  readonly base?: number;
  /** Decimal places for the result; the step's own precision when absent. */
  readonly places?: number;
}

/**
 * The clamp/snap/round chain every numeric control asks for, in the one order
 * that is right: snap onto the step grid, round to the precision it is shown at,
 * then clamp — last, because rounding after a clamp can cross the bound (9.999
 * rounded to two places is 10) and a value the host calls a maximum must not come
 * back larger.
 *
 * Without a step there is nothing to snap to and only the bounds and the places
 * apply; a non-finite value keeps its bounds and is otherwise passed through,
 * because "not a number" is a parse result, not something to invent a value for.
 */
export function normalizeNumber(
  value: number,
  settlement: NumberSettlement = {},
): number {
  const { step, base, min, max, places } = settlement;
  if (!Number.isFinite(value)) {
    return clampNumber(value, min, max);
  }
  if (step === undefined) {
    const decimals = places;
    const rounded = decimals === undefined ? clampNumber(value, min, max) : roundNumber(value, decimals);
    return clampNumber(rounded, min, max);
  }
  const snapped = snapNumber(value, step, base ?? 0, min, max);
  const decimals =
    places ?? Math.max(decimalsOf(step), decimalsOf(base ?? 0));
  return clampNumber(roundNumber(snapped, decimals), min, max);
}
