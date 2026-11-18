// @vitest-environment jsdom
// drawImage, against a stub context: which call reaches the platform, with which destination rect,
// and what the context holds at the moment it is called.
//
// jsdom has no rasteriser, so the picture is not checked. What is checked is what decides where the
// picture lands and how it is smoothed and shadowed: the arguments to drawImage and the state the
// context is in when it runs. The stub's own state is read at the call, because that is the state
// the platform would paint with.

import { describe, expect, it } from "vite-plus/test";
import { drawImage } from "../src/draw";
import type { CanvasImageStyle } from "../src/draw";

/** One call the stub context received, with the context state at that moment for drawImage. */
interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
  /** The image-relevant state in effect when drawImage ran. Empty for other calls. */
  readonly state: Partial<ImageState>;
}

interface ImageState {
  readonly globalAlpha: number;
  readonly shadowColor: string;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
  readonly shadowBlur: number;
  readonly imageSmoothingEnabled: boolean;
  readonly imageSmoothingQuality: string;
}

interface Spy {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: Call[];
  /** Every property write, in order. Reads do not appear here. */
  readonly writes: Array<{ readonly key: string; readonly value: unknown }>;
}

/** The painting methods a shape or image could reach. The stub records each one. */
const PAINTING = ["setLineDash", "fillRect", "strokeRect", "fill", "stroke", "beginPath", "ellipse", "drawImage"];

/**
 * A recording context with the state drawImage reads and writes.
 *
 * `transform` is what `getTransform` returns, so a test can put a scale on the context the way a
 * camera does. Property writes go through a proxy so the test sees every write, not only the ones
 * it expects.
 */
function spy(transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }): Spy {
  const calls: Call[] = [];
  const writes: Array<{ readonly key: string; readonly value: unknown }> = [];
  const target: Record<string, unknown> = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    shadowColor: "transparent",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
    getTransform: () => transform,
  };
  const snapshot = (): Partial<ImageState> => ({
    globalAlpha: target.globalAlpha as number,
    shadowColor: target.shadowColor as string,
    shadowOffsetX: target.shadowOffsetX as number,
    shadowOffsetY: target.shadowOffsetY as number,
    shadowBlur: target.shadowBlur as number,
    imageSmoothingEnabled: target.imageSmoothingEnabled as boolean,
    imageSmoothingQuality: target.imageSmoothingQuality as string,
  });
  for (const name of PAINTING) {
    target[name] = (...args: unknown[]) => {
      calls.push({ name, args, state: name === "drawImage" ? snapshot() : {} });
    };
  }
  const ctx = new Proxy(target, {
    set(object, key, value) {
      writes.push({ key: String(key), value });
      object[String(key)] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, writes };
}

/** The drawImage calls, in order. */
function draws(spied: Spy): Call[] {
  return spied.calls.filter((call) => call.name === "drawImage");
}

/** The destination rect drawImage was given: the four numbers after the source. */
function destinationOf(call: Call): number[] {
  return call.args.slice(1).map((value) => Number(value));
}

/** A source with the fields the platform reports for its type. Stubs are cast; the real types are checked below. */
function source(fields: Record<string, unknown>): CanvasImageSource {
  return fields as unknown as CanvasImageSource;
}

const RECT = { x: 10, y: 20, width: 100, height: 50 };
const EPS = 1e-9;

describe("drawImage: placement", () => {
  it("stretch draws the source into the rect as given", () => {
    const stubbed = spy();
    const picture = source({ naturalWidth: 200, naturalHeight: 100 });
    drawImage(stubbed.ctx, picture, RECT);
    const [call] = draws(stubbed);
    expect(call?.args[0]).toBe(picture);
    expect(destinationOf(call as Call)).toEqual([10, 20, 100, 50]);
  });

  it("stretch is the default, and an explicit stretch is the same call", () => {
    const picture = source({ naturalWidth: 200, naturalHeight: 100 });
    const implicit = spy();
    const explicit = spy();
    drawImage(implicit.ctx, picture, RECT);
    drawImage(explicit.ctx, picture, RECT, { fit: "stretch" });
    expect(destinationOf(draws(implicit)[0] as Call)).toEqual(destinationOf(draws(explicit)[0] as Call));
  });

  it("contain centres a wide source vertically, keeping its aspect", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 200, naturalHeight: 100 }), { x: 0, y: 0, width: 100, height: 100 }, { fit: "contain" });
    const [dx, dy, dw, dh] = destinationOf(draws(sized)[0] as Call) as [number, number, number, number];
    expect(Math.abs(dx - 0)).toBeLessThan(EPS);
    expect(Math.abs(dw - 100)).toBeLessThan(EPS);
    expect(Math.abs(dh - 50)).toBeLessThan(EPS);
    expect(Math.abs(dy - 25)).toBeLessThan(EPS);
  });

  it("contain centres a tall source horizontally, keeping its aspect", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 100, naturalHeight: 200 }), { x: 0, y: 0, width: 100, height: 100 }, { fit: "contain" });
    const [dx, dy, dw, dh] = destinationOf(draws(sized)[0] as Call) as [number, number, number, number];
    expect(Math.abs(dx - 25)).toBeLessThan(EPS);
    expect(Math.abs(dy - 0)).toBeLessThan(EPS);
    expect(Math.abs(dw - 50)).toBeLessThan(EPS);
    expect(Math.abs(dh - 100)).toBeLessThan(EPS);
  });

  it("contain scales a small source up until it just fits", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 40, naturalHeight: 20 }), RECT, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([10, 20, 100, 50]);
  });

  it("contain keeps the source's ratio to within 1e-9 for a non-integer fit", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 3, naturalHeight: 2 }), { x: 0, y: 0, width: 100, height: 100 }, { fit: "contain" });
    const [, , dw, dh] = destinationOf(draws(sized)[0] as Call) as [number, number, number, number];
    expect(Math.abs(dw / dh - 3 / 2)).toBeLessThan(EPS);
    expect(Math.abs(dw - 100)).toBeLessThan(EPS);
  });

  it.each([
    [{ naturalWidth: 300, naturalHeight: 40 }, { x: -5, y: 7, width: 80, height: 90 }],
    [{ naturalWidth: 17, naturalHeight: 611 }, { x: 0, y: 0, width: 33, height: 12 }],
    [{ naturalWidth: 1, naturalHeight: 1 }, { x: 2, y: 3, width: 4, height: 9 }],
  ])("contain never leaves the rect (%o into %o)", (fields, target) => {
    const sized = spy();
    drawImage(sized.ctx, source(fields), target, { fit: "contain" });
    const [dx, dy, dw, dh] = destinationOf(draws(sized)[0] as Call) as [number, number, number, number];
    expect(dx).toBeGreaterThanOrEqual(target.x - EPS);
    expect(dy).toBeGreaterThanOrEqual(target.y - EPS);
    expect(dx + dw).toBeLessThanOrEqual(target.x + target.width + EPS);
    expect(dy + dh).toBeLessThanOrEqual(target.y + target.height + EPS);
  });
});

describe("drawImage: intrinsic size", () => {
  // The size a source reports is the one contain scales from. Each platform type reports it under
  // its own names, so each is pinned by a contain placement that only the right names can produce.
  const SQUARE = { x: 0, y: 0, width: 100, height: 100 };

  it("an HTMLImageElement's natural size is read, not its layout box", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 200, naturalHeight: 100, width: 999, height: 999 }), SQUARE, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([0, 25, 100, 50]);
  });

  it("an HTMLVideoElement reports its frame size", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ videoWidth: 200, videoHeight: 100 }), SQUARE, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([0, 25, 100, 50]);
  });

  it("a VideoFrame reports its display size", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ displayWidth: 200, displayHeight: 100 }), SQUARE, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([0, 25, 100, 50]);
  });

  it("an ImageBitmap, canvas or OffscreenCanvas reports its own width and height", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ width: 200, height: 100 }), SQUARE, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([0, 25, 100, 50]);
  });

  it("an SVG image is unknown, so contain stretches it", () => {
    const sized = spy();
    const svg = source({ width: { baseVal: { value: 200 } }, height: { baseVal: { value: 100 } } });
    drawImage(sized.ctx, svg, SQUARE, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([0, 0, 100, 100]);
  });

  it("an image not yet loaded (zero natural size) is unknown, so contain stretches it", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 0, naturalHeight: 0 }), SQUARE, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([0, 0, 100, 100]);
  });

  it("a non-finite size is unknown, so contain stretches it", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: Number.NaN, naturalHeight: 100 }), SQUARE, { fit: "contain" });
    expect(destinationOf(draws(sized)[0] as Call)).toEqual([0, 0, 100, 100]);
  });
});

describe("drawImage: smoothing", () => {
  it("writes smoothing on every call, not only when it changes", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT);
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT);
    const enabled = sized.writes.filter((write) => write.key === "imageSmoothingEnabled");
    expect(enabled).toHaveLength(2);
    expect(enabled.every((write) => write.value === true)).toBe(true);
  });

  it("an enlargement is drawn at high quality", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT);
    expect((draws(sized)[0] as Call).state.imageSmoothingQuality).toBe("high");
  });

  it("an enlargement along one axis alone is enough for high quality", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 500, naturalHeight: 10 }), { x: 0, y: 0, width: 100, height: 50 });
    expect((draws(sized)[0] as Call).state.imageSmoothingQuality).toBe("high");
  });

  it("a downscale is drawn at low quality", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 1000, naturalHeight: 1000 }), RECT);
    expect((draws(sized)[0] as Call).state.imageSmoothingQuality).toBe("low");
  });

  it("an exact size is drawn at low quality", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 100, naturalHeight: 50 }), RECT);
    expect((draws(sized)[0] as Call).state.imageSmoothingQuality).toBe("low");
  });

  it("a contain that enlarges is high; the same source contained smaller is low", () => {
    const up = spy();
    drawImage(up.ctx, source({ naturalWidth: 40, naturalHeight: 20 }), RECT, { fit: "contain" });
    const down = spy();
    drawImage(down.ctx, source({ naturalWidth: 400, naturalHeight: 200 }), RECT, { fit: "contain" });
    expect((draws(up)[0] as Call).state.imageSmoothingQuality).toBe("high");
    expect((draws(down)[0] as Call).state.imageSmoothingQuality).toBe("low");
  });

  it("an unknown size is low, even where the rect is larger than any natural size would be", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ width: { baseVal: { value: 1 } }, height: { baseVal: { value: 1 } } }), RECT);
    expect((draws(sized)[0] as Call).state.imageSmoothingQuality).toBe("low");
  });

  it("a zero-size source is drawn as stretch at low quality, without a throw", () => {
    const sized = spy();
    expect(() => drawImage(sized.ctx, source({ naturalWidth: 0, naturalHeight: 0 }), RECT, { fit: "contain" })).not.toThrow();
    const [call] = draws(sized);
    expect(destinationOf(call as Call)).toEqual([10, 20, 100, 50]);
    expect(call?.state.imageSmoothingQuality).toBe("low");
  });

  it("an enlargement followed by a downscale leaves the second at low quality", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT);
    drawImage(sized.ctx, source({ naturalWidth: 1000, naturalHeight: 1000 }), RECT);
    const [first, second] = draws(sized);
    expect(first?.state.imageSmoothingQuality).toBe("high");
    expect(second?.state.imageSmoothingQuality).toBe("low");
  });
});

describe("drawImage: degenerate rects", () => {
  it.each([
    ["NaN x", { x: Number.NaN, y: 0, width: 10, height: 10 }],
    ["infinite y", { x: 0, y: Number.POSITIVE_INFINITY, width: 10, height: 10 }],
    ["infinite width", { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 10 }],
    ["NaN height", { x: 0, y: 0, width: 10, height: Number.NaN }],
    ["zero width", { x: 0, y: 0, width: 0, height: 10 }],
    ["negative height", { x: 0, y: 0, width: 10, height: -4 }],
  ])("%s draws nothing and writes no state", (_label, rect) => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), rect, { fit: "contain", opacity: 0.5 });
    expect(sized.calls).toHaveLength(0);
    expect(sized.writes).toHaveLength(0);
  });
});

describe("drawImage: style", () => {
  it("opacity is written as the global alpha in effect when the picture is drawn", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT, { opacity: 0.25 });
    expect((draws(sized)[0] as Call).state.globalAlpha).toBe(0.25);
  });

  it("opacity above 1 clamps to 1 and below 0 clamps to 0", () => {
    const high = spy();
    drawImage(high.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT, { opacity: 1.5 });
    const low = spy();
    drawImage(low.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT, { opacity: -1 });
    expect((draws(high)[0] as Call).state.globalAlpha).toBe(1);
    expect((draws(low)[0] as Call).state.globalAlpha).toBe(0);
  });

  it("an absent opacity is fully opaque", () => {
    const sized = spy();
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT);
    expect((draws(sized)[0] as Call).state.globalAlpha).toBe(1);
  });

  it("a shadow is converted to bitmap units through the context's transform", () => {
    const sized = spy({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 });
    const shadow = { colour: "rgba(0,0,0,0.5)", offsetX: 3, offsetY: 4, blur: 5 };
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT, { shadow });
    const state = (draws(sized)[0] as Call).state;
    expect(state.shadowColor).toBe("rgba(0,0,0,0.5)");
    expect(state.shadowOffsetX).toBe(6);
    expect(state.shadowOffsetY).toBe(8);
    expect(state.shadowBlur).toBe(10);
  });

  it("a shadow does not leak into the next image that asks for none", () => {
    const sized = spy();
    const shadow = { colour: "rgba(0,0,0,0.5)", offsetX: 3, offsetY: 4, blur: 5 };
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT, { shadow });
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT, { shadow: null });
    const second = draws(sized)[1]?.state;
    expect(second?.shadowColor).toBe("transparent");
    expect(second?.shadowOffsetX).toBe(0);
    expect(second?.shadowOffsetY).toBe(0);
    expect(second?.shadowBlur).toBe(0);
  });

  it("fill, stroke and dash on the style are not read: the picture is the only thing drawn", () => {
    const sized = spy();
    const stray = { fill: "red", stroke: "blue", strokeWidth: 9, dash: [3, 3] } as unknown as CanvasImageStyle;
    drawImage(sized.ctx, source({ naturalWidth: 10, naturalHeight: 10 }), RECT, stray);
    const painted = sized.calls.map((call) => call.name);
    expect(painted).toEqual(["setLineDash", "drawImage"]);
    expect(sized.writes.some((write) => write.value === "red" || write.value === "blue")).toBe(false);
  });
});

describe("drawImage: source types", () => {
  it("every platform source type is assignable to CanvasImageSource without a cast", () => {
    // Type-level: this array only compiles if each type is a member of the platform union.
    const accepted: CanvasImageSource[] = [
      document.createElement("canvas"),
      {} as ImageBitmap,
      {} as OffscreenCanvas,
      {} as HTMLImageElement,
      {} as HTMLVideoElement,
      {} as SVGImageElement,
    ];
    expect(accepted).toHaveLength(6);
  });

  it("a canvas, bitmap or offscreen source reports width and height and is drawn by the same call", () => {
    const sized = spy();
    const picture = source({ width: 200, height: 100 });
    drawImage(sized.ctx, picture, RECT, { fit: "contain" });
    const [call] = draws(sized);
    expect(call?.args[0]).toBe(picture);
    expect(draws(sized)).toHaveLength(1);
  });
});
