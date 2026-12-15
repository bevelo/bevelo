// A number input's arithmetic and text, as plain values: the step grid, the
// bounds, how a value is written in a locale and how typed text is read back.
// The primitive and its bindings ask these questions; nothing here touches the
// DOM or keeps state.
//
// Internal module: not a public subpath.

import { decimalsOf, roundNumber } from "../foundation/number";

export { clampNumber, decimalsOf, roundNumber } from "../foundation/number";

/** How many steps Shift and Page Up/Page Down move when no `largeStep` is given. */
export const NUMBER_INPUT_BIG_STEPS = 10;

/** How a value is written: `Intl.NumberFormat` options, or a function of the value. */
export type NumberInputFormat = Intl.NumberFormatOptions | ((value: number) => string);

/** Which step a gesture moves by: Shift picks the large one, Alt the small one. */
export type NumberInputStepSize = "step" | "large" | "small";

/** The bounds and steps one number input works with. Absent bounds are infinite. */
export interface NumberInputSettings {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly largeStep: number;
  readonly smallStep: number;
}

const positive = (value: number | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const fractionDigitsCache = /* @__PURE__ */ new Map<string, number>();

function formatOptionsKey(format: Intl.NumberFormatOptions | undefined): string {
  return format === undefined ? "" : JSON.stringify(format);
}

/** The fraction digits a format shows when it names none, like 2 for a currency. */
function intlFractionDigits(format: Intl.NumberFormatOptions | undefined): number {
  const key = formatOptionsKey(format);
  const cached = fractionDigitsCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  let digits = 0;
  try {
    digits = new Intl.NumberFormat("en-US", format).resolvedOptions().maximumFractionDigits ?? 0;
  } catch {
    digits = 0;
  }
  fractionDigitsCache.set(key, digits);
  return digits;
}

/**
 * The bounds and steps from the options. A percent's value is a fraction, so
 * its default step is the smallest percent it shows, like 0.01 for whole
 * percents.
 */
export function numberInputSettings(options: {
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly step?: number | undefined;
  readonly largeStep?: number | undefined;
  readonly smallStep?: number | undefined;
  readonly format?: NumberInputFormat | undefined;
}): NumberInputSettings {
  const format = typeof options.format === "object" ? options.format : undefined;
  const fallback =
    format?.style === "percent"
      ? 10 ** -(2 + (format.maximumFractionDigits ?? format.minimumFractionDigits ?? 0))
      : 1;
  const step = positive(options.step) ? options.step : fallback;
  return {
    min: typeof options.min === "number" && !Number.isNaN(options.min) ? options.min : -Infinity,
    max: typeof options.max === "number" && !Number.isNaN(options.max) ? options.max : Infinity,
    step,
    largeStep: positive(options.largeStep)
      ? options.largeStep
      : roundNumber(step * NUMBER_INPUT_BIG_STEPS, decimalsOf(step)),
    smallStep: positive(options.smallStep) ? options.smallStep : roundNumber(step / 10, decimalsOf(step) + 1),
  };
}

const gridBase = (settings: NumberInputSettings): number => (Number.isFinite(settings.min) ? settings.min : 0);

const placesOf = (step: number, base: number): number => Math.min(20, Math.max(decimalsOf(step), decimalsOf(base)));

const clampTo = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** The highest value on a step's grid that the maximum allows. */
export function topOnGrid(settings: NumberInputSettings, step = settings.step): number {
  if (!Number.isFinite(settings.max)) {
    return settings.max;
  }
  const base = gridBase(settings);
  const count = Math.floor((settings.max - base) / step + 1e-9);
  return roundNumber(base + count * step, placesOf(step, base));
}

/** A value clamped to the bounds and snapped to the nearest step on the grid. */
export function settleNumber(value: number, settings: NumberInputSettings, step = settings.step): number {
  const base = gridBase(settings);
  const clamped = clampTo(value, settings.min, settings.max);
  const snapped = roundNumber(base + Math.round((clamped - base) / step) * step, placesOf(step, base));
  return clampTo(snapped, settings.min, topOnGrid(settings, step));
}

/**
 * `steps` steps from `from`, signed. A value between grid points moves to the
 * next point that way first, so a step never lands off the grid. The large
 * step snaps to the regular grid; the small step keeps its own, so a fine
 * change isn't rounded away.
 */
export function stepNumberInput(
  from: number,
  steps: number,
  settings: NumberInputSettings,
  size: NumberInputStepSize = "step",
): number {
  if (size === "large") {
    return settleNumber(from + steps * settings.largeStep, settings);
  }
  const step = size === "small" ? settings.smallStep : settings.step;
  const base = gridBase(settings);
  const position = (from - base) / step;
  const target = steps > 0 ? Math.floor(position + 1e-9) + steps : Math.ceil(position - 1e-9) + steps;
  const next = roundNumber(base + target * step, placesOf(step, base));
  return clampTo(next, settings.min, topOnGrid(settings, step));
}

/** Whether the value is at the bound a step in `direction` moves toward. */
export function atNumberBound(
  value: number | null,
  direction: number,
  settings: NumberInputSettings,
  step = settings.step,
): boolean {
  if (value === null) {
    return false;
  }
  return direction > 0 ? value >= topOnGrid(settings, step) : value <= settings.min;
}

/**
 * The options a value is written with. Without a fraction limit of its own,
 * a format shows at least as many decimals as `step` has, so every value a
 * step reaches can be seen.
 */
export function displayFormat(
  format: Intl.NumberFormatOptions | undefined,
  step: number,
  precision?: number,
): Intl.NumberFormatOptions {
  const options: Intl.NumberFormatOptions = { ...format };
  if (options.maximumFractionDigits !== undefined || options.maximumSignificantDigits !== undefined) {
    return options;
  }
  if (precision !== undefined && Number.isFinite(precision)) {
    const places = Math.max(0, Math.min(20, Math.trunc(precision)));
    return { ...options, minimumFractionDigits: places, maximumFractionDigits: places };
  }
  const decimals = decimalsOf(step) - (options.style === "percent" ? 2 : 0);
  options.maximumFractionDigits = Math.max(options.minimumFractionDigits ?? 0, decimals, intlFractionDigits(format));
  return options;
}

const formatters = /* @__PURE__ */ new Map<string, Intl.NumberFormat | null>();
const writeFormatters = /* @__PURE__ */ new Map<string, Intl.NumberFormat | null>();

function formatterFor(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat | null {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (formatter === undefined) {
    try {
      formatter = new Intl.NumberFormat(locale, options);
    } catch {
      formatter = null;
    }
    formatters.set(key, formatter);
  }
  return formatter;
}

function writeFormatterFor(
  locale: string,
  format: Intl.NumberFormatOptions | undefined,
  step: number,
  precision: number | undefined,
): Intl.NumberFormat | null {
  const key = `${locale}|${formatOptionsKey(format)}|${step}|${precision ?? ""}`;
  let formatter = writeFormatters.get(key);
  if (formatter === undefined) {
    formatter = formatterFor(locale, displayFormat(format, step, precision));
    writeFormatters.set(key, formatter);
  }
  return formatter;
}

/** A value as the field shows it; empty for no value. */
export function writeNumber(
  value: number | null,
  locale: string,
  format: NumberInputFormat | undefined,
  step: number,
  precision?: number,
): string {
  if (value === null || !Number.isFinite(value)) {
    return "";
  }
  if (typeof format === "function") {
    try {
      return format(value);
    } catch {
      return String(value);
    }
  }
  const formatter = writeFormatterFor(locale, format, step, precision);
  return formatter === null ? String(value) : formatter.format(value);
}

/** The marks a locale writes numbers with, learned from `Intl`. */
interface NumberSymbols {
  readonly group: string;
  readonly decimal: string;
  /** Text around the digits that reading skips, like "$", "%" or " €". */
  readonly affixes: readonly string[];
  readonly percent: boolean;
}

const symbolCache = /* @__PURE__ */ new Map<string, NumberSymbols>();

function symbolsFor(locale: string, format: Intl.NumberFormatOptions | undefined): NumberSymbols {
  const key = `${locale}|${formatOptionsKey(format)}`;
  const cached = symbolCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  let group = ",";
  let decimal = ".";
  const affixes = new Set<string>();
  try {
    const options: Intl.NumberFormatOptions = { ...format, minimumFractionDigits: 1, maximumFractionDigits: 1 };
    delete options.maximumSignificantDigits;
    delete options.minimumSignificantDigits;
    for (const part of new Intl.NumberFormat(locale, options).formatToParts(-12345.6)) {
      if (part.type === "group") {
        group = part.value;
      } else if (part.type === "decimal") {
        decimal = part.value;
      } else if (part.type !== "integer" && part.type !== "fraction" && part.type !== "minusSign") {
        const trimmed = part.value.trim();
        if (trimmed !== "") {
          affixes.add(trimmed);
        }
      }
    }
  } catch {
    // An unknown locale reads with English marks.
  }
  const symbols: NumberSymbols = {
    group: group.replace(SPACES, ""),
    decimal,
    // Longer affixes first, so "US$" goes before "$".
    affixes: [...affixes].sort((a, b) => b.length - a.length),
    percent: format?.style === "percent",
  };
  symbolCache.set(key, symbols);
  return symbols;
}

const SPACES = /[\s    ]/g;
const MINUS = /[−－‒–—﹣]/g;

function hasUnicodeMarks(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) >= 0x2000) {
      return true;
    }
  }
  return false;
}

/** Typed text in plain ASCII digits, one "." and one "-", or what's left that isn't a number. */
function normalize(text: string, symbols: NumberSymbols): string {
  let work = hasUnicodeMarks(text)
    ? text
        .replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10))
        .replace(/．/g, ".")
        .replace(/，/g, ",")
        .replace(MINUS, "-")
    : text;
  for (let i = 0; i < symbols.affixes.length; i += 1) {
    const affix = symbols.affixes[i]!;
    if (work.includes(affix)) {
      work = work.split(affix).join("");
    }
  }
  work = work.replace(SPACES, "");
  if (symbols.group !== "" && work.includes(symbols.group)) {
    work = work.split(symbols.group).join("");
  }
  if (symbols.decimal !== "." && work.includes(symbols.decimal)) {
    work = work.split(symbols.decimal).join(".");
  }
  return work;
}

/**
 * Reads typed text in the locale and format it shows with: "$2,000" in
 * English, "2.000,25 $" in German, full-width digits from an input method.
 * Null when it isn't a number.
 */
export function readNumber(
  text: string,
  locale: string,
  format: NumberInputFormat | undefined,
  parse?: (text: string) => number | undefined,
): number | null {
  if (typeof format === "function" || parse !== undefined) {
    if (parse === undefined) {
      const plain = Number(text.trim());
      return text.trim() !== "" && Number.isFinite(plain) ? plain : null;
    }
    try {
      const value = parse(text);
      return value === undefined || !Number.isFinite(value) ? null : value;
    } catch {
      return null;
    }
  }
  const symbols = symbolsFor(locale, format);
  const plain = normalize(text, symbols);
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(plain)) {
    return null;
  }
  const value = Number(plain);
  if (!Number.isFinite(value)) {
    return null;
  }
  return symbols.percent ? roundNumber(value / 100, decimalsOf(value) + 2) : value;
}

/** Whether text could still become a number as typing goes on, like "-" or "1,". */
export function couldBeNumber(
  text: string,
  locale: string,
  format: NumberInputFormat | undefined,
  allowNegative: boolean,
): boolean {
  if (typeof format === "function") {
    return true;
  }
  const plain = normalize(text, symbolsFor(locale, format));
  return (allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/).test(plain);
}

/** The keypad a phone shows: decimal when a value can have a fraction. */
export function numberInputMode(
  format: NumberInputFormat | undefined,
  step: number,
  precision?: number,
): "decimal" | "numeric" {
  if (decimalsOf(step) > 0 || (precision ?? 0) > 0) {
    return "decimal";
  }
  if (typeof format === "object") {
    return (displayFormat(format, step).maximumFractionDigits ?? 0) > 0 && format.style !== undefined
      ? "decimal"
      : "numeric";
  }
  return "numeric";
}
