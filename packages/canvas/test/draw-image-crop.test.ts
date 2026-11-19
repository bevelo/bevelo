// @vitest-environment jsdom
// drawImage with a crop, against the recording stub: which source pixels the platform reads, and
// where the picture lands. A crop is normalised, so each case is checked against the source's size,
// and the invariants (the read stays inside the source; the picture stays inside the element's rect)
// are checked across a grid rather than at one hand-picked point.

import { describe, expect, it } from "vite-plus/test";
import { drawImage } from "../src/draw";
import type { CanvasImageCrop, CanvasImageStyle } from "../src/draw";
import { EPS, RECT, type Call, destinationOf, draws, source, spy } from "./support/image-recorder";

/** The nine arguments of a cropped drawImage: source rect, then destination rect. */
function nineOf(call: Call): number[] {
  return call.args.slice(1).map((value) => Number(value));
}

const WIDE = source({ naturalWidth: 100, naturalHeight: 50 });

describe("drawImage: crop reads the source", () => {
  it("a crop at x 0.8 with width 0.5 reads 0.8 of the source and the 0.2 that is left of it", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, WIDE, RECT, { crop: { x: 0.8, y: 0, width: 0.5, height: 1 } });
    const [call] = draws(stubbed);
    expect(call?.args).toHaveLength(9);
    const [sx, sy, sw, sh] = nineOf(call as Call);
    expect(Math.abs((sx ?? 0) - 0.8 * 100)).toBeLessThan(EPS);
    expect(Math.abs((sw ?? 0) - 0.2 * 100)).toBeLessThan(EPS);
    expect(sy).toBe(0);
    expect(sh).toBe(50);
    expect((sx ?? 0) + (sw ?? 0)).toBeLessThanOrEqual(100);
  });

  it("a crop that rounds past the edge on a 3-pixel source still reads inside it", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, source({ naturalWidth: 3, naturalHeight: 3 }), RECT, { crop: { x: 0.1, y: 0, width: 0.9, height: 1 } });
    const [sx, , sw] = nineOf(draws(stubbed)[0] as Call);
    expect((sx ?? 0) + (sw ?? 0)).toBeLessThanOrEqual(3);
  });

  it("a read stays inside the source across a grid of crops and sizes", () => {
    const fractions = [-0.5, -1e-9, 0, 0.1, 0.25, 0.3333333333, 0.5, 0.7, 0.9, 0.9999999999, 1, 1.5];
    const sizes = [1, 3, 7, 100, 1023, 4097];
    for (const size of sizes) {
      for (const x of fractions) {
        for (const width of fractions) {
          const stubbed = spy();
          const picture = source({ naturalWidth: size, naturalHeight: size });
          drawImage(stubbed.ctx, picture, RECT, { crop: { x, y: x, width, height: width } });
          const call = draws(stubbed)[0] as Call;
          if (call.args.length !== 9) continue; // a whole-source draw, checked by its own test below
          const [sx, sy, sw, sh] = nineOf(call);
          expect(sx).toBeGreaterThanOrEqual(0);
          expect(sy).toBeGreaterThanOrEqual(0);
          expect(sw).toBeGreaterThan(0);
          expect(sh).toBeGreaterThan(0);
          expect((sx ?? 0) + (sw ?? 0)).toBeLessThanOrEqual(size);
          expect((sy ?? 0) + (sh ?? 0)).toBeLessThanOrEqual(size);
        }
      }
    }
  });

  it("an edge past the source is clamped to it, keeping the part that is inside", () => {
    const left = spy();
    drawImage(left.ctx, WIDE, RECT, { crop: { x: -0.5, y: 0, width: 1, height: 1 } });
    const [lx, , lw] = nineOf(draws(left)[0] as Call);
    expect(lx).toBe(0);
    expect(Math.abs((lw ?? 0) - 50)).toBeLessThan(EPS);

    const right = spy();
    drawImage(right.ctx, WIDE, RECT, { crop: { x: 0.5, y: 0, width: 2, height: 1 } });
    const [rx, , rw] = nineOf(draws(right)[0] as Call);
    expect(Math.abs((rx ?? 0) - 50)).toBeLessThan(EPS);
    expect(Math.abs((rw ?? 0) - 50)).toBeLessThan(EPS);
  });

  it("the vertical axis clamps the same way", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, WIDE, RECT, { crop: { x: 0, y: 0.6, width: 1, height: 0.9 } });
    const [, sy, , sh] = nineOf(draws(stubbed)[0] as Call);
    expect(Math.abs((sy ?? 0) - 30)).toBeLessThan(EPS);
    expect(Math.abs((sh ?? 0) - 20)).toBeLessThan(EPS);
  });
});

describe("drawImage: a crop with no area, or a non-finite field, is no crop", () => {
  const WHOLE: CanvasImageCrop[] = [
    { x: Number.NaN, y: 0, width: 0.5, height: 0.5 },
    { x: 0, y: Number.POSITIVE_INFINITY, width: 0.5, height: 0.5 },
    { x: 0, y: 0, width: Number.NEGATIVE_INFINITY, height: 0.5 },
    { x: 0, y: 0, width: 0, height: 0.5 },
    { x: 0, y: 0, width: 0.5, height: 0 },
    { x: 1, y: 0, width: 0.5, height: 1 },
    { x: 2, y: 0, width: 1, height: 1 },
    { x: 0.5, y: 0, width: -0.2, height: 1 },
  ];

  it.each(WHOLE.map((crop) => [JSON.stringify(crop), crop] as const))("%s draws the whole source as a stretch", (_label, crop) => {
    const stubbed = spy();
    drawImage(stubbed.ctx, WIDE, RECT, { crop });
    const [call] = draws(stubbed);
    expect(call?.args).toHaveLength(5);
    expect(destinationOf(call as Call)).toEqual([10, 20, 100, 50]);
  });

  it("an unknown source size draws the whole source, even with a valid crop", () => {
    const stubbed = spy();
    const picture = source({ width: { baseVal: { value: 200 } }, height: { baseVal: { value: 100 } } });
    drawImage(stubbed.ctx, picture, RECT, { crop: { x: 0, y: 0, width: 0.5, height: 0.5 } });
    const [call] = draws(stubbed);
    expect(call?.args).toHaveLength(5);
    expect(destinationOf(call as Call)).toEqual([10, 20, 100, 50]);
  });

  it("a no-crop style is the same call as an absent crop", () => {
    const absent = spy();
    const explicit = spy();
    drawImage(absent.ctx, WIDE, RECT);
    drawImage(explicit.ctx, WIDE, RECT, { crop: undefined });
    expect(draws(explicit)[0]?.args).toEqual(draws(absent)[0]?.args);
  });
});

describe("drawImage: fit applies to the cropped part", () => {
  it("contain fits a 100×100 part into a 100×50 rect at half size, centred", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, source({ naturalWidth: 200, naturalHeight: 100 }), RECT, {
      fit: "contain",
      crop: { x: 0, y: 0, width: 0.5, height: 1 },
    });
    const call = draws(stubbed)[0] as Call;
    expect(nineOf(call).slice(0, 4)).toEqual([0, 0, 100, 100]);
    const [dx, dy, dw, dh] = nineOf(call).slice(4) as [number, number, number, number];
    expect(Math.abs(dw - 50)).toBeLessThan(EPS);
    expect(Math.abs(dh - 50)).toBeLessThan(EPS);
    expect(Math.abs(dx - 35)).toBeLessThan(EPS);
    expect(Math.abs(dy - 20)).toBeLessThan(EPS);
  });

  it("a contain whose division overflows falls back to stretching the cropped part into the rect", () => {
    const stubbed = spy();
    const tiny = source({ naturalWidth: 1e-300, naturalHeight: 1e-300 });
    drawImage(stubbed.ctx, tiny, RECT, { fit: "contain", crop: { x: 0, y: 0, width: 1e-10, height: 1e-10 } });
    const call = draws(stubbed)[0] as Call;
    expect(call?.args).toHaveLength(9);
    expect(nineOf(call).slice(4)).toEqual([10, 20, 100, 50]);
  });

  it("the cropped part is smoothed at high quality when it is drawn larger than the read", () => {
    const enlarged = spy();
    drawImage(enlarged.ctx, WIDE, RECT, { crop: { x: 0, y: 0, width: 0.1, height: 1 } });
    expect((draws(enlarged)[0] as Call).state.imageSmoothingQuality).toBe("high");

    const reduced = spy();
    drawImage(reduced.ctx, WIDE, RECT, { crop: { x: 0, y: 0, width: 1, height: 1 } });
    expect((draws(reduced)[0] as Call).state.imageSmoothingQuality).toBe("low");
  });
});

describe("drawImage: a crop is normalised, so a source that changes size keeps its part", () => {
  it("the same crop reads the new size on the next draw", () => {
    const frame = { videoWidth: 100, videoHeight: 100 };
    const picture = source(frame as unknown as Record<string, unknown>);
    const crop: CanvasImageStyle = { crop: { x: 0.5, y: 0, width: 0.5, height: 1 } };

    const first = spy();
    drawImage(first.ctx, picture, RECT, crop);
    expect(Math.abs((nineOf(draws(first)[0] as Call)[0] ?? 0) - 50)).toBeLessThan(EPS);

    frame.videoWidth = 400;
    frame.videoHeight = 200;
    const second = spy();
    drawImage(second.ctx, picture, RECT, crop);
    const [sx, , sw, sh] = nineOf(draws(second)[0] as Call);
    expect(Math.abs((sx ?? 0) - 200)).toBeLessThan(EPS);
    expect(Math.abs((sw ?? 0) - 200)).toBeLessThan(EPS);
    expect(sh).toBe(200);
  });
});

describe("drawImage: the picture stays inside its rect", () => {
  it.each([
    { x: 0, y: 0, width: 1, height: 1 },
    { x: 0.8, y: 0, width: 0.5, height: 1 },
    { x: 0.1, y: 0.2, width: 0.3, height: 0.7 },
    { x: -1, y: -1, width: 3, height: 3 },
    { x: 0.4, y: 0.4, width: 1e-6, height: 1e-6 },
  ] as const)("crop %o into a rect, stretched and contained, never leaves the rect", (crop) => {
    const targets = [RECT, { x: -5, y: 7, width: 80, height: 90 }, { x: 2, y: 3, width: 4, height: 9 }];
    const pictures = [
      source({ naturalWidth: 300, naturalHeight: 40 }),
      source({ naturalWidth: 17, naturalHeight: 611 }),
      source({ naturalWidth: 1, naturalHeight: 1 }),
    ];
    for (const target of targets) {
      for (const picture of pictures) {
        for (const fit of ["stretch", "contain"] as const) {
          const stubbed = spy();
          drawImage(stubbed.ctx, picture, target, { fit, crop });
          const [call] = draws(stubbed);
          const [dx, dy, dw, dh] = destinationOf(call as Call).slice(-4) as [number, number, number, number];
          expect(dx).toBeGreaterThanOrEqual(target.x - EPS);
          expect(dy).toBeGreaterThanOrEqual(target.y - EPS);
          expect(dx + dw).toBeLessThanOrEqual(target.x + target.width + EPS);
          expect(dy + dh).toBeLessThanOrEqual(target.y + target.height + EPS);
        }
      }
    }
  });
});
