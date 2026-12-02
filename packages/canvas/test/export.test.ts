// renderToBitmap, against a stub factory: which pixels are asked for, which camera is declared,
// and which mistakes are named errors.
//
// The suite runs in jsdom, but the function's Node story is what the stub proves: every test
// injects a factory, so nothing here reaches for a real canvas — the same way the capabilities
// gate imports the module in a DOM-less Node process and only the default factory would care.

import { describe, expect, it } from "vite-plus/test";
import { renderToBitmap, renderToSvg } from "../src/export";
import type { BitmapCanvasFactory, RenderedBitmap } from "../src/export";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { MAX_BACKING_SIDE } from "../src/surface";
import type { CanvasRenderer } from "../src/types";
import type { Rect } from "../src/surface";
import { drawRect, drawTextBlock } from "../src/draw";
import { recordingContext } from "./support/recorder";
import type { Recorded } from "./support/recorder";

/** Two elements, ascending by order, far enough apart to make the union interesting. */
function twoElements(): MemoryElement[] {
  return [
    { id: "a", order: "a", bounds: { x: 0, y: 0, width: 10, height: 15 } },
    { id: "b", order: "b", bounds: { x: 20, y: 5, width: 10, height: 10 } },
  ];
}

/** A factory that hands out the recorder's context and a canvas-shaped stub with a fixed data URL. */
function stubFactory(dataUrl = "data:image/png;base64,stub"): {
  readonly factory: BitmapCanvasFactory;
  readonly sizes: Array<[number, number]>;
  readonly calls: Recorded[];
  readonly ctx: CanvasRenderingContext2D;
} {
  const { ctx, calls } = recordingContext();
  const sizes: Array<[number, number]> = [];
  const canvas = {
    width: 0,
    height: 0,
    toDataURL: (type?: string) => dataUrl + "|" + String(type ?? ""),
  };
  const factory: BitmapCanvasFactory = (width, height) => {
    sizes.push([width, height]);
    canvas.width = width;
    canvas.height = height;
    return { canvas: canvas as unknown as HTMLCanvasElement, context: ctx };
  };
  return { factory, sizes, calls, ctx };
}

/** The ids a renderer drew, in order, through the harness's shared recorder. */
function drawRecorder(): { readonly renderer: CanvasRenderer<MemoryElement>; readonly drawn: string[] } {
  const drawn: string[] = [];
  return {
    drawn,
    renderer: {
      draw(_ctx, element) {
        drawn.push(element.id);
      },
    },
  };
}

describe("canvas: renderToBitmap", () => {
  it("asks the factory for the ceil of the padded bounds at the scale", () => {
    const { factory, sizes } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, padding: 2, scale: 2 });
    // The union is (0,0) 30×15; padded by 2 on every side it is 34×19; at scale 2, ceil(68)×ceil(38).
    expect(sizes).toEqual([[68, 38]]);
  });

  it("sets the transform to scale, 0, 0, scale, and the offset that parks the bounds at the padding", () => {
    const { factory, calls } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, padding: 2, scale: 2 });
    // One setTransform, all five arguments: the offset is the part that keeps a document far
    // from the world origin from exporting a blank bitmap.
    const transforms = calls.filter((entry) => entry.call === "setTransform").map((entry) => entry.args);
    expect(transforms).toEqual([[2, 0, 0, 2, (2 - 0) * 2, (2 - 0) * 2]]);
  });

  it("bakes the bounds' origin into the offset", () => {
    const { factory, calls } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const bounds: Rect = { x: 1000, y: 2000, width: 30, height: 15 };
    renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, bounds, padding: 2, scale: 2 });
    const transform = calls.find((entry) => entry.call === "setTransform")?.args;
    expect(transform).toEqual([2, 0, 0, 2, (2 - 1000) * 2, (2 - 2000) * 2]);
  });

  it("declares the camera the transform encodes: bitmap = scale · world + offset", () => {
    const { factory } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const seen: Array<unknown> = [];
    const renderer: CanvasRenderer<MemoryElement> = {
      draw(_ctx, _element, camera) {
        seen.push(camera);
      },
    };
    const result = renderToBitmap({ document, renderer, canvasFactory: factory, padding: 2, scale: 2 });
    // The same object a renderer draws with is the one returned, passed to every element: a
    // host that trusts its camera and a context that carries the transform cannot disagree.
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(result.camera);
    expect(result.camera).toEqual({ scale: 2, offset: { x: 4, y: 4 } });
  });

  it("draws the elements in ascending order and nothing else", () => {
    const { factory, calls } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const { renderer, drawn } = drawRecorder();
    renderToBitmap({ document, renderer, canvasFactory: factory });
    expect(drawn).toEqual(["a", "b"]);
    // No overlay: the outline and handles are session state, not document pixels.
    expect(calls.some((entry) => entry.call === "strokeRect")).toBe(false);
  });

  it("with no background the bitmap is transparent; with one it fills first", () => {
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const bare = stubFactory();
    renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: bare.factory });
    expect(bare.calls.some((entry) => entry.call === "fillRect")).toBe(false);

    const filled = stubFactory();
    const result = renderToBitmap({
      document,
      renderer: { draw() {} },
      canvasFactory: filled.factory,
      background: "#141416",
      padding: 2,
    });
    const fills = filled.calls.filter((entry) => entry.call === "fillRect").map((entry) => entry.args);
    // The whole bitmap, at the identity transform, before the camera goes on: 34×19 here.
    expect(fills).toEqual([[0, 0, result.width, result.height]]);
    const order = filled.calls.map((entry) => entry.call);
    expect(order.indexOf("fillRect")).toBeLessThan(order.indexOf("setTransform"));
  });

  it("padding moves the size and the offset together", () => {
    const { factory, calls, sizes } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, padding: 5, scale: 1 });
    expect(sizes).toEqual([[40, 25]]);
    // (5 − 0) · 1: the bounds' top-left corner sits 5 px inside the bitmap.
    expect(calls.find((entry) => entry.call === "setTransform")?.args).toEqual([1, 0, 0, 1, 5, 5]);
  });

  it("returns the canvas, the data URL it names, and the pixel size", () => {
    const { factory } = stubFactory("data:image/png;base64,qq");
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const result: RenderedBitmap = renderToBitmap({
      document,
      renderer: { draw() {} },
      canvasFactory: factory,
      padding: 2,
      scale: 2,
    });
    expect(result.dataUrl).toBe("data:image/png;base64,qq|image/png");
    expect(result.width).toBe(68);
    expect(result.height).toBe(38);
    expect(result.canvas).toBeDefined();
  });

  it("throws a named error for an empty document, and draws a blank bitmap only when bounds are explicit", () => {
    const { factory } = stubFactory();
    const document = memoryDocument<MemoryElement>();
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory })).toThrow(/bounds have no area/);
    // The documented escape hatch: an explicit rect means "I asked for an empty picture".
    const { factory: explicit, calls } = stubFactory();
    expect(() =>
      renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: explicit, bounds: { x: 0, y: 0, width: 40, height: 40 } }),
    ).not.toThrow();
    expect(calls.some((entry) => entry.call === "fillRect")).toBe(false);
  });

  it("throws a named error for a zero-area explicit bounds", () => {
    const { factory } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    expect(() =>
      renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, bounds: { x: 5, y: 5, width: 0, height: 10 } }),
    ).toThrow(/bounds have no area/);
  });

  it("throws a named error for a padding or scale that cannot be drawn with", () => {
    const { factory } = stubFactory();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, padding: -1 })).toThrow(/padding/);
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, padding: Number.NaN })).toThrow(/padding/);
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, padding: Number.POSITIVE_INFINITY })).toThrow(/padding/);
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, scale: 0 })).toThrow(/scale/);
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, scale: -2 })).toThrow(/scale/);
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, scale: Number.NaN })).toThrow(/scale/);
  });

  it("throws a named error when a side would exceed the backing-store limit", () => {
    const { factory } = stubFactory();
    const document = memoryDocument<MemoryElement>({
      elements: [{ id: "a", order: "a", bounds: { x: 0, y: 0, width: MAX_BACKING_SIDE / 2 + 1, height: 10 } }],
    });
    // 8193 world units at scale 2 is 16386 device pixels — one over the side limit, at which a
    // browser would refuse to allocate and the export would silently deform.
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, scale: 2 })).toThrow(/side limit/);
    // At scale 1 the same document fits.
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, scale: 1 })).not.toThrow();
  });

  it("a factory whose context is null is a named error, not a crash in the draw", () => {
    const factory: BitmapCanvasFactory = () => ({ canvas: {} as HTMLCanvasElement, context: null as unknown as CanvasRenderingContext2D });
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    expect(() => renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory })).toThrow(/no 2d context/);
  });

  it("reads the document through list: one whole-world scan for the bounds, one padded rect for the draw", () => {
    // The port's contract is what the export relies on: list may over-answer, and the elements'
    // own bounds decide what is in the picture. The draw rect is the bounds padded, so an
    // element that only spills into the margin is asked for too.
    const { factory } = stubFactory();
    const asked: Array<Rect> = [];
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const original = document.list.bind(document);
    document.list = (rect: Rect): readonly MemoryElement[] => {
      asked.push(rect);
      return original(rect);
    };
    renderToBitmap({ document, renderer: { draw() {} }, canvasFactory: factory, padding: 3 });
    expect(asked).toHaveLength(2);
    expect(asked[1]).toEqual({ x: -3, y: -3, width: 36, height: 21 });
  });
});

/** The parsed SVG root of an export. Throws when the markup is not well-formed. */
function parseSvg(svg: string): Element {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (doc.querySelector("parsererror") !== null) throw new Error("parse error: " + svg);
  return doc.documentElement;
}

/** A renderer that paints each element's bounds as a filled rect through the shared helper. */
const boxRenderer: CanvasRenderer<MemoryElement> = {
  draw(ctx, element) {
    drawRect(ctx, element.bounds, { fill: "#f00" });
  },
};

describe("canvas: renderToSvg", () => {
  it("sizes the SVG as renderToBitmap sizes the bitmap, with a matching viewBox", () => {
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const svg = renderToSvg({ document, renderer: boxRenderer, padding: 2, scale: 2 });
    const bitmap = renderToBitmap({ document, renderer: boxRenderer, padding: 2, scale: 2, canvasFactory: stubFactory().factory });
    expect([svg.width, svg.height]).toEqual([bitmap.width, bitmap.height]);
    expect(svg.camera).toEqual(bitmap.camera);
    const root = parseSvg(svg.svg);
    expect(root.getAttribute("viewBox")).toBe("0 0 68 38");
    expect([root.getAttribute("width"), root.getAttribute("height")]).toEqual(["68", "38"]);
  });

  it("places each element under the camera: padding and a far-off origin park the bounds at the edge", () => {
    const document = memoryDocument<MemoryElement>({ elements: [{ id: "a", order: "a", bounds: { x: 1000, y: 2000, width: 10, height: 5 } }] });
    const root = parseSvg(renderToSvg({ document, renderer: boxRenderer, padding: 3 }).svg);
    const rect = root.querySelector("rect");
    expect(rect?.getAttribute("transform")).toBe("matrix(1 0 0 1 -997 -1997)");
    expect([rect?.getAttribute("x"), rect?.getAttribute("y")]).toEqual(["1000", "2000"]);
  });

  it("draws one element per document element, in order, and nothing else", () => {
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const root = parseSvg(renderToSvg({ document, renderer: boxRenderer }).svg);
    expect(root.children).toHaveLength(2);
    expect([...root.querySelectorAll("rect")].map((rect) => rect.getAttribute("x"))).toEqual(["0", "20"]);
  });

  it("a background is the first element, covering the whole SVG untransformed; none by default", () => {
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    const bare = parseSvg(renderToSvg({ document, renderer: { draw() {} } }).svg);
    expect(bare.children).toHaveLength(0);
    const filled = renderToSvg({ document, renderer: boxRenderer, padding: 2, background: "#141416" });
    const first = parseSvg(filled.svg).children[0];
    expect(first?.tagName).toBe("rect");
    expect(first?.getAttribute("fill")).toBe("#141416");
    expect(first?.getAttribute("transform")).toBeNull();
    expect([first?.getAttribute("width"), first?.getAttribute("height")]).toEqual([String(filled.width), String(filled.height)]);
  });

  it("names the same errors as renderToBitmap, and has no side limit", () => {
    const empty = memoryDocument<MemoryElement>();
    expect(() => renderToSvg({ document: empty, renderer: boxRenderer })).toThrow(/renderToSvg: the bounds have no area/);
    expect(() => renderToSvg({ document: empty, renderer: boxRenderer, bounds: { x: 0, y: 0, width: 10, height: 10 } })).not.toThrow();
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    expect(() => renderToSvg({ document, renderer: boxRenderer, padding: -1 })).toThrow(/renderToSvg: padding/);
    expect(() => renderToSvg({ document, renderer: boxRenderer, scale: 0 })).toThrow(/renderToSvg: scale/);
    const huge = memoryDocument<MemoryElement>({ elements: [{ id: "a", order: "a", bounds: { x: 0, y: 0, width: MAX_BACKING_SIDE * 2, height: 10 } }] });
    expect(renderToSvg({ document: huge, renderer: boxRenderer }).width).toBe(MAX_BACKING_SIDE * 2);
  });

  it("passes the measure to the context, so a text block wraps as it does on a canvas", () => {
    const document = memoryDocument<MemoryElement>({ elements: [{ id: "t", order: "a", bounds: { x: 0, y: 0, width: 50, height: 100 } }] });
    const svg = renderToSvg({
      document,
      renderer: {
        draw(ctx, element) {
          drawTextBlock(ctx, element.bounds, "aa bb cc dd", { fill: "#fff" }, (text) => ctx.measureText(text).width);
        },
      },
      measure: (text) => text.length * 10,
    });
    expect([...parseSvg(svg.svg).querySelectorAll("text")].map((text) => text.textContent)).toEqual(["aa bb", "cc dd"]);
  });

  it("a renderer that uses an unsupported member fails with its name", () => {
    const document = memoryDocument<MemoryElement>({ elements: twoElements() });
    expect(() =>
      renderToSvg({
        document,
        renderer: {
          draw(ctx) {
            ctx.createLinearGradient(0, 0, 1, 1);
          },
        },
      }),
    ).toThrow(/createLinearGradient is not supported/);
  });
});
