import { describe, expect, it } from "vite-plus/test";
import {
  convertColor,
  isInGamut,
  readColor,
  toGamut,
} from "../src/foundation/color";
import type { Color } from "../src/foundation/color";
import {
  channelOf,
  channelsOf,
  COLOR_PICKER_SPACES,
  snapChannel,
  valueAt,
} from "../src/primitives/color-picker-space";

const SAMPLE = "#3b82f6";

function sampleIn(space: (typeof COLOR_PICKER_SPACES)[number]): Color {
  return convertColor(readColor(SAMPLE) as Color, space);
}

describe("colour picker channel table", () => {
  it.each(COLOR_PICKER_SPACES)("%s: every channel reads back what it wrote", (space) => {
    const start = sampleIn(space);
    for (const channel of channelsOf(space)) {
      const mid = valueAt(channel, 0.5);
      const written = channel.write(start, mid);
      const back = channel.read(written);
      expect(back).toBeCloseTo(mid, 6);
      // Every other channel of the colour is left as it was.
      for (const other of channelsOf(space)) {
        if (other.key === channel.key) {
          continue;
        }
        expect(other.read(written)).toBeCloseTo(other.read(start), 6);
      }
    }
  });

  it.each(COLOR_PICKER_SPACES)("%s: every channel has a range that starts below its end", (space) => {
    for (const channel of channelsOf(space)) {
      expect(channel.min).toBeLessThan(channel.max);
      expect(channel.step).toBeGreaterThan(0);
    }
  });

  it("names the space and its channels when a space has no such channel", () => {
    expect(() => channelOf("hsv", "chroma")).toThrow(/hsv.*chroma.*hue, saturation, brightness, alpha/s);
  });

  it("keeps hue on the wrapping channels only", () => {
    expect(channelOf("hsl", "hue").wraps).toBe(true);
    expect(channelOf("oklch", "hue").wraps).toBe(true);
    expect(channelOf("hsv", "saturation").wraps).toBe(false);
  });

  it("snaps a value to the channel's step and range", () => {
    const chroma = channelOf("oklch", "chroma");
    expect(snapChannel(chroma, 0.1)).toBeCloseTo(0.1, 6);
    expect(snapChannel(chroma, 0.1011)).toBeCloseTo(0.1, 6);
    expect(snapChannel(chroma, 9)).toBe(0.4);
    expect(snapChannel(channelOf("hsv", "saturation"), 33.4)).toBe(33);
  });

  it("writes the HSV saturation and brightness in percent", () => {
    const point = sampleIn("hsv");
    const saturation = channelOf("hsv", "saturation");
    expect(saturation.read(point)).toBeCloseTo(sampleIn("hsv").coords[1] * 100, 9);
    expect(saturation.write(point, 50).coords[1]).toBe(0.5);
  });
});

describe("display-p3 gamut", () => {
  it("holds every sRGB colour inside Display P3", () => {
    for (const hex of ["#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#3b82f6"]) {
      expect(isInGamut(readColor(hex) as Color, "p3")).toBe(true);
    }
  });

  it("maps an oklch colour past the P3 edge inside it, keeping its lightness", () => {
    const vivid: Color = { space: "oklch", coords: [0.7, 0.5, 150], alpha: 1 };
    expect(isInGamut(vivid, "p3")).toBe(false);
    const mapped = toGamut(vivid, "p3");
    expect(isInGamut(mapped, "p3")).toBe(true);
    const back = convertColor(mapped, "oklch");
    expect(back.coords[0]).toBeCloseTo(0.7, 3);
    expect(back.coords[2]).toBeCloseTo(150, 0);
  });

  it("maps by the sRGB gamut when no gamut is given", () => {
    const vivid: Color = { space: "oklch", coords: [0.7, 0.3, 150], alpha: 1 };
    expect(toGamut(vivid)).toEqual(toGamut(vivid, "srgb"));
    expect(toGamut(vivid, "srgb")).not.toBe(vivid);
  });

  it("returns an in-gamut colour unchanged", () => {
    const inside = readColor("#3b82f6") as Color;
    expect(toGamut(inside, "p3")).toBe(inside);
  });
});
