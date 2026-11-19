// @vitest-environment jsdom
// drawImage with a mask, and the corner-radius rule it shares with drawRoundedRect. The clip is a
// platform state, so the suite checks three things: the clip is set before the picture is drawn and
// lies inside the element's rect; every save is paired with a restore, on the error path as well; and
// a plain element drawn after a masked, filtered picture is neither clipped nor filtered.

import { describe, expect, it } from "vite-plus/test";
import { drawEllipse, drawImage, drawRect, drawRoundedRect } from "../src/draw";
import type { CanvasImageMask, CanvasImageStyle } from "../src/draw";
import { EPS, RECT, machine, source, spy } from "./support/image-recorder";

const PICTURE = source({ naturalWidth: 300, naturalHeight: 200 });
const TWO_PI = Math.PI * 2;

/** The arguments of the first call with this name. */
function argsOf(calls: readonly { readonly name: string; readonly args: readonly unknown[] }[], name: string): number[] {
  const call = calls.find((entry) => entry.name === name);
  return (call?.args ?? []).map((value) => Number(value));
}

describe("drawImage: mask clips before the picture is drawn", () => {
  it("the clip is set after the path and before drawImage, inside a save", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "ellipse" } });
    const at = (entry: string): number => stubbed.order.indexOf(entry);
    expect(at("save")).toBeGreaterThanOrEqual(0);
    expect(at("call:ellipse")).toBeGreaterThan(at("save"));
    expect(at("call:clip")).toBeGreaterThan(at("call:ellipse"));
    expect(at("call:drawImage")).toBeGreaterThan(at("call:clip"));
    expect(at("restore")).toBeGreaterThan(at("call:drawImage"));
  });

  it("an ellipse mask is inscribed in the rect the picture was given", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "ellipse" } });
    const [cx, cy, rx, ry, start, , end] = argsOf(stubbed.calls, "ellipse");
    expect(Math.abs((cx ?? 0) - (RECT.x + RECT.width / 2))).toBeLessThan(EPS);
    expect(Math.abs((cy ?? 0) - (RECT.y + RECT.height / 2))).toBeLessThan(EPS);
    expect(Math.abs((rx ?? 0) - RECT.width / 2)).toBeLessThan(EPS);
    expect(Math.abs((ry ?? 0) - RECT.height / 2)).toBeLessThan(EPS);
    expect(start).toBe(0);
    expect(Math.abs((end ?? 0) - TWO_PI)).toBeLessThan(EPS);
  });

  it("a rounded-rect mask is the rect itself, with the radius clamped as drawRoundedRect clamps it", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "rounded-rect", radius: 10 } });
    expect(argsOf(stubbed.calls, "roundRect")).toEqual([10, 20, 100, 50, 10]);
  });

  it("the mask is the element's rect even when contain fits the picture smaller", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, source({ naturalWidth: 200, naturalHeight: 200 }), RECT, { fit: "contain", mask: { shape: "ellipse" } });
    const [cx, cy, rx, ry] = argsOf(stubbed.calls, "ellipse");
    expect(cx).toBe(60);
    expect(cy).toBe(45);
    expect(rx).toBe(50);
    expect(ry).toBe(25);
    // The picture is 50×50 inside the 100×50 rect, so the clip is wider than the picture it holds.
    const [, , dw, dh] = argsOf(stubbed.calls, "drawImage").slice(-4);
    expect(dw).toBe(50);
    expect(dh).toBe(50);
  });

  it("with no mask there is no clip and no path", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: undefined });
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: null });
    drawImage(stubbed.ctx, PICTURE, RECT);
    const names = stubbed.calls.map((call) => call.name);
    expect(names).not.toContain("clip");
    expect(names).not.toContain("ellipse");
    expect(names).not.toContain("roundRect");
  });

  it("a shape this code does not know clips nothing and does not throw", () => {
    const stubbed = spy();
    const unknown = { shape: "triangle" } as unknown as CanvasImageMask;
    expect(() => drawImage(stubbed.ctx, PICTURE, RECT, { mask: unknown })).not.toThrow();
    const names = stubbed.calls.map((call) => call.name);
    expect(names).not.toContain("clip");
    expect(names).toContain("drawImage");
  });
});

describe("drawImage: every mask stays inside its rect", () => {
  const rects = [
    RECT,
    { x: -5, y: 7, width: 80, height: 90 },
    { x: 0, y: 0, width: 33, height: 12 },
    { x: 2, y: 3, width: 4, height: 9 },
  ];
  const masks: CanvasImageMask[] = [
    { shape: "ellipse" },
    { shape: "rounded-rect", radius: 0 },
    { shape: "rounded-rect", radius: 6 },
    { shape: "rounded-rect", radius: Number.POSITIVE_INFINITY },
    { shape: "rounded-rect", radius: Number.NaN },
  ];

  for (const rect of rects) {
    for (const mask of masks) {
      it(`${mask.shape}${"radius" in mask ? ` ${mask.radius}` : ""} in ${JSON.stringify(rect)} lies inside it`, () => {
        const stubbed = spy();
        drawImage(stubbed.ctx, PICTURE, rect, { mask });
        const shape = stubbed.calls.find((call) => call.name === "ellipse" || call.name === "roundRect");
        expect(shape).toBeDefined();
        const [x, y, width, height] = shape?.name === "ellipse"
          ? [Number(shape.args[0]) - Number(shape.args[2]), Number(shape.args[1]) - Number(shape.args[3]), 2 * Number(shape.args[2]), 2 * Number(shape.args[3])]
          : shape?.args.slice(0, 4).map(Number) ?? [];
        expect(x).toBeGreaterThanOrEqual(rect.x - EPS);
        expect(y).toBeGreaterThanOrEqual(rect.y - EPS);
        expect((x ?? 0) + (width ?? 0)).toBeLessThanOrEqual(rect.x + rect.width + EPS);
        expect((y ?? 0) + (height ?? 0)).toBeLessThanOrEqual(rect.y + rect.height + EPS);
      });
    }
  }
});

describe("drawImage: the corner radius rule, shared with drawRoundedRect", () => {
  const cases: Array<readonly [string, number, number]> = [
    ["NaN is a square corner", Number.NaN, 0],
    ["+Infinity is the largest radius the rect allows", Number.POSITIVE_INFINITY, 25],
    ["-Infinity is no radius", Number.NEGATIVE_INFINITY, 0],
    ["a negative radius is no radius", -3, 0],
    ["a finite radius inside the limit is kept", 5, 5],
    ["a radius past half the shorter side is clamped", 40, 25],
  ];

  it.each(cases)("%s (drawImage mask)", (_label, radius, expected) => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "rounded-rect", radius } });
    expect(argsOf(stubbed.calls, "roundRect")[4]).toBe(expected);
  });

  it.each(cases)("%s (drawRoundedRect)", (_label, radius, expected) => {
    const stubbed = spy();
    drawRoundedRect(stubbed.ctx, RECT, radius, { fill: "red" });
    expect(argsOf(stubbed.calls, "roundRect")[4]).toBe(expected);
  });
});

describe("drawImage: state is saved and restored on every path", () => {
  it("a normal draw leaves no save open, and every save has its restore", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "ellipse" }, filter: { sepia: 1 }, opacity: 0.5 });
    expect(stubbed.open()).toBe(0);
    expect(stubbed.order.filter((entry) => entry === "save")).toHaveLength(1);
    expect(stubbed.order.filter((entry) => entry === "restore")).toHaveLength(1);
  });

  it("a platform error from drawImage still restores the state, and then throws", () => {
    const stubbed = spy({ throwOn: "drawImage" });
    expect(() => drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "ellipse" }, filter: { blur: 2 } })).toThrow(
      "platform refused drawImage",
    );
    expect(stubbed.open()).toBe(0);
    expect(stubbed.order.at(-1)).toBe("restore");
  });

  it("a platform error restores the clip, so a later plain element is not clipped", () => {
    const stubbed = machine({ throwOn: "drawImage" });
    expect(() => drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "ellipse" } })).toThrow();
    drawRect(stubbed.ctx, RECT, { fill: "red" });
    const [fill] = stubbed.paints;
    expect(fill?.name).toBe("fillRect");
    expect(fill?.state.clipped).toBe(false);
    expect(stubbed.open()).toBe(0);
    expect(stubbed.stray()).toBe(0);
  });
});

describe("drawImage: a masked, filtered picture does not leak into the next element", () => {
  it("a plain rect after a masked, filtered picture is neither clipped nor filtered", () => {
    const stubbed = machine();
    drawImage(stubbed.ctx, PICTURE, RECT, {
      mask: { shape: "rounded-rect", radius: 12 },
      filter: { blur: 4, sepia: 1, hueRotate: 90 },
      opacity: 0.25,
      shadow: { colour: "rgba(0,0,0,0.5)", offsetX: 3, offsetY: 4, blur: 5 },
    });
    drawRect(stubbed.ctx, { x: 200, y: 200, width: 10, height: 10 }, { fill: "red" });

    const plain = stubbed.paints.find((paint) => paint.name === "fillRect");
    expect(plain?.state.clipped).toBe(false);
    expect(plain?.state.filter).toBe("none");
    expect(plain?.state.globalAlpha).toBe(1);
    expect(plain?.state.shadowBlur).toBe(0);
    expect(stubbed.open()).toBe(0);
    expect(stubbed.stray()).toBe(0);
  });

  it("a plain ellipse after a masked picture is not clipped either", () => {
    const stubbed = machine();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "ellipse" } });
    drawEllipse(stubbed.ctx, { x: 200, y: 200, width: 10, height: 10 }, { fill: "blue" });
    const plain = stubbed.paints.find((paint) => paint.name === "fill");
    expect(plain?.state.clipped).toBe(false);
  });

  it("a picture with no mask after a masked one is not clipped", () => {
    const stubbed = machine();
    drawImage(stubbed.ctx, PICTURE, RECT, { mask: { shape: "ellipse" } } satisfies CanvasImageStyle);
    drawImage(stubbed.ctx, PICTURE, RECT);
    const second = stubbed.paints.filter((paint) => paint.name === "drawImage")[1];
    expect(second?.state.clipped).toBe(false);
  });
});
