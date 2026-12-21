// Colour is a foundation module: every format, conversion and contrast rule
// lives here, not in any one component. Nothing here
// touches the DOM, so the whole surface is testable with plain values, and a
// host that only wants "is this text readable on that background" does not have
// to mount a component.
//
// The acceptance rules are deliberately total: a half-typed string is not an
// error, it is undefined, and an unusable colour reads as black. That is what
// lets a text field reject a value without a throw, and lets a stylesheet fall
// back to something visible instead of "none".
//
// @stable

import { clamp } from "../internal-math";

/**
 * How the picker writes a colour out.
 *
 * `oklch` is here because CSS Color 4's perceptual space is what a designer picks
 * with now, and a picker that can only print hex, rgb and hsl makes the value it
 * reports lossy for exactly the colours people choose deliberately. The space is
 * already the kit's working space (`convertColor`, `mixPerceptual`), so the format
 * is a writer, not new maths.
 */
export const COLOR_FORMATS = ["hex", "rgb", "hsl", "hsb", "oklch"] as const;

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

// HSB is HSV under the name design tools give it: hue, saturation and brightness.
const HSB_FUNCTION = /^hsba?\(([^)]*)\)$/i;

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

/**
 * A colour as plain data, in the space it was written in.
 *
 * The channels use each space's own units, as CSS writes them, because the
 * alternative — normalising everything to 0..1 — makes `hsl(120, 100%, 50%)` read
 * back as `[120, 1, 0.5]` and every call site multiply by a hundred. The one
 * exception is `hsv`, which CSS has no syntax for: it uses the units the picker's
 * `Hsv` already publishes.
 */
export type ColorSpace =
  /** 0..1 red, green and blue. */
  | "srgb"
  /** Degrees 0..360, saturation 0..100, lightness 0..100. */
  | "hsl"
  /** Degrees 0..360, saturation 0..1, value 0..1. */
  | "hsv"
  /** Oklch lightness 0..1, chroma 0..~0.5, hue degrees 0..360. */
  | "oklch";

/** A colour: its space, three channels and an alpha from 0 to 1. */
export interface Color {
  readonly space: ColorSpace;
  readonly coords: readonly [number, number, number];
  readonly alpha: number;
}

type Vector = readonly [number, number, number];
type Matrix = readonly [Vector, Vector, Vector];

// The CSS named colours, as one string so the table costs bytes rather than a
// hundred object literals. Standard CSS Color 4 data, not this kit's invention.
const NAMED_SOURCE =
  "aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc " +
  "bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a " +
  "burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 " +
  "cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b " +
  "darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b " +
  "darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 " +
  "darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f " +
  "darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff " +
  "dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 " +
  "forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 " +
  "goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 " +
  "hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa " +
  "lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 " +
  "lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 " +
  "lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa " +
  "lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 " +
  "limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa " +
  "mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 " +
  "mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 " +
  "midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead " +
  "navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 " +
  "orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 " +
  "papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 " +
  "purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 " +
  "saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d " +
  "silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa " +
  "springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 " +
  "turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 " +
  "yellowgreen:9acd32";

const NAMED = /* @__PURE__ */ new Map<string, string>();
for (const entry of NAMED_SOURCE.split(" ")) {
  const [name, digits] = entry.split(":");
  if (name !== undefined && digits !== undefined) {
    NAMED.set(name, `#${digits}`);
  }
}

/**
 * The hex a CSS colour name stands for, or undefined for a word that names no
 * colour. Both spellings of each grey/gray pair are present because CSS has both
 * and a host may have typed either.
 */
export function namedColor(name: string): string | undefined {
  return NAMED.get(name.trim().toLowerCase());
}

const LINEAR_SRGB_TO_XYZ: Matrix = [
  [506752 / 1228815, 87881 / 245763, 12673 / 70218],
  [87098 / 409605, 175762 / 245763, 12673 / 175545],
  [7918 / 409605, 87881 / 737289, 1001167 / 1053270],
];

const XYZ_TO_LINEAR_SRGB: Matrix = [
  [12831 / 3959, -329 / 214, -1974 / 3959],
  [-851781 / 878810, 1648619 / 878810, 36519 / 878810],
  [705 / 12673, -2585 / 12673, 705 / 667],
];

const XYZ_TO_LMS: Matrix = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];

const LMS_TO_OKLAB: Matrix = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.42859224204858, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757548750474],
];

const OKLAB_TO_LMS: Matrix = [
  [1, 0.3963377773761749, 0.2158037573099136],
  [1, -0.1055613458156586, -0.0638541728258133],
  [1, -0.0894841775298119, -1.2914855480194092],
];

const LMS_TO_XYZ: Matrix = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816],
];

function multiply(matrix: Matrix, vector: Vector): Vector {
  const [x, y, z] = vector;
  return [
    matrix[0][0] * x + matrix[0][1] * y + matrix[0][2] * z,
    matrix[1][0] * x + matrix[1][1] * y + matrix[1][2] * z,
    matrix[2][0] * x + matrix[2][1] * y + matrix[2][2] * z,
  ];
}

/** sRGB's transfer function: the gamma curve that makes 0.5 mean "mid grey". */
function linearise(channel: number): number {
  const size = Math.abs(channel);
  return size <= 0.04045
    ? channel / 12.92
    : Math.sign(channel) * ((size + 0.055) / 1.055) ** 2.4;
}

function delinearise(channel: number): number {
  const size = Math.abs(channel);
  return size > 0.0031308
    ? Math.sign(channel) * (1.055 * size ** (1 / 2.4) - 0.055)
    : 12.92 * channel;
}

// sRGB in, Oklab out. Oklab is the working space for everything perceptual here —
// a mix, a distance, a gamut decision — because it is the one space where equal
// steps look like equal steps; sRGB's channels do not have that property, which is
// why a mix of blue and yellow in sRGB goes grey at the middle.
function srgbToOklab(srgb: Vector): Vector {
  const linear: Vector = [linearise(srgb[0]), linearise(srgb[1]), linearise(srgb[2])];
  const lms = multiply(XYZ_TO_LMS, multiply(LINEAR_SRGB_TO_XYZ, linear));
  return multiply(LMS_TO_OKLAB, [
    Math.cbrt(lms[0]),
    Math.cbrt(lms[1]),
    Math.cbrt(lms[2]),
  ]);
}

function oklabToSrgb(oklab: Vector): Vector {
  const lms = multiply(OKLAB_TO_LMS, oklab);
  const xyz = multiply(LMS_TO_XYZ, [lms[0] ** 3, lms[1] ** 3, lms[2] ** 3]);
  const linear = multiply(XYZ_TO_LINEAR_SRGB, xyz);
  return [delinearise(linear[0]), delinearise(linear[1]), delinearise(linear[2])];
}

/** Oklab to Oklch: the same colour as lightness, chroma and hue. */
function oklabToOklch(oklab: Vector): Vector {
  const chroma = Math.hypot(oklab[1], oklab[2]);
  const hue =
    chroma < 0.000004
      ? 0
      : ((((Math.atan2(oklab[2], oklab[1]) * 180) / Math.PI) % 360) + 360) % 360;
  return [oklab[0], chroma, hue];
}

function oklchToOklab(oklch: Vector): Vector {
  const angle = (oklch[2] * Math.PI) / 180;
  return [oklch[0], oklch[1] * Math.cos(angle), oklch[1] * Math.sin(angle)];
}

function srgbToHslUnit(srgb: Vector): Vector {
  const r = srgb[0];
  const g = srgb[1];
  const b = srgb[2];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  if (delta === 0) {
    return [0, 0, lightness * 100];
  }
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === r) {
    hue = 60 * (((g - b) / delta) % 6);
  } else if (max === g) {
    hue = 60 * ((b - r) / delta + 2);
  } else {
    hue = 60 * ((r - g) / delta + 4);
  }
  if (hue < 0) {
    hue += 360;
  }
  return [hue, saturation * 100, lightness * 100];
}

function hslToSrgbUnit(hsl: Vector): Vector {
  const h = (((hsl[0] % 360) + 360) % 360) / 60;
  const s = clamp(hsl[1], 0, 100) / 100;
  const l = clamp(hsl[2], 0, 100) / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs((h % 2) - 1));
  const m = l - chroma / 2;
  const base: Vector =
    h < 1
      ? [chroma, x, 0]
      : h < 2
        ? [x, chroma, 0]
        : h < 3
          ? [0, chroma, x]
          : h < 4
            ? [0, x, chroma]
            : h < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];
  return [base[0] + m, base[1] + m, base[2] + m];
}

function srgbToHsvUnit(srgb: Vector): Vector {
  const r = srgb[0];
  const g = srgb[1];
  const b = srgb[2];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === r) {
      hue = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      hue = 60 * ((b - r) / delta + 2);
    } else {
      hue = 60 * ((r - g) / delta + 4);
    }
  }
  if (hue < 0) {
    hue += 360;
  }
  return [hue, max === 0 ? 0 : delta / max, max];
}

function hsvToSrgbUnit(hsv: Vector): Vector {
  const h = (((hsv[0] % 360) + 360) % 360) / 60;
  const s = clamp(hsv[1], 0, 1);
  const v = clamp(hsv[2], 0, 1);
  const chroma = v * s;
  const x = chroma * (1 - Math.abs((h % 2) - 1));
  const m = v - chroma;
  const base: Vector =
    h < 1
      ? [chroma, x, 0]
      : h < 2
        ? [x, chroma, 0]
        : h < 3
          ? [0, chroma, x]
          : h < 4
            ? [0, x, chroma]
            : h < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];
  return [base[0] + m, base[1] + m, base[2] + m];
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
  const [h, s, v] = srgbToHsvUnit([rgba.r / 255, rgba.g / 255, rgba.b / 255]);
  return { h, s, v, a: rgba.a };
}

/** The channels a HSV names; hue wraps, saturation and value clamp. */
export function hsvToRgb(hsv: Hsv): Rgba {
  const [r, g, b] = hsvToSrgbUnit([hsv.h, hsv.s, hsv.v]);
  return {
    r: byte(r * 255),
    g: byte(g * 255),
    b: byte(b * 255),
    a: Math.round(clamp(hsv.a, 0, 1) * 100) / 100,
  };
}

/** The HSL a set of channels names, in percent for saturation and lightness. */
function rgbaToHsl(rgba: Rgba): { h: number; s: number; l: number } {
  const [h, s, l] = srgbToHslUnit([rgba.r / 255, rgba.g / 255, rgba.b / 255]);
  return { h, s, l };
}

function alphaText(alpha: number): string {
  return String(Math.round(clamp(alpha, 0, 1) * 100) / 100);
}

const OKLCH_FUNCTION = /^oklch\(([^)]*)\)$/i;

// Hue suffixes CSS allows. "grad" is 9/10 of a degree and "turn" is a full one,
// which is why they are factors rather than special cases.
const ANGLES: Readonly<Record<string, number>> = {
  "": 1,
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};

const NUMBER_WITH_SUFFIX = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(%|deg|grad|rad|turn)?$/i;

/**
 * One channel of a colour function.
 *
 * A channel written as a percentage is a share of the channel's range, not a
 * literal: in `rgb()` 100% is 255, which is the bug a plain `parseFloat` leaves
 * behind. Values outside the range are clamped as CSS clamps them, so
 * `rgb(300, -10, 0)` is red rather than a colour no screen can paint.
 */
function channelPart(text: string, scale: number): number | undefined {
  const trimmed = text.trim();
  if (trimmed.endsWith("%")) {
    const percent = numberPart(trimmed.slice(0, -1));
    return percent === undefined ? undefined : clamp((percent / 100) * scale, 0, scale);
  }
  const value = numberPart(trimmed);
  return value === undefined ? undefined : clamp(value, 0, scale);
}

/** A hue as degrees, wrapped into 0..360, with CSS's angle suffixes. */
function huePart(text: string): number | undefined {
  const match = NUMBER_WITH_SUFFIX.exec(text.trim());
  if (!match) {
    return undefined;
  }
  const value = Number(match[1]);
  const factor = ANGLES[(match[2] ?? "").toLowerCase()];
  if (factor === undefined || !Number.isFinite(value)) {
    return undefined;
  }
  return (((value * factor) % 360) + 360) % 360;
}

function readRgbFunction(body: string): Color | undefined {
  const pieces = parts(body);
  if (pieces.length !== 3 && pieces.length !== 4) {
    return undefined;
  }
  const r = channelPart(pieces[0] ?? "", 255);
  const g = channelPart(pieces[1] ?? "", 255);
  const b = channelPart(pieces[2] ?? "", 255);
  if (r === undefined || g === undefined || b === undefined) {
    return undefined;
  }
  return {
    space: "srgb",
    coords: [r / 255, g / 255, b / 255],
    alpha: alphaPart(pieces[3]),
  };
}

function readHslFunction(body: string): Color | undefined {
  const pieces = parts(body);
  if (pieces.length !== 3 && pieces.length !== 4) {
    return undefined;
  }
  const h = huePart(pieces[0] ?? "");
  const s = channelPart(pieces[1] ?? "", 100);
  const l = channelPart(pieces[2] ?? "", 100);
  if (h === undefined || s === undefined || l === undefined) {
    return undefined;
  }
  return { space: "hsl", coords: [h, s, l], alpha: alphaPart(pieces[3]) };
}

/**
 * HSB, read as the hsb() text the picker writes: hue in degrees, saturation and
 * brightness in percent. It is converted to sRGB at once, the space the channels
 * name, so a hex or rgb read of the same colour agrees.
 */
function readHsbFunction(body: string): Color | undefined {
  const pieces = parts(body);
  if (pieces.length !== 3 && pieces.length !== 4) {
    return undefined;
  }
  const h = huePart(pieces[0] ?? "");
  const s = channelPart(pieces[1] ?? "", 100);
  const b = channelPart(pieces[2] ?? "", 100);
  if (h === undefined || s === undefined || b === undefined) {
    return undefined;
  }
  return rgbaToColor(hsvToRgb({ h, s: s / 100, v: b / 100, a: alphaPart(pieces[3]) }));
}

/**
 * Oklch, read in CSS's syntax: `oklch(0.7 0.15 30 / 50%)`.
 *
 * A percentage is a share of the channel's CSS range, which for chroma is 0.4 —
 * the range CSS Color 4 names — so `oklch(0.7 50% 30)` means chroma 0.2. The
 * lightness percentage is a share of 1.
 */
function readOklchFunction(body: string): Color | undefined {
  const [channels = "", alphaText, extra] = body.split("/").map((part) => part.trim());
  if (extra !== undefined) {
    return undefined;
  }
  const pieces = channels.split(/\s+/).filter((piece) => piece !== "");
  if (pieces.length !== 3) {
    return undefined;
  }
  const lightness = channelPart(pieces[0] ?? "", 1);
  const chroma = channelPart(pieces[1] ?? "", 0.4);
  const hue = huePart(pieces[2] ?? "");
  if (lightness === undefined || chroma === undefined || hue === undefined) {
    return undefined;
  }
  return { space: "oklch", coords: [lightness, chroma, hue], alpha: alphaPart(alphaText) };
}

function readHexColor(digits: string): Color {
  const full =
    digits.length === 3 || digits.length === 4
      ? [...digits].map((digit) => digit + digit).join("")
      : digits;
  const byteAt = (index: number): number => Number.parseInt(full.slice(index, index + 2), 16) / 255;
  return {
    space: "srgb",
    coords: [byteAt(0), byteAt(2), byteAt(4)],
    alpha: full.length === 8 ? byteAt(6) : 1,
  };
}

/**
 * Reads any colour the kit accepts into plain data, keeping the space it was
 * written in: hex, `rgb()`/`rgba()`, `hsl()`/`hsla()`, `oklch()`, a CSS
 * colour name, or `transparent`. Returns undefined for anything else.
 *
 * Keeping the written space is what makes a round-trip honest: `hsl(120 100% 50%)`
 * comes back as HSL with hue 120, not as the `#00ff00` whose hue an sRGB round
 * trip turns grey at zero saturation. `parseColor` is the hex-shaped view of the
 * same parse for a host that only wants a hex string.
 */
export function readColor(input: string): Color | undefined {
  if (typeof input !== "string") {
    return undefined;
  }
  const text = input.trim().toLowerCase();
  if (text === "") {
    return undefined;
  }
  if (text === "transparent") {
    // CSS's transparent is black with no alpha; the channels are kept because a
    // mix towards it needs something to mix from.
    return { space: "srgb", coords: [0, 0, 0], alpha: 0 };
  }
  const rgbMatch = RGB_FUNCTION.exec(text);
  if (rgbMatch) {
    return readRgbFunction(rgbMatch[1] ?? "");
  }
  const hslMatch = HSL_FUNCTION.exec(text);
  if (hslMatch) {
    return readHslFunction(hslMatch[1] ?? "");
  }
  const hsbMatch = HSB_FUNCTION.exec(text);
  if (hsbMatch) {
    return readHsbFunction(hsbMatch[1] ?? "");
  }
  const oklchMatch = OKLCH_FUNCTION.exec(text);
  if (oklchMatch) {
    return readOklchFunction(oklchMatch[1] ?? "");
  }
  const named = namedColor(text);
  if (named !== undefined) {
    return readColor(named);
  }
  const hexMatch = HEX_COLOR.exec(text);
  return hexMatch ? readHexColor(hexMatch[1] ?? "") : undefined;
}

function hexUnit(channel: number): string {
  return Math.round(clamp(channel, 0, 1) * 255)
    .toString(16)
    .padStart(2, "0");
}

// A colour's hex, with the full-precision alpha the text carried rather than the
// two-decimal alpha a picker shows: "#abcd" has to come back as "#aabbccdd", and
// rounding alpha to 0.87 on the way through would write "#aabbccde".
function hexOf(color: Color): string {
  const mapped = isInGamut(color) ? color : toGamut(color);
  const coords = convertColor(mapped, "srgb").coords;
  const base = `#${hexUnit(coords[0])}${hexUnit(coords[1])}${hexUnit(coords[2])}`;
  const alpha = clamp(color.alpha, 0, 1);
  return alpha >= 1 ? base : `${base}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
}

/**
 * Normalises any colour the kit accepts to lowercase hex, `#rrggbb` or
 * `#rrggbbaa`. Accepts hex (3, 4, 6 or 8 digits), `rgb()`/`rgba()`,
 * `hsl()`/`hsla()`, `oklch()`, `transparent` and the CSS colour names. Returns
 * undefined for anything else, which is what lets a text field reject a half-typed
 * value without a throw.
 *
 * An `oklch()` colour outside sRGB is mapped into it by lowering its chroma, not
 * by clipping its channels: clipping a vivid colour shifts its hue, and a host
 * that typed "a strong red" should not get an orange back.
 */
export function parseColor(input: string): string | undefined {
  const color = readColor(input);
  return color === undefined ? undefined : hexOf(color);
}

/**
 * The hex a colour paints as in sRGB, with the full-precision alpha it carries.
 *
 * `parseColor` is this for a string; a host that already holds a `Color` (a
 * picker's point, for one) calls this instead of formatting and parsing again. A
 * colour outside sRGB is mapped in, as `parseColor` maps it.
 */
export function colorHex(color: Color): string {
  return hexOf(color);
}

/**
 * The encoded channels a canvas paints the colour with, 0..1 each: sRGB for the
 * sRGB gamut, Display P3 (gamma-encoded like sRGB) for P3.
 *
 * A value outside the gamut comes back past 0..1; a caller that paints checks
 * `isInGamut` first and leaves those pixels clear.
 */
export function colorChannels(
  color: Color,
  gamut: ColorGamut = "srgb",
): readonly [number, number, number] {
  if (gamut === "srgb") {
    const srgb = toSrgbUnit(color.space, color.coords);
    return [srgb[0], srgb[1], srgb[2]];
  }
  const linear = gamutChannels(color, "p3");
  return [delinearise(linear[0]), delinearise(linear[1]), delinearise(linear[2])];
}

/**
 * The display string for a colour in one of the kit's formats.
 *
 * Rounded to whole rgb/hsl channels, a two-decimal alpha and three-decimal oklch
 * lightness and chroma, because this is what a person reads: `#ff0000`,
 * `rgb(255, 0, 0)`, `hsl(0, 100%, 50%)`, `oklch(0.628 0.2578 29.23)`, and the
 * `rgba()`/`hsla()`/`oklch(… / a)` forms only when the colour is translucent.
 *
 * Oklch keeps more decimals than the other two on purpose: its channels are
 * small (lightness 0..1, chroma usually under 0.4), so rounding to whole numbers
 * would collapse every colour to a handful of values.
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
  if (format === "oklch") {
    return formatColorValue(convertColor(rgbaToColor(rgba), "oklch"));
  }
  if (format === "hsb") {
    const hsv = rgbToHsv(rgba);
    const h = Math.round(hsv.h) % 360;
    const s = Math.round(hsv.s * 100);
    const b = Math.round(hsv.v * 100);
    return rgba.a >= 1
      ? `hsb(${h}, ${s}%, ${b}%)`
      : `hsba(${h}, ${s}%, ${b}%, ${alphaText(rgba.a)})`;
  }
  const hsl = rgbaToHsl(rgba);
  const h = Math.round(hsl.h);
  const s = Math.round(hsl.s);
  const l = Math.round(hsl.l);
  return rgba.a >= 1
    ? `hsl(${h}, ${s}%, ${l}%)`
    : `hsla(${h}, ${s}%, ${l}%, ${alphaText(rgba.a)})`;
}

/** Reads a colour as channels; a string goes through `parseColor` first, and a
 * space-aware `Color` is converted rather than reinterpreted. */
function asRgba(color: Rgba | string | Color): Rgba {
  if (typeof color === "string") {
    return hexToRgb(color);
  }
  return "space" in color ? colorToRgba(color) : color;
}

/**
 * WCAG relative luminance: 0 for black, 1 for white, with the sRGB gamma
 * expansion the accessibility guidelines define. Alpha is ignored — contrast is
 * measured on the colour a person sees, and a translucent colour is measured
 * composited by the caller.
 */
export function relativeLuminance(color: Rgba | string | Color): number {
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
export function contrastRatio(
  colorA: Rgba | string | Color,
  colorB: Rgba | string | Color,
): number {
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

// ---------------------------------------------------------------------------
// Spaces
// ---------------------------------------------------------------------------

function toSrgbUnit(space: ColorSpace, coords: Vector): Vector {
  switch (space) {
    case "srgb":
      return coords;
    case "hsl":
      return hslToSrgbUnit(coords);
    case "hsv":
      return hsvToSrgbUnit(coords);
    case "oklch":
      return oklabToSrgb(oklchToOklab(coords));
  }
}

function fromSrgbUnit(space: ColorSpace, srgb: Vector): Vector {
  switch (space) {
    case "srgb":
      return srgb;
    case "hsl":
      return srgbToHslUnit(srgb);
    case "hsv":
      return srgbToHsvUnit(srgb);
    case "oklch":
      return oklabToOklch(srgbToOklab(srgb));
  }
}

/**
 * The same colour in another space.
 *
 * Every conversion goes through sRGB, which is the only space all four share, and
 * that route is deliberate: a pairwise table of six conversions is six chances to
 * get a pair backwards, and the one hop costs three multiplies. A colour already in
 * the target space is returned unchanged, so a caller can ask unconditionally.
 */
export function convertColor(color: Color, space: ColorSpace): Color {
  if (color.space === space) {
    return color;
  }
  return {
    space,
    coords: fromSrgbUnit(space, toSrgbUnit(color.space, color.coords)),
    alpha: color.alpha,
  };
}

/**
 * The channels of a colour, for a host that paints with `Rgba` as the picker
 * does.
 *
 * A colour outside sRGB — an `oklch()` with more chroma than a screen can show —
 * is clipped here, because `Rgba` is a byte triple and there is nowhere else for
 * the extra chroma to go. Use `toGamut` first when the hue matters more than the
 * vividness.
 */
export function colorToRgba(color: Color): Rgba {
  const srgb = toSrgbUnit(color.space, color.coords);
  return {
    r: byte(srgb[0] * 255),
    g: byte(srgb[1] * 255),
    b: byte(srgb[2] * 255),
    a: Math.round(clamp(color.alpha, 0, 1) * 100) / 100,
  };
}

/** Channels as plain data in the space asked for. */
export function rgbaToColor(rgba: Rgba, space: ColorSpace = "srgb"): Color {
  const srgb: Vector = [rgba.r / 255, rgba.g / 255, rgba.b / 255];
  return {
    space,
    coords: fromSrgbUnit(space, srgb),
    alpha: Math.round(clamp(rgba.a, 0, 1) * 100) / 100,
  };
}

// How far past an edge still counts as inside, so a colour that round-trips
// through Oklab and back does not fall out of its own gamut on the last bit.
const GAMUT_TOLERANCE = 0.0001;

/**
 * The screen gamut a colour is checked against: sRGB, the one every browser paints,
 * or Display P3, the wider gamut most current screens also show.
 */
export type ColorGamut = "srgb" | "p3";

// Linear sRGB to XYZ (D65) and back, then XYZ to linear Display P3 (D65). The
// Display P3 matrix is the one CSS Color 4 publishes, derived from the primaries
// and white point of the P3 spec.
const XYZ_TO_LINEAR_P3: Matrix = [
  [2.493496911941425, -0.9313836179191239, -0.40271078445071684],
  [-0.8294889695615747, 1.7626640603183463, 0.023624685841943577],
  [0.03584583024378447, -0.07617238926804182, 0.9568845240076872],
];

/** The channels of a colour in a gamut's own unit: sRGB 0..1 or linear Display P3. */
function gamutChannels(color: Color, gamut: ColorGamut): Vector {
  const srgb = toSrgbUnit(color.space, color.coords);
  if (gamut === "srgb") {
    return srgb;
  }
  const linear: Vector = [linearise(srgb[0]), linearise(srgb[1]), linearise(srgb[2])];
  return multiply(XYZ_TO_LINEAR_P3, multiply(LINEAR_SRGB_TO_XYZ, linear));
}

/**
 * Whether a screen can paint the colour, in the gamut asked for (sRGB by default).
 *
 * Every space here but Oklch lands inside sRGB by construction — an hue and a
 * saturation always name a colour a screen has. Oklch does not: its lightness and
 * chroma are a perceptual description, and a vivid one ("a strong green", chroma
 * 0.3) is outside what sRGB can show, though it can still be inside Display P3.
 * Alpha is ignored: a gamut is about colour, not opacity.
 */
export function isInGamut(color: Color, gamut: ColorGamut = "srgb"): boolean {
  return gamutChannels(color, gamut).every(
    (channel) => channel >= -GAMUT_TOLERANCE && channel <= 1 + GAMUT_TOLERANCE,
  );
}

/**
 * The closest colour the gamut can show (sRGB by default), keeping the lightness
 * and hue the colour asked for and lowering its chroma until it fits.
 *
 * The alternative is clipping each channel into 0..1, which every browser does to
 * an out-of-gamut colour and which changes the hue: a vivid green clipped to sRGB
 * comes out yellower. Lowering chroma keeps the hue and costs only vividness, which
 * is the trade CSS Color 4's own mapping makes, in twenty binary steps — enough to
 * land inside the tolerance and deterministic, unlike a step count driven by
 * "while it does not fit".
 */
export function toGamut(color: Color, gamut: ColorGamut = "srgb"): Color {
  if (isInGamut(color, gamut)) {
    return color;
  }
  const origin = convertColor(color, "oklch");
  const lightness = clamp(origin.coords[0], 0, 1);
  const hue = origin.coords[2];
  let low = 0;
  let high = Math.max(0, origin.coords[1]);
  for (let step = 0; step < 20; step += 1) {
    const middle = (low + high) / 2;
    const candidate: Color = {
      space: "oklch",
      coords: [lightness, middle, hue],
      alpha: color.alpha,
    };
    if (isInGamut(candidate, gamut)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return convertColor(
    { space: "oklch", coords: [lightness, low, hue], alpha: color.alpha },
    color.space,
  );
}

// ---------------------------------------------------------------------------
// Comparison, mixing and picking a readable foreground
// ---------------------------------------------------------------------------

function asColor(value: Color | Rgba | string): Color {
  if (typeof value === "string") {
    return readColor(value) ?? { space: "srgb", coords: [0, 0, 0], alpha: 1 };
  }
  return "space" in value ? value : rgbaToColor(value);
}

function asOklab(value: Color | Rgba | string): Vector {
  const color = asColor(value);
  return color.space === "oklch"
    ? oklchToOklab(color.coords)
    : srgbToOklab(toSrgbUnit(color.space, color.coords));
}

/**
 * How different two colours look, as ΔE in Oklab: the distance between them in the
 * one space where a step of the same size looks like the same change. About 0.02 is
 * the smallest difference most people can see, so "are these two the same colour"
 * is a comparison against that number rather than exact equality.
 *
 * Alpha is ignored, like contrast: a colour at 10% opacity is a different question
 * (composite it first) and folding opacity into the distance would call two
 * identical hues different because one is faded.
 */
export function colorDistance(
  first: Color | Rgba | string,
  second: Color | Rgba | string,
): number {
  const a = asOklab(first);
  const b = asOklab(second);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Mixes two colours in Oklab, which is what "halfway between these" means
 * perceptually: the midpoint of blue and yellow stays a colour rather than the grey
 * muddy the sRGB midpoint produces. `amount` is the share of `to`, and the result
 * is `Rgba` so it drops into the same channels the picker uses.
 *
 * Channels are premultiplied by alpha before mixing, so mixing towards a transparent
 * colour fades rather than drifting towards black — an unpremultiplied mix darkens
 * whenever one end is translucent, which is the bug that makes a fade look dirty.
 */
export function mixPerceptual(
  from: Rgba | string,
  to: Rgba | string,
  amount = 0.5,
): Rgba {
  const ratio = clamp(amount, 0, 1);
  const first = asColor(from);
  const second = asColor(to);
  const a = asOklab(first);
  const b = asOklab(second);
  const alpha = first.alpha + (second.alpha - first.alpha) * ratio;
  const channel = (index: 0 | 1 | 2): number => {
    const start = a[index] * first.alpha;
    const end = b[index] * second.alpha;
    const mixed = start + (end - start) * ratio;
    return alpha === 0 ? a[index] + (b[index] - a[index]) * ratio : mixed / alpha;
  };
  const srgb = oklabToSrgb([channel(0), channel(1), channel(2)]);
  return {
    r: byte(srgb[0] * 255),
    g: byte(srgb[1] * 255),
    b: byte(srgb[2] * 255),
    a: Math.round(clamp(alpha, 0, 1) * 100) / 100,
  };
}

/** What a foreground pick found: the colour, its contrast and whether it clears
 * the target. */
export interface ForegroundChoice {
  readonly color: Rgba;
  /** The WCAG ratio against the background, unrounded so a caller can compare. */
  readonly contrast: number;
  /** Whether `contrast` reaches the requested target. */
  readonly meetsTarget: boolean;
}

export interface ForegroundOptions {
  /** The light candidate; white when absent. */
  readonly light?: Rgba | string;
  /** The dark candidate; black when absent. */
  readonly dark?: Rgba | string;
  /** The WCAG ratio to reach; 4.5 — body text — when absent. */
  readonly target?: number;
}

/**
 * The colour to write on top of `background`: whichever of the two candidates
 * contrasts with it more.
 *
 * The result says whether it reached the target instead of quietly returning
 * unreadable text. On a mid grey both white and black sit just under 4.5, and the
 * useful answer is not "here is a colour, good luck" but "here is the better one,
 * and it is not enough" — a host can then change the background or use large text.
 *
 * A translucent background or candidate is measured as it is, alpha ignored, like
 * `contrastRatio`: compositing is the caller's decision (over white? over an
 * image?), and a function that guessed would be confidently wrong.
 */
export function pickForeground(
  background: Color | Rgba | string,
  options: ForegroundOptions = {},
): ForegroundChoice {
  const light = asRgba(options.light ?? "#ffffff");
  const dark = asRgba(options.dark ?? "#000000");
  const target =
    options.target !== undefined && Number.isFinite(options.target) && options.target > 0
      ? options.target
      : 4.5;
  const lightContrast = contrastRatio(light, background);
  const darkContrast = contrastRatio(dark, background);
  // Ties go to the light candidate: on a background where both are equally bad,
  // white text is the one that does not disappear into a dark theme.
  const chosen = lightContrast >= darkContrast ? light : dark;
  const contrast = Math.max(lightContrast, darkContrast);
  return { color: chosen, contrast, meetsTarget: contrast >= target };
}

/**
 * The CSS text for a colour in its own space, including `oklch()`, which
 * `formatColor` cannot write because its formats are the picker's three.
 *
 * `hsv` has no CSS syntax; it is written as the `hsl()` it means, because a
 * browser has to be able to read what this returns. Channel rounding follows each
 * space's convention — whole bytes for sRGB, whole percent for HSL, and
 * `precision` significant decimals for Oklch, which needs them: 0.7 and 0.75 are
 * visibly different lightnesses.
 */
export function formatColorValue(
  color: Color,
  options: { readonly precision?: number } = {},
): string {
  const places =
    options.precision === undefined || !Number.isFinite(options.precision)
      ? 3
      : Math.max(0, Math.min(8, Math.trunc(options.precision)));
  const alpha = Math.round(clamp(color.alpha, 0, 1) * 100) / 100;
  const translucent = alpha < 1;
  switch (color.space) {
    case "srgb": {
      const rgba = colorToRgba(color);
      return translucent
        ? `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${alpha})`
        : `rgb(${rgba.r}, ${rgba.g}, ${rgba.b})`;
    }
    case "hsl":
    case "hsv": {
      const hsl = color.space === "hsl" ? color.coords : convertColor(color, "hsl").coords;
      const hue = Math.round(((hsl[0] % 360) + 360) % 360);
      const saturation = Math.round(clamp(hsl[1], 0, 100));
      const lightness = Math.round(clamp(hsl[2], 0, 100));
      return translucent
        ? `hsla(${hue}, ${saturation}%, ${lightness}%, ${alpha})`
        : `hsl(${hue}, ${saturation}%, ${lightness}%)`;
    }
    case "oklch": {
      const [lightness, chroma, hue] = color.coords;
      const text = `oklch(${trimNumber(lightness, places)} ${trimNumber(chroma, places)} ${trimNumber(((hue % 360) + 360) % 360, 1)}`;
      return translucent ? `${text} / ${alpha})` : `${text})`;
    }
  }
}

// The hue words, each paired with the Oklch angle it reaches up to. Twelve
// bands rather than a continuum: a swatch announced as "between orange and
// yellow" tells a listener less than "orange" does.
const HUE_WORDS: readonly (readonly [number, string])[] = [
  [20, "pink"],
  [45, "red"],
  [70, "orange"],
  [110, "yellow"],
  [135, "lime"],
  [170, "green"],
  [215, "cyan"],
  [270, "blue"],
  [320, "purple"],
  [350, "magenta"],
  [360, "pink"],
];

/**
 * What a colour is called in words, for a swatch whose only name is the colour
 * it paints: "vivid red", "dark grayish blue", "white, 40% opaque".
 *
 * The words come from Oklch, not from the hex, because Oklch's lightness and
 * chroma are the two things a person is describing when they say "dark" and
 * "vivid"; sRGB's own channels answer neither question.
 */
export function describeColor(color: Color | Rgba | string): string {
  const source = asColor(color);
  if (source.alpha === 0) {
    return "transparent";
  }
  const [lightness, chroma, angle] = convertColor(source, "oklch").coords;
  const opacity = source.alpha < 1 ? `, ${Math.round(source.alpha * 100)}% opaque` : "";
  const gray =
    chroma < 0.02 ? (lightness < 0.15 ? "black" : lightness > 0.97 ? "white" : undefined) : undefined;
  if (gray !== undefined) {
    return gray + opacity;
  }
  const tone = lightness < 0.45 ? "dark " : lightness > 0.82 ? "light " : "";
  const strength = chroma < 0.02 ? "" : chroma < 0.08 ? "grayish " : chroma > 0.2 ? "vivid " : "";
  const hue = ((angle % 360) + 360) % 360;
  const word =
    chroma < 0.02 ? "gray" : (HUE_WORDS.find(([end]) => hue < end)?.[1] ?? "pink");
  return `${tone}${strength}${word}${opacity}`;
}

function trimNumber(value: number, places: number): string {
  const text = value.toFixed(places);
  const trimmed = text.includes(".") ? text.replace(/\.?0+$/u, "") : text;
  return trimmed === "" || trimmed === "-0" ? "0" : trimmed;
}
