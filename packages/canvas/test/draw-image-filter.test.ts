// @vitest-environment jsdom
// drawImage with a filter. The filter reaches the context as a CSS string, so the suite pins what that
// string may contain (only the eight named functions, with numeric arguments that were clamped), what
// is written and in what order, and that the filter does not outlive the call. The platform applies
// the filter itself; nothing here checks pixels.

import { describe, expect, it } from "vite-plus/test";
import { drawImage, drawRect } from "../src/draw";
import type { CanvasImageFilter } from "../src/draw";
import { machine, source, spy } from "./support/image-recorder";

const PICTURE = source({ naturalWidth: 10, naturalHeight: 10 });
const RECT_BOX = { x: 10, y: 20, width: 100, height: 50 };
const WHITELIST = ["blur", "brightness", "contrast", "saturate", "grayscale", "sepia", "invert", "hue-rotate"];

/** Every filter string written to the context, in order. */
function filtersWritten(stubbed: { readonly writes: readonly { readonly key: string; readonly value: unknown }[] }): string[] {
  return stubbed.writes.filter((write) => write.key === "filter").map((write) => String(write.value));
}

/** The functions in a filter string, as name and numeric argument. */
function parse(filter: string): Array<{ readonly name: string; readonly value: number }> {
  return [...filter.matchAll(/([a-z-]+)\(([^()]*)\)/g)].map((match) => ({
    name: match[1] ?? "",
    value: Number.parseFloat(match[2] ?? ""),
  }));
}

describe("drawImage: the filter string is built from a whitelist", () => {
  it("every function a full filter writes is one of the eight, once each", () => {
    const stubbed = spy();
    const full: CanvasImageFilter = {
      blur: 2,
      brightness: 1.5,
      contrast: 2,
      saturate: 0.5,
      grayscale: 1,
      sepia: 0.25,
      invert: 0.5,
      hueRotate: 90,
    };
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: full });
    const [written] = filtersWritten(stubbed);
    const names = parse(written ?? "").map((entry) => entry.name);
    expect([...names].sort()).toEqual([...WHITELIST].sort());
    for (const name of names) expect(WHITELIST).toContain(name);
    expect(written).not.toMatch(/url|image|src|expression|var\(|;|\{/);
  });

  it("a non-finite value is dropped, and a filter with nothing left writes none", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, {
      filter: { brightness: Number.NaN, sepia: Number.POSITIVE_INFINITY, blur: Number.NEGATIVE_INFINITY, hueRotate: Number.NaN },
    });
    expect(filtersWritten(stubbed)).toEqual(["none"]);
  });

  it("values outside a function's range are clamped to it", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, {
      filter: { brightness: 99, saturate: 11, contrast: -2, grayscale: -1, sepia: 2, invert: 7, blur: -3 },
    });
    const values = Object.fromEntries(parse(filtersWritten(stubbed)[0] ?? "").map((entry) => [entry.name, entry.value]));
    expect(values).toEqual({ brightness: 10, saturate: 10, contrast: 0, grayscale: 0, sepia: 1, invert: 1, blur: 0 });
  });

  it("hue rotation is kept as given, in degrees, including past a full turn", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: { hueRotate: 450 } });
    expect(filtersWritten(stubbed)).toEqual(["hue-rotate(450deg)"]);
  });

  it("a CSS string is not accepted: it is ignored, and nothing from it reaches the context", () => {
    const stubbed = spy();
    const hostile = "blur(5px) url(https://example.invalid/x.svg)";
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: hostile as unknown as CanvasImageFilter });
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: "blur(5px)" as unknown as CanvasImageFilter });
    expect(filtersWritten(stubbed)).toEqual(["none", "none"]);
  });

  it.each([
    ["absent", undefined],
    ["null", null],
    ["empty", {}],
  ] as const)("%s filter writes none, not the last filter", (_label, filter) => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: filter as CanvasImageFilter | null | undefined });
    expect(filtersWritten(stubbed)).toEqual(["none"]);
  });
});

describe("drawImage: the filter is written where canvas reads it", () => {
  it("a platform without a filter property is drawn without the write and without a throw", () => {
    const stubbed = spy({ withoutFilter: true });
    expect(() => drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: { sepia: 1 } })).not.toThrow();
    expect(filtersWritten(stubbed)).toEqual([]);
    expect(stubbed.calls.map((call) => call.name)).toContain("drawImage");
  });

  it("the filter is written before the opacity, the shadow, and the picture", () => {
    const stubbed = spy();
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, {
      filter: { sepia: 1 },
      opacity: 0.5,
      shadow: { colour: "black", offsetX: 1, offsetY: 1, blur: 1 },
    });
    const at = (entry: string): number => stubbed.order.indexOf(entry);
    expect(at("set:filter")).toBeGreaterThanOrEqual(0);
    expect(at("set:filter")).toBeLessThan(at("set:globalAlpha"));
    expect(at("set:globalAlpha")).toBeLessThan(at("set:shadowBlur"));
    expect(at("set:shadowBlur")).toBeLessThan(at("call:drawImage"));
  });

  it("the blur is converted to bitmap pixels with the shadow's per-axis factors", () => {
    const stubbed = spy({ transform: { a: 2, b: 0, c: 0, d: 4, e: 0, f: 0 } });
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: { blur: 3 } });
    // The shadow averages the two axes for its one blur value; the filter does the same.
    expect(filtersWritten(stubbed)).toEqual(["blur(9px)"]);
  });

  it("a blur that overflows once scaled is dropped rather than written as Infinity", () => {
    const stubbed = spy({ transform: { a: 10, b: 0, c: 0, d: 10, e: 0, f: 0 } });
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: { blur: 1e308 } });
    expect(filtersWritten(stubbed)).toEqual(["none"]);
  });
});

describe("drawImage: the filter does not outlive the call", () => {
  it("a shape drawn after a filtered picture sees none", () => {
    const stubbed = machine();
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: { grayscale: 1, invert: 1 } });
    drawRect(stubbed.ctx, { x: 0, y: 0, width: 5, height: 5 }, { fill: "red" });
    const shape = stubbed.paints.find((paint) => paint.name === "fillRect");
    expect(shape?.state.filter).toBe("none");
    expect(stubbed.ctx.filter).toBe("none");
  });

  it("the caller's own filter is restored when the call returns", () => {
    const stubbed = machine();
    stubbed.ctx.filter = "sepia(0.5)";
    drawImage(stubbed.ctx, PICTURE, RECT_BOX, { filter: { blur: 2 } });
    expect(stubbed.ctx.filter).toBe("sepia(0.5)");
    expect(stubbed.open()).toBe(0);
    expect(stubbed.stray()).toBe(0);
  });
});
