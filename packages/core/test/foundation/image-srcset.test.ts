import { describe, expect, it } from "vite-plus/test";
import { selectSrcsetWidth } from "../../src/foundation/image";

const widths = [320, 640, 1280] as const;

describe("selectSrcsetWidth", () => {
  it("chooses the smallest width that supplies the device pixels the box needs", () => {
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: 1 })).toBe(320);
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: 2 })).toBe(640);
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: 3 })).toBe(1280);
  });

  it("accepts a candidate that exactly meets the target", () => {
    expect(selectSrcsetWidth({ widths, displayWidth: 320, dpr: 1 })).toBe(320);
    expect(selectSrcsetWidth({ widths, displayWidth: 320, dpr: 2 })).toBe(640);
  });

  it("falls back to the largest candidate when nothing is big enough", () => {
    expect(selectSrcsetWidth({ widths: [100, 200], displayWidth: 300, dpr: 2 })).toBe(200);
  });

  it("does not care about the order or the duplicates", () => {
    expect(selectSrcsetWidth({ widths: [1280, 640, 320], displayWidth: 300, dpr: 2 })).toBe(640);
    expect(selectSrcsetWidth({ widths: [640, 640, 320], displayWidth: 300, dpr: 2 })).toBe(640);
  });

  it("ignores widths that are not usable sizes", () => {
    expect(
      selectSrcsetWidth({
        widths: [0, -100, Number.NaN, Number.POSITIVE_INFINITY, 640],
        displayWidth: 300,
        dpr: 2,
      }),
    ).toBe(640);
  });

  it("has no answer without a box or without candidates", () => {
    expect(selectSrcsetWidth({ widths, displayWidth: 0, dpr: 2 })).toBeUndefined();
    expect(selectSrcsetWidth({ widths, displayWidth: Number.NaN, dpr: 2 })).toBeUndefined();
    expect(selectSrcsetWidth({ widths: [0, -1], displayWidth: 300, dpr: 2 })).toBeUndefined();
    expect(selectSrcsetWidth({ widths: [], displayWidth: 300, dpr: 2 })).toBeUndefined();
  });

  it("reads a broken ratio as 1", () => {
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: 0 })).toBe(320);
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: Number.NaN })).toBe(320);
  });

  it("caps the target at the host's ceiling", () => {
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: 3, maxWidth: 640 })).toBe(640);
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: 3, maxWidth: 300 })).toBe(320);
    // A broken ceiling is not a ceiling.
    expect(selectSrcsetWidth({ widths, displayWidth: 300, dpr: 3, maxWidth: 0 })).toBe(1280);
  });
});
