// Value types: what a property's value *is* before it can be interpolated. A number,
// a number with a unit, a colour, or several numbers inside one string.
//
// Only what is needed to animate CSS: hex and rgb/hsl colours, the lengths, angles
// and times a CSS value can carry, and complex strings. Everything else is
// "opaque": not interpolated, and the target value is applied at the end of the
// segment.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { ParsedValue } from "./types";

/**
 * Units a value may carry. Kept explicit so a typo in a unit is an opaque value
 * rather than a silent animation to the wrong place; compared lowercased because
 * CSS units are case-insensitive.
 */
const UNITS: ReadonlySet<string> = new Set([
  "px",
  "rem",
  "em",
  "ex",
  "ch",
  "%",
  "cm",
  "mm",
  "in",
  "pt",
  "pc",
  "q",
  "deg",
  "rad",
  "grad",
  "turn",
  "s",
  "ms",
  "vh",
  "vw",
  "vmin",
  "vmax",
  "svh",
  "svw",
  "lvh",
  "lvw",
  "dvh",
  "dvw",
]);

const NUMBER_WITH_UNIT = /^(-?(?:\d+\.?\d*|\.\d+))([a-z%]+)$/i;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTIONAL = /^(rgba?|hsla?)\(([^)]*)\)$/i;
/** The shape of a colour: a broken one must not fall through to the number template. */
const COLOR_LIKE = /^(?:#|rgba?\(|hsla?\()/i;

/** A number that may be written as a percentage, which CSS colour functions allow. */
function parseChannel(token: string, percentScale: number): number | undefined {
  const text = token.trim();
  const percent = text.endsWith("%");
  const value = Number(percent ? text.slice(0, -1) : text);
  if (!Number.isFinite(value)) return undefined;
  return percent ? (value / 100) * percentScale : value;
}

/** An rgb channel, clamped: an out-of-range channel is a colour we can still show. */
function parseRgbChannel(token: string): number | undefined {
  const value = parseChannel(token, 255);
  if (value === undefined) return undefined;
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

/** Alpha is a fraction, in the 0..1 or 0%..100% form. */
function parseAlpha(token: string): number | undefined {
  const value = parseChannel(token, 1);
  if (value === undefined) return undefined;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** A hue may be a bare number (degrees) or carry deg/rad/grad/turn. */
function parseHue(token: string): number | undefined {
  const text = token.trim().toLowerCase();
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value)) return undefined;
  if (text.endsWith("turn")) return value * 360;
  // "grad" before "rad": "200grad" also ends with "rad", and the shorter suffix
  // would read a gradian hue as radians.
  if (text.endsWith("grad")) return value * 0.9;
  if (text.endsWith("rad")) return (value * 180) / Math.PI;
  if (text.endsWith("deg")) return value;
  // A bare number is degrees; anything else after it (e.g. "12px") is not a hue.
  const bare = Number(text);
  return Number.isFinite(bare) ? bare : undefined;
}

/** Saturation and lightness are percentages, tolerated as bare numbers ("100" = 100%). */
function parseFraction(token: string): number | undefined {
  const percent = parseChannel(token, 1);
  if (percent === undefined) return undefined;
  const bare = token.trim().endsWith("%") ? percent : percent / 100;
  return bare < 0 ? 0 : bare > 1 ? 1 : bare;
}

/** HSL -> RGB, so one mixer handles both notations (the mixer works in RGB). */
function hslToRgb(hue: number, saturation: number, lightness: number): { r: number; g: number; b: number } {
  const normalized = ((hue % 360) + 360) % 360;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const second = chroma * (1 - Math.abs(((normalized / 60) % 2) - 1));
  const offset = lightness - chroma / 2;
  const sector = Math.floor(normalized / 60) % 6;
  const sectors: readonly (readonly [number, number, number])[] = [
    [chroma, second, 0],
    [second, chroma, 0],
    [0, chroma, second],
    [0, second, chroma],
    [second, 0, chroma],
    [chroma, 0, second],
  ];
  const [red, green, blue] = sectors[sector] ?? [0, 0, 0];
  return {
    r: Math.round((red + offset) * 255),
    g: Math.round((green + offset) * 255),
    b: Math.round((blue + offset) * 255),
  };
}

/** Parses a hex colour body (# + 3, 4, 6 or 8 digits, already validated by the regex). */
function parseHex(digits: string): ParsedValue {
  const expand = (text: string): number => Number.parseInt(text.length === 1 ? text + text : text, 16);
  if (digits.length === 3 || digits.length === 4) {
    return {
      kind: "color",
      r: expand(digits.slice(0, 1)),
      g: expand(digits.slice(1, 2)),
      b: expand(digits.slice(2, 3)),
      a: digits.length === 4 ? expand(digits.slice(3, 4)) / 255 : 1,
    };
  }
  return {
    kind: "color",
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
    a: digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1,
  };
}

/** Parses the body of an rgb()/hsl() call, both the comma and the space/slash syntax. */
function parseFunctionalColor(spec: string, body: string): ParsedValue | undefined {
  // Commas, spaces and the modern "/ alpha" separator all become one list; the
  // notation is a syntax detail, not part of the value we animate.
  const parts = body.split(/[\s,/]+/).filter((part) => part.length > 0);
  const [first, second, third, fourth, ...rest] = parts;
  if (first === undefined || second === undefined || third === undefined) return undefined;
  if (rest.length > 0) return undefined;
  const alpha = fourth === undefined ? 1 : parseAlpha(fourth);
  if (alpha === undefined) return undefined;

  if (spec.startsWith("rgb")) {
    const r = parseRgbChannel(first);
    const g = parseRgbChannel(second);
    const b = parseRgbChannel(third);
    if (r === undefined || g === undefined || b === undefined) return undefined;
    return { kind: "color", r, g, b, a: alpha };
  }
  const hue = parseHue(first);
  const saturation = parseFraction(second);
  const lightness = parseFraction(third);
  if (hue === undefined || saturation === undefined || lightness === undefined) return undefined;
  return { kind: "color", ...hslToRgb(hue, saturation, lightness), a: alpha };
}

/** Parses one colour token, returning undefined when it is not one. */
function parseColor(input: string): ParsedValue | undefined {
  if (input.toLowerCase() === "transparent") return { kind: "color", r: 0, g: 0, b: 0, a: 0 };
  const hex = HEX.exec(input);
  if (hex !== null && hex[1] !== undefined) return parseHex(hex[1]);

  const functional = FUNCTIONAL.exec(input);
  if (functional === null) return undefined;
  const spec = functional[1]?.toLowerCase();
  const body = functional[2];
  if (spec === undefined || body === undefined) return undefined;
  return parseFunctionalColor(spec, body);
}

/**
 * A string with numbers in it: a template plus the numbers it interpolates.
 *
 * The number matcher skips digits that continue an identifier (the 3 in
 * `translate3d`, the 4 in `matrix3d`): those are part of a function name, and
 * interpolating them would rewrite the name instead of the value. Colours inside a
 * complex string need no special case — `rgba(0, 0, 0, .2)` is four numbers on the
 * same axis as everything else, and mixing them is the same per-component sRGB
 * interpolation a colour value gets.
 *
 * Rejected alternative: a full CSS value parser. It would buy gradients and
 * `calc()` and cost a grammar; the engine only needs to move numbers that are
 * already in place.
 */
function parseComplex(text: string): ParsedValue | undefined {
  // Hex colours are one CSS token, not a run of digits. Normalising them before
  // number extraction preserves leading zeroes and gives every notation the same
  // four rgba lanes, so a shadow can travel between hex and functional colours.
  const normalized = text.replace(
    /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-f])/gi,
    (token, offset: number) => {
      if (/url\(\s*$/i.test(text.slice(0, offset))) return token;
      const color = parseColor(token);
      return color?.kind === "color" ? formatColor(color) : token;
    },
  );
  // A local regex per call: a global regex keeps state in `lastIndex`, and a shared
  // one breaks the moment two parses nest or interleave.
  const token = /(?<![A-Za-z_])-?(?:\d+\.?\d*|\.\d+)/g;
  const values: number[] = [];
  let format = "";
  let cursor = 0;
  for (let match = token.exec(normalized); match !== null; match = token.exec(normalized)) {
    const parsed = Number.parseFloat(match[0]);
    if (!Number.isFinite(parsed)) continue;
    format += `${normalized.slice(cursor, match.index)}\u0000`;
    values.push(parsed);
    cursor = match.index + match[0].length;
  }
  if (values.length === 0) return undefined;
  format += normalized.slice(cursor);
  const slots = values.length;
  return {
    kind: "complex",
    values,
    format: (entries) => {
      let result = format;
      for (let index = 0; index < slots; index += 1) {
        const entry = entries[index];
        if (entry === undefined) break;
        result = result.replace("\u0000", String(entry));
      }
      return result;
    },
  };
}

/** Parses a value once, so a frame never parses a string twice. */
export function parseValue(input: number | string): ParsedValue {
  if (typeof input === "number") {
    // A non-finite number is not a value we can interpolate; opaque hands the target
    // to the writer instead of poisoning every later frame with NaN.
    return Number.isFinite(input) ? { kind: "number", value: input } : { kind: "opaque", text: String(input) };
  }
  const text = input.trim();
  if (text.length === 0) return { kind: "opaque", text: input };
  const asNumber = Number(text);
  if (Number.isFinite(asNumber)) return { kind: "number", value: asNumber };

  const color = parseColor(text);
  if (color !== undefined) return color;

  const withUnit = NUMBER_WITH_UNIT.exec(text);
  if (withUnit !== null) {
    const digits = withUnit[1];
    const unit = withUnit[2]?.toLowerCase();
    if (digits !== undefined && unit !== undefined && UNITS.has(unit)) {
      return { kind: "unit", value: Number.parseFloat(digits), unit };
    }
    // A number with a suffix we do not know is opaque, not complex: the complex path
    // would happily animate "12furlong" and turn a typo into a motion to a value we
    // cannot express. Rejected alternative: accepting any suffix as a unit, which
    // makes every misspelling animate.
    return { kind: "opaque", text };
  }

  // A broken colour stays opaque. The complex path would happily interpolate the
  // digits of "#12345" or "rgb(1,2)" and write invalid CSS every frame; a colour we
  // cannot read is a jump to the target, not a template.
  if (COLOR_LIKE.test(text)) return { kind: "opaque", text };

  const complex = parseComplex(text);
  if (complex !== undefined) return complex;
  return { kind: "opaque", text };
}

/** Clamps progress into 0..1 so a segment boundary cannot overshoot. */
function clamp01(progress: number): number {
  if (!Number.isFinite(progress) || progress <= 0) return 0;
  return progress >= 1 ? 1 : progress;
}

/** The numeric axis a parsed value can be mixed on, if it has one. */
function numericValue(value: ParsedValue): number | undefined {
  if (value.kind === "number" || value.kind === "unit") return value.value;
  return undefined;
}

/** One canonical colour notation: the two inputs may have used different ones. */
function formatColor(color: { r: number; g: number; b: number; a: number }): string {
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`;
}

/** Alpha to three places: sub-pixel transparency noise in a style string is just noise. */
function roundAlpha(alpha: number): number {
  return Math.round(alpha * 1000) / 1000;
}

/**
 * Interpolates two parsed values at `progress` 0..1. Same kind in, same kind out;
 * a kind mismatch falls back to the target, because a wrong midpoint is worse than
 * a hard switch.
 *
 * At progress 1 every branch returns the target *itself*, not `from + (to - from) * 1`,
 * which is one rounding away from it: a track finishes by writing this value, and the
 * host asked for exactly that value.
 */
export function mixValue(from: ParsedValue, to: ParsedValue, progress: number): number | string {
  const t = clamp01(progress);
  switch (to.kind) {
    case "opaque":
      return to.text;
    case "number": {
      if (t >= 1) return to.value;
      // A unit source and a number target share the numeric axis: dropping the unit
      // is what the target asked for, and the alternative (opaque) would jump.
      const start = numericValue(from) ?? to.value;
      return start + (to.value - start) * t;
    }
    case "unit": {
      if (t >= 1) return `${to.value}${to.unit}`;
      if (from.kind === "unit" && from.unit !== to.unit) {
        // A unit mismatch cannot be interpolated without a converter, which would
        // need a layout read per frame. The target wins for the whole segment: an
        // honest jump reads as "not animatable", while adding px to % produces a
        // plausible-looking wrong place. Rejected alternative: mixing the numbers
        // anyway and appending the target unit.
        return `${to.value}${to.unit}`;
      }
      const start = numericValue(from) ?? to.value;
      return `${start + (to.value - start) * t}${to.unit}`;
    }
    case "color": {
      if (from.kind !== "color") return formatColor(to);
      // The endpoints are the parsed values, not their 8-bit rounding: a percentage
      // channel (127.5) is a legal CSS value, and a track must land on it exactly.
      if (t >= 1) return formatColor(to);
      if (t <= 0) return formatColor(from);
      const mix = (start: number, end: number): number => Math.round(start + (end - start) * t);
      return formatColor({
        r: mix(from.r, to.r),
        g: mix(from.g, to.g),
        b: mix(from.b, to.b),
        a: roundAlpha(from.a + (to.a - from.a) * t),
      });
    }
    case "complex": {
      // Length equality is what makes the two templates the same shape; when it does
      // not hold, the string structure changed and there is no meaningful midpoint.
      if (t >= 1) return to.format(to.values);
      if (from.kind !== "complex" || from.values.length !== to.values.length) return to.format(to.values);
      const values = to.values.map((value, index) => {
        const start = from.values[index] ?? value;
        return start + (value - start) * t;
      });
      return to.format(values);
    }
  }
}

export type { ParsedValue };
