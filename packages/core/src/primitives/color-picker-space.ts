// Internal to the colour picker: The channels a colour picker edits, one table per colour space.
//
// Each entry says how to read and write one channel on a `Color` of its space,
// the range and step the picker moves it by, and the English name a part gives
// it. Nothing else in the picker switches on the space: an area, a slider and a
// keyboard step all go through these entries.
//
// Channel values are in display units: saturation and brightness of HSV run
// 0..100 although the `Color` stores them as 0..1, so a reader and a writer
// convert at this one place.

import { convertColor } from "../foundation/color";
import type { Color, Hsv } from "../foundation/color";
import { roundNumber } from "../foundation/number";

/** The spaces a colour picker can edit its area and sliders in. */
export type ColorPickerSpace = "hsv" | "hsl" | "oklch";

/** The names every picker accepts for its space, in the order a host reads them. */
export const COLOR_PICKER_SPACES: readonly ColorPickerSpace[] = ["hsv", "hsl", "oklch"];

/** One channel of a colour space, and how the picker reads and moves it. */
export interface ColorPickerChannel {
  /** The key a host names the channel by: `hue`, `saturation`, ... or `alpha`. */
  readonly key: string;
  /** The English name a part reports for the channel. */
  readonly name: string;
  readonly min: number;
  readonly max: number;
  /** The smallest move a key or a pointer position makes, in the channel's units. */
  readonly step: number;
  /** Whether the channel wraps past `max` back to `min`, as a hue does. */
  readonly wraps: boolean;
  /** The text a part puts after the value in an accessible description. */
  readonly unit: string;
  /** The channel's value on a colour in the table's space. */
  read(color: Color): number;
  /** The colour with this channel set to `value`, every other channel kept. */
  write(color: Color, value: number): Color;
}

type ChannelSpec = Omit<ColorPickerChannel, "wraps" | "unit"> & {
  readonly wraps?: boolean;
  readonly unit?: string;
};

const ALPHA: ChannelSpec = {
  key: "alpha",
  name: "Alpha",
  min: 0,
  max: 100,
  step: 1,
  read: (color) => color.alpha * 100,
  write: (color, value) => ({
    space: color.space,
    coords: color.coords,
    alpha: roundNumber(value / 100, 4),
  }),
};

/** A channel stored as a fraction (0..1) and shown as a percentage. */
function percentChannel(
  index: 1 | 2,
  key: string,
  name: string,
): ChannelSpec {
  return {
    key,
    name,
    min: 0,
    max: 100,
    step: 1,
    read: (color) => color.coords[index] * 100,
    write: (color, value) => {
      const coords = [...color.coords] as [number, number, number];
      coords[index] = roundNumber(value / 100, 4);
      return { space: color.space, coords, alpha: color.alpha };
    },
  };
}

/** A channel stored as it is shown: the coordinate is the displayed value. */
function rawChannel(index: number, spec: Omit<ChannelSpec, "read" | "write">): ChannelSpec {
  return {
    ...spec,
    read: (color) => color.coords[index] ?? 0,
    write: (color, value) => {
      const coords = [...color.coords] as [number, number, number];
      coords[index] = value;
      return { space: color.space, coords, alpha: color.alpha };
    },
  };
}

const HUE: Omit<ChannelSpec, "read" | "write"> = {
  key: "hue",
  name: "Hue",
  min: 0,
  max: 360,
  step: 1,
  wraps: true,
};

/** The channels of each space, the alpha last. */
const TABLE: Readonly<Record<ColorPickerSpace, readonly ChannelSpec[]>> = {
  hsv: [
    rawChannel(0, HUE),
    percentChannel(1, "saturation", "Saturation"),
    percentChannel(2, "brightness", "Brightness"),
  ],
  hsl: [
    rawChannel(0, HUE),
    rawChannel(1, { key: "saturation", name: "Saturation", min: 0, max: 100, step: 1, unit: "%" }),
    rawChannel(2, { key: "lightness", name: "Lightness", min: 0, max: 100, step: 1, unit: "%" }),
  ],
  oklch: [
    rawChannel(0, { key: "lightness", name: "Lightness", min: 0, max: 1, step: 0.01, unit: "" }),
    rawChannel(1, { key: "chroma", name: "Chroma", min: 0, max: 0.4, step: 0.004, unit: "" }),
    rawChannel(2, HUE),
  ],
};

/** The unit each channel's text carries; a channel left out has none. */
const UNITS: Readonly<Record<string, string>> = {
  hue: " degrees",
  saturation: "%",
  brightness: "%",
  lightness: "%",
  alpha: "%",
};

function finish(spec: ChannelSpec): ColorPickerChannel {
  return {
    ...spec,
    wraps: spec.wraps === true,
    unit: spec.unit ?? UNITS[spec.key] ?? "",
  };
}

/** The channels of one space, the alpha last. */
export function channelsOf(space: ColorPickerSpace): readonly ColorPickerChannel[] {
  return [...TABLE[space], ALPHA].map(finish);
}

/**
 * The channel a key names in a space.
 *
 * A channel the space does not have throws, and the message names the space and
 * the channels it does have, so a host that asked for `chroma` on an HSV picker
 * learns what it could have asked for.
 */
export function channelOf(space: ColorPickerSpace, key: string): ColorPickerChannel {
  const found = channelsOf(space).find((channel) => channel.key === key);
  if (found === undefined) {
    throw new Error(
      `Color space "${space}" has no channel "${key}". Its channels are: ` +
        channelsOf(space)
          .map((channel) => channel.key)
          .join(", ") +
        ".",
    );
  }
  return found;
}

/** The point an HSV colour names, in the HSV space. */
export function pointFromHsv(hsv: Hsv): Color {
  return { space: "hsv", coords: [hsv.h, hsv.s, hsv.v], alpha: hsv.a };
}

/** The HSV a point names, for the parts that still read HSV. */
export function hsvOfPoint(point: Color): Hsv {
  const [h, s, v] = convertColor(point, "hsv").coords;
  return { h, s, v, a: point.alpha };
}

/**
 * The value a channel takes after a move: clamped to its range and snapped to its
 * step, so a pointer and a key land on the same numbers.
 */
export function snapChannel(channel: ColorPickerChannel, value: number): number {
  const clamped = Math.min(channel.max, Math.max(channel.min, value));
  const snapped = channel.min + Math.round((clamped - channel.min) / channel.step) * channel.step;
  return roundNumber(Math.min(channel.max, Math.max(channel.min, snapped)), 6);
}

/** A fraction of a channel's range, 0 at its minimum and 1 at its maximum. */
export function fractionOf(channel: ColorPickerChannel, value: number): number {
  const span = channel.max - channel.min;
  return span === 0 ? 0 : (value - channel.min) / span;
}

/** The value a fraction of a channel's range names. */
export function valueAt(channel: ColorPickerChannel, fraction: number): number {
  return channel.min + fraction * (channel.max - channel.min);
}

/** The two channels an area edits when the host names none, per space. */
export const DEFAULT_AREA: Readonly<Record<ColorPickerSpace, string>> = {
  hsv: "saturation/brightness",
  hsl: "saturation/lightness",
  oklch: "chroma/lightness",
};

/** The area's two channels, read from its address scope ("x/y") or the space's default. */
export function axesOf(
  space: ColorPickerSpace,
  scope: string | undefined,
): { readonly x: ColorPickerChannel; readonly y: ColorPickerChannel } {
  const defaults = DEFAULT_AREA[space].split("/");
  const names = (scope ?? "").split("/");
  if (scope !== undefined && names.length !== 2) {
    throw new Error(`An area takes two channels, "x/y", and got "${scope}".`);
  }
  // An empty side keeps the space's default channel for that axis.
  return {
    x: channelOf(space, names[0] || (defaults[0] ?? "")),
    y: channelOf(space, names[1] || (defaults[1] ?? "")),
  };
}

/** A slider's channel and orientation, read from its address scope ("channel/orientation"). */
export function sliderOf(
  space: ColorPickerSpace,
  fallback: string,
  scope: string | undefined,
): { readonly channel: ColorPickerChannel; readonly vertical: boolean } {
  const [key, orientation] = (scope ?? "").split("/");
  return {
    channel: channelOf(space, key === undefined || key === "" ? fallback : key),
    vertical: orientation === "vertical",
  };
}
