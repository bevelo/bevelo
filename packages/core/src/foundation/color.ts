// Colour is a foundation module: every format, conversion and contrast rule
// lives here, not in the picker that happened to need it first. Nothing here
// touches the DOM, so the whole surface is testable with plain values, and a
// host that only wants "is this text readable on that background" does not have
// to mount a component.
//
// The acceptance rules are deliberately total: a half-typed string is not an
// error, it is undefined, and an unusable colour reads as black. That is what
// lets a text field reject a value without a throw, and lets a stylesheet fall
// back to something visible instead of "none".

/** How the picker writes a colour out. */
export const COLOR_FORMATS = ["hex", "rgb", "hsl"] as const;

export type ColorFormat = (typeof COLOR_FORMATS)[number];

/** Hue in degrees [0, 360); saturation, value and alpha in [0, 1]. */
export interface Hsv {
  readonly h: number;
  readonly s: number;
  readonly v: number;
  readonly a: number;
}

/** Channels in [0, 255]; alpha in [0, 1]. */
export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const HEX_COLOR = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_FUNCTION = /^rgba?\(([^)]*)\)$/i;
const HSL_FUNCTION = /^hsla?\(([^)]*)\)$/i;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function byte(value: number): number {
  return Math.round(clamp(value, 0, 255));
}

function hexByte(value: number): string {
  return byte(value).toString(16).padStart(2, "0");
}

function parts(body: string): string[] {
  return body
    .split(/[\s,/]+/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

function numberPart(text: string): number | undefined {
  const value = Number.parseFloat(text);
  return Number.isFinite(value) ? value : undefined;
}

function alphaPart(text: string | undefined): number {
  if (text === undefined) {
    return 1;
  }
  const parsed = numberPart(text);
  if (parsed === undefined) {
    return 1;
  }
  return clamp(text.endsWith("%") ? parsed / 100 : parsed, 0, 1);
}

/** The hex a set of channels names, with an alpha pair only when translucent. */
export function rgbToHex(rgba: Rgba): string {
  const base = `#${hexByte(rgba.r)}${hexByte(rgba.g)}${hexByte(rgba.b)}`;
  return rgba.a >= 1 ? base : `${base}${hexByte(rgba.a * 255)}`;
}

/**
 * The channels behind a colour string. Any form `parseColor` accepts works, and
 * an unusable string reads as black rather than throwing: a colour that cannot
 * be read still has to paint something.
 *
 * Alpha is rounded to two decimals here, which is the precision the picker
 * shows; keeping more would make a round-trip through a hex change the number
 * the user typed.
 */
export function hexToRgb(hex: string): Rgba {
  const normalized = parseColor(hex) ?? "#000000";
  const digits = normalized.slice(1);
  const alpha = digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1;
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
    a: Math.round(alpha * 100) / 100,
  };
}

/** The HSV a set of channels names. */
export function rgbToHsv(rgba: Rgba): Hsv {
  const r = rgba.r / 255;
  const g = rgba.g / 255;
  const b = rgba.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }
  if (h < 0) {
    h += 360;
  }
  return {
    h,
    s: max === 0 ? 0 : delta / max,
    v: max,
    a: rgba.a,
  };
}

/** The channels a HSV names; hue wraps, saturation and value clamp. */
export function hsvToRgb(hsv: Hsv): Rgba {
  const h = (((hsv.h % 360) + 360) % 360) / 60;
  const s = clamp(hsv.s, 0, 1);
  const v = clamp(hsv.v, 0, 1);
  const chroma = v * s;
  const x = chroma * (1 - Math.abs((h % 2) - 1));
  const m = v - chroma;
  let rgb: [number, number, number];
  if (h < 1) {
    rgb = [chroma, x, 0];
  } else if (h < 2) {
    rgb = [x, chroma, 0];
  } else if (h < 3) {
    rgb = [0, chroma, x];
  } else if (h < 4) {
    rgb = [0, x, chroma];
  } else if (h < 5) {
    rgb = [x, 0, chroma];
  } else {
    rgb = [chroma, 0, x];
  }
  return {
    r: byte((rgb[0] + m) * 255),
    g: byte((rgb[1] + m) * 255),
    b: byte((rgb[2] + m) * 255),
    a: Math.round(clamp(hsv.a, 0, 1) * 100) / 100,
  };
}

function rgbaToHsl(rgba: Rgba): { h: number; s: number; l: number } {
  const r = rgba.r / 255;
  const g = rgba.g / 255;
  const b = rgba.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) {
    return { h: 0, s: 0, l: l * 100 };
  }
  const s = delta / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) {
    h = 60 * (((g - b) / delta) % 6);
  } else if (max === g) {
    h = 60 * ((b - r) / delta + 2);
  } else {
    h = 60 * ((r - g) / delta + 4);
  }
  if (h < 0) {
    h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

function alphaText(alpha: number): string {
  return String(Math.round(clamp(alpha, 0, 1) * 100) / 100);
}

/**
 * Normalises any colour the kit accepts to lowercase hex, `#rrggbb` or
 * `#rrggbbaa`. Accepts hex (3, 4, 6 or 8 digits), `rgb()`/`rgba()` and
 * `hsl()`/`hsla()`, with percentages where CSS allows them. Returns undefined
 * for anything else, which is what lets a text field reject a half-typed value
 * without a throw.
 */
export function parseColor(input: string): string | undefined {
  if (typeof input !== "string") {
    return undefined;
  }
  const text = input.trim().toLowerCase();
  if (text === "") {
    return undefined;
  }

  const rgbMatch = RGB_FUNCTION.exec(text);
  if (rgbMatch) {
    const pieces = parts(rgbMatch[1] ?? "");
    if (pieces.length !== 3 && pieces.length !== 4) {
      return undefined;
    }
    const channels = pieces.slice(0, 3).map((piece) => numberPart(piece));
    if (channels.some((channel) => channel === undefined)) {
      return undefined;
    }
    const [r, g, b] = channels as number[];
    return rgbToHex({
      r: byte(r ?? 0),
      g: byte(g ?? 0),
      b: byte(b ?? 0),
      a: alphaPart(pieces[3]),
    });
  }

  const hslMatch = HSL_FUNCTION.exec(text);
  if (hslMatch) {
    const pieces = parts(hslMatch[1] ?? "");
    if (pieces.length !== 3 && pieces.length !== 4) {
      return undefined;
    }
    const [hueText, satText, lightText] = pieces as [string, string, string];
    const hue = numberPart(hueText);
    const saturation = numberPart(satText);
    const lightness = numberPart(lightText);
    if (hue === undefined || saturation === undefined || lightness === undefined) {
      return undefined;
    }
    const h = (((hue % 360) + 360) % 360) / 60;
    const s = clamp(saturation, 0, 100) / 100;
    const l = clamp(lightness, 0, 100) / 100;
    const chroma = (1 - Math.abs(2 * l - 1)) * s;
    const x = chroma * (1 - Math.abs((h % 2) - 1));
    const m = l - chroma / 2;
    let rgb: [number, number, number];
    if (h < 1) {
      rgb = [chroma, x, 0];
    } else if (h < 2) {
      rgb = [x, chroma, 0];
    } else if (h < 3) {
      rgb = [0, chroma, x];
    } else if (h < 4) {
      rgb = [0, x, chroma];
    } else if (h < 5) {
      rgb = [x, 0, chroma];
    } else {
      rgb = [chroma, 0, x];
    }
    return rgbToHex({
      r: byte((rgb[0] + m) * 255),
      g: byte((rgb[1] + m) * 255),
      b: byte((rgb[2] + m) * 255),
      a: alphaPart(pieces[3]),
    });
  }

  const hexMatch = HEX_COLOR.exec(text);
  if (!hexMatch) {
    return undefined;
  }
  let digits = hexMatch[1] ?? "";
  if (digits.length === 3 || digits.length === 4) {
    digits = [...digits].map((digit) => digit + digit).join("");
  }
  return `#${digits}`;
}

/**
 * The display string for a colour in one of the kit's formats.
 *
 * Rounded to whole rgb/hsl channels and a two-decimal alpha, because this is
 * what a person reads: `#ff0000`, `rgb(255, 0, 0)`, `hsl(0, 100%, 50%)`, and
 * the `rgba()`/`hsla()` forms only when the colour is translucent.
 */
export function formatColor(hex: string, format: ColorFormat): string {
  const normalized = parseColor(hex) ?? "#000000";
  if (format === "hex") {
    return normalized;
  }
  const rgba = hexToRgb(normalized);
  if (format === "rgb") {
    return rgba.a >= 1
      ? `rgb(${rgba.r}, ${rgba.g}, ${rgba.b})`
      : `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${alphaText(rgba.a)})`;
  }
  const hsl = rgbaToHsl(rgba);
  const h = Math.round(hsl.h);
  const s = Math.round(hsl.s);
  const l = Math.round(hsl.l);
  return rgba.a >= 1
    ? `hsl(${h}, ${s}%, ${l}%)`
    : `hsla(${h}, ${s}%, ${l}%, ${alphaText(rgba.a)})`;
}

/** Reads a colour as channels; a string goes through `parseColor` first. */
function asRgba(color: Rgba | string): Rgba {
  return typeof color === "string" ? hexToRgb(color) : color;
}

/**
 * WCAG relative luminance: 0 for black, 1 for white, with the sRGB gamma
 * expansion the accessibility guidelines define. Alpha is ignored — contrast is
 * measured on the colour a person sees, and a translucent colour is measured
 * composited by the caller.
 */
export function relativeLuminance(color: Rgba | string): number {
  const rgba = asRgba(color);
  const channel = (value: number): number => {
    const c = clamp(value, 0, 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgba.r) + 0.7152 * channel(rgba.g) + 0.0722 * channel(rgba.b);
}

/**
 * WCAG contrast ratio between two colours, from 1 (identical) to 21 (black on
 * white). The two WCAG thresholds are 4.5 for body text and 3 for large text or
 * non-text UI; the number is returned unrounded so a caller can compare it.
 */
export function contrastRatio(colorA: Rgba | string, colorB: Rgba | string): number {
  const first = relativeLuminance(colorA);
  const second = relativeLuminance(colorB);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Mixes two colours. `amount` is the share of `to` in the result: 0 returns
 * `from`, 1 returns `to`, and 0.5 is halfway. Channels interpolate in sRGB,
 * which is what a designer means by "halfway between these two swatches"; alpha
 * interpolates too, so mixing into a transparent colour can produce a
 * translucent one.
 */
export function mix(from: Rgba, to: Rgba, amount = 0.5): Rgba {
  const ratio = clamp(amount, 0, 1);
  const join = (a: number, b: number): number => a + (b - a) * ratio;
  return {
    r: byte(join(from.r, to.r)),
    g: byte(join(from.g, to.g)),
    b: byte(join(from.b, to.b)),
    a: Math.round(clamp(join(from.a, to.a), 0, 1) * 100) / 100,
  };
}
