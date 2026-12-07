// createSvgContext: each supported context member, read back from the SVG it writes.
//
// Every document is parsed with jsdom's DOMParser, so a test asserts on elements and attributes rather
// than on markup strings, and a malformed document fails at the parse. The measure is ten units a
// character, as in the text-block suites.

import { describe, expect, it } from "vite-plus/test";
import { createSvgContext } from "../src/svg";
import type { SvgCanvas } from "../src/svg";
import { drawConnector, drawEllipse, drawImage, drawLine, drawRect, drawRoundedRect, drawStroke, drawText, drawTextBlock, layoutText } from "../src/draw";
import type { MeasureText } from "../src/draw";

const measure: MeasureText = (text) => text.length * 10;

function target(width = 100, height = 100): SvgCanvas {
  return createSvgContext({ width, height, measure, imageHref: () => "data:image/png;base64,AA==" });
}

/** The parsed SVG root. Throws when the markup is not well-formed. */
function parse(svg: SvgCanvas): SVGSVGElement {
  const doc = new DOMParser().parseFromString(svg.toSvg(), "image/svg+xml");
  if (doc.querySelector("parsererror") !== null) throw new Error("parse error: " + svg.toSvg());
  return doc.documentElement as unknown as SVGSVGElement;
}

function all(svg: SvgCanvas, selector: string): Element[] {
  return [...parse(svg).querySelectorAll(selector)];
}

function one(svg: SvgCanvas, selector: string): Element {
  const found = all(svg, selector);
  expect(found).toHaveLength(1);
  return found[0] as Element;
}

/** The numbers in a path's `d`, rounded to two decimals. */
function numbersOf(d: string | null): number[] {
  return (d ?? "").match(/-?\d+(?:\.\d+)?/gu)?.map((value) => Math.round(Number(value) * 100) / 100) ?? [];
}

describe("canvas: createSvgContext document", () => {
  it("writes an svg root with its size and viewBox, and nothing else when nothing is drawn", () => {
    const svg = target(120, 80);
    const root = parse(svg);
    expect(root.tagName).toBe("svg");
    expect(root.getAttribute("width")).toBe("120");
    expect(root.getAttribute("height")).toBe("80");
    expect(root.getAttribute("viewBox")).toBe("0 0 120 80");
    expect(root.children).toHaveLength(0);
  });

  it("rejects a size without area", () => {
    expect(() => createSvgContext({ width: 0, height: 10 })).toThrow(/width and height/);
    expect(() => createSvgContext({ width: 10, height: Number.NaN })).toThrow(/width and height/);
  });

  it("throws, naming the member, for one it does not implement, read or written", () => {
    const { context } = target();
    expect(() => (context as unknown as { arcTo: unknown }).arcTo).toThrow(/arcTo is not supported/);
    expect(() => {
      (context as unknown as { globalCompositeOperation: string }).globalCompositeOperation = "multiply";
    }).toThrow(/globalCompositeOperation is not supported/);
    expect(() => context.putImageData({} as ImageData, 0, 0)).toThrow(/putImageData/);
  });

  it("throws for a gradient fill rather than dropping it", () => {
    const { context } = target();
    expect(() => {
      context.fillStyle = {} as CanvasGradient;
    }).toThrow(/gradient or pattern/);
  });

  it("escapes text and attribute values", () => {
    const svg = target();
    svg.context.fillStyle = "red";
    svg.context.fillText(`a<b & "c"`, 0, 10);
    expect(one(svg, "text").textContent).toBe(`a<b & "c"`);
  });
});

describe("canvas: createSvgContext fills and strokes", () => {
  it("fillRect writes a rect in the current fill colour", () => {
    const svg = target();
    svg.context.fillStyle = "#123456";
    svg.context.fillRect(10, 20, 30, 40);
    const rect = one(svg, "rect");
    expect([rect.getAttribute("x"), rect.getAttribute("y"), rect.getAttribute("width"), rect.getAttribute("height")]).toEqual(["10", "20", "30", "40"]);
    expect(rect.getAttribute("fill")).toBe("#123456");
  });

  it("a negative fillRect is normalised, and a transparent one is not written", () => {
    const svg = target();
    svg.context.fillStyle = "red";
    svg.context.fillRect(40, 40, -30, -10);
    svg.context.fillStyle = "transparent";
    svg.context.fillRect(0, 0, 10, 10);
    svg.context.fillStyle = "rgba(1, 2, 3, 0)";
    svg.context.fillRect(0, 0, 10, 10);
    const rect = one(svg, "rect");
    expect([rect.getAttribute("x"), rect.getAttribute("y"), rect.getAttribute("width")]).toEqual(["10", "30", "30"]);
  });

  it("strokeRect writes an outlined path with the line width, cap, join and dash", () => {
    const svg = target();
    const { context } = svg;
    context.strokeStyle = "blue";
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "bevel";
    context.setLineDash([4, 2]);
    context.strokeRect(1, 2, 10, 20);
    const path = one(svg, "path");
    expect(path.getAttribute("fill")).toBe("none");
    expect(path.getAttribute("stroke")).toBe("blue");
    expect(path.getAttribute("stroke-width")).toBe("3");
    expect(path.getAttribute("stroke-linecap")).toBe("round");
    expect(path.getAttribute("stroke-linejoin")).toBe("bevel");
    expect(path.getAttribute("stroke-dasharray")).toBe("4 2");
    expect(path.getAttribute("d")).toBe("M1 2h10v20h-10Z");
  });

  it("moveTo, lineTo, quadraticCurveTo, bezierCurveTo and closePath become path commands", () => {
    const svg = target();
    const { context } = svg;
    context.strokeStyle = "black";
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(10, 0);
    context.quadraticCurveTo(20, 0, 20, 10);
    context.bezierCurveTo(20, 20, 10, 30, 0, 30);
    context.closePath();
    context.stroke();
    expect(one(svg, "path").getAttribute("d")).toBe("M0 0L10 0Q20 0 20 10C20 20 10 30 0 30Z");
  });

  it("fill writes the path in the fill colour, honours evenodd, and an empty path writes nothing", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "green";
    context.beginPath();
    context.fill();
    context.rect(0, 0, 10, 10);
    context.fill("evenodd");
    const path = one(svg, "path");
    expect(path.getAttribute("fill")).toBe("green");
    expect(path.getAttribute("fill-rule")).toBe("evenodd");
    expect(path.getAttribute("d")).toBe("M0 0L10 0L10 10L0 10ZM0 0");
  });

  it("beginPath drops the previous path", () => {
    const svg = target();
    const { context } = svg;
    context.strokeStyle = "black";
    context.moveTo(0, 0);
    context.lineTo(5, 5);
    context.beginPath();
    context.moveTo(1, 1);
    context.lineTo(2, 2);
    context.stroke();
    expect(one(svg, "path").getAttribute("d")).toBe("M1 1L2 2");
  });

  it("arc and ellipse become cubic Béziers that pass through the curve's extremes", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "black";
    context.beginPath();
    context.arc(50, 50, 10, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(50, 50, 20, 10, 0, 0, Math.PI * 2);
    context.fill();
    const [circle, ellipse] = all(svg, "path");
    const c = numbersOf(circle?.getAttribute("d") ?? null);
    // M plus four quarter cubics of six numbers each.
    expect(c).toHaveLength(2 + 4 * 6);
    expect(c.slice(0, 2)).toEqual([60, 50]);
    // The end of each quarter: bottom, left, top, and back to the start.
    expect([c[6], c[7], c[12], c[13], c[18], c[19], c[24], c[25]]).toEqual([50, 60, 40, 50, 50, 40, 60, 50]);
    // The control length for a quarter circle is 4/3·tan(π/8)·r ≈ 0.5523·r.
    expect(c[3]).toBeCloseTo(55.52, 1);
    const e = numbersOf(ellipse?.getAttribute("d") ?? null);
    expect([e[0], e[1], e[6], e[7], e[12], e[13]]).toEqual([70, 50, 50, 60, 30, 50]);
  });

  it("an anticlockwise arc sweeps the other way", () => {
    const svg = target();
    const { context } = svg;
    context.strokeStyle = "black";
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI / 2, true);
    context.stroke();
    const n = numbersOf(one(svg, "path").getAttribute("d"));
    // Three quarters, through the top, the left, and ending at the bottom.
    expect(n).toHaveLength(2 + 3 * 6);
    expect([n[6], n[7]]).toEqual([0, -10]);
    expect([n[18], n[19]]).toEqual([0, 10]);
  });

  it("roundRect clamps the radius and draws straight sides between arcs", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "black";
    context.beginPath();
    context.roundRect(0, 0, 40, 20, 50);
    context.fill();
    const n = numbersOf(one(svg, "path").getAttribute("d"));
    // The radius is half the shorter side, 10: the top edge runs from x 10 to 30.
    expect(n.slice(0, 4)).toEqual([10, 0, 30, 0]);
    expect(() => context.roundRect(0, 0, 10, 10, [1, 2])).toThrow(/per-corner radii/);
  });
});

describe("canvas: createSvgContext transforms", () => {
  it("a fill is written in device space: translate, scale and rotate are applied to its points", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "black";
    context.translate(10, 20);
    context.scale(2, 3);
    context.beginPath();
    context.rect(1, 1, 2, 2);
    context.fill();
    expect(one(svg, "path").getAttribute("d")).toBe("M12 23L16 23L16 29L12 29ZM12 23");
  });

  it("rotate turns about the origin, composed after the transform already on", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "black";
    context.translate(50, 50);
    context.rotate(Math.PI / 2);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(10, 0);
    context.lineTo(10, 5);
    context.fill();
    expect(one(svg, "path").getAttribute("d")).toBe("M50 50L50 60L45 60");
  });

  it("a stroke carries the transform, so its width and dash stay user-space lengths", () => {
    const svg = target();
    const { context } = svg;
    context.strokeStyle = "black";
    context.lineWidth = 2;
    context.setTransform(3, 0, 0, 3, 5, 5);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(10, 0);
    context.stroke();
    const path = one(svg, "path");
    expect(path.getAttribute("transform")).toBe("matrix(3 0 0 3 5 5)");
    expect(path.getAttribute("d")).toBe("M0 0L10 0");
    expect(path.getAttribute("stroke-width")).toBe("2");
  });

  it("a point keeps the transform current when it was added, as canvas does", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "black";
    context.beginPath();
    context.moveTo(1, 1);
    context.translate(100, 0);
    context.lineTo(1, 1);
    context.lineTo(1, 5);
    context.fill();
    expect(one(svg, "path").getAttribute("d")).toBe("M1 1L101 1L101 5");
  });

  it("setTransform replaces, getTransform reports, and a DOMMatrix-like argument works", () => {
    const { context } = target();
    context.translate(5, 5);
    context.setTransform(2, 0, 0, 2, 1, 1);
    const m = context.getTransform();
    expect([m.a, m.b, m.c, m.d, m.e, m.f]).toEqual([2, 0, 0, 2, 1, 1]);
    context.setTransform({ a: 1, b: 0, c: 0, d: 1, e: 7, f: 8 } as DOMMatrix2DInit);
    expect(context.getTransform().e).toBe(7);
  });

  it("save and restore put back the transform and every style field", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "red";
    context.globalAlpha = 0.5;
    context.save();
    context.translate(10, 10);
    context.fillStyle = "blue";
    context.globalAlpha = 1;
    context.setLineDash([1, 1]);
    context.restore();
    expect(context.fillStyle).toBe("red");
    expect(context.globalAlpha).toBe(0.5);
    expect(context.getTransform().e).toBe(0);
    context.fillRect(0, 0, 5, 5);
    const rect = one(svg, "rect");
    expect(rect.getAttribute("transform")).toBeNull();
    expect(rect.getAttribute("fill")).toBe("red");
  });

  it("ignores the assignments canvas ignores: a NaN width, an alpha past 1, an unknown cap", () => {
    const { context } = target();
    context.lineWidth = 4;
    context.lineWidth = Number.NaN;
    context.lineWidth = 0;
    context.globalAlpha = 0.3;
    context.globalAlpha = 2;
    context.lineCap = "zigzag" as CanvasLineCap;
    context.translate(Number.NaN, 0);
    expect(context.lineWidth).toBe(4);
    expect(context.globalAlpha).toBe(0.3);
    expect(context.lineCap).toBe("butt");
    expect(context.getTransform().e).toBe(0);
  });
});

describe("canvas: createSvgContext alpha, dash, shadow, clip and filter", () => {
  it("globalAlpha below 1 becomes an opacity; at 0 nothing is written", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "red";
    context.globalAlpha = 0.25;
    context.fillRect(0, 0, 10, 10);
    context.globalAlpha = 0;
    context.fillRect(0, 0, 10, 10);
    expect(one(svg, "rect").getAttribute("opacity")).toBe("0.25");
  });

  it("an odd dash list repeats, and an empty one clears the dash", () => {
    const svg = target();
    const { context } = svg;
    context.strokeStyle = "black";
    context.setLineDash([5]);
    context.strokeRect(0, 0, 1, 1);
    context.setLineDash([]);
    context.strokeRect(0, 0, 1, 1);
    const [dashed, solid] = all(svg, "path");
    expect(dashed?.getAttribute("stroke-dasharray")).toBe("5 5");
    expect(solid?.getAttribute("stroke-dasharray")).toBeNull();
  });

  it("a shadow becomes one shared feDropShadow filter with canvas's blur deviation", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "red";
    context.shadowColor = "rgba(0, 0, 0, 0.5)";
    context.shadowOffsetX = 4;
    context.shadowOffsetY = 6;
    context.shadowBlur = 10;
    context.fillRect(0, 0, 10, 10);
    context.fillRect(20, 0, 10, 10);
    context.shadowColor = "transparent";
    context.fillRect(40, 0, 10, 10);
    const filter = one(svg, "filter");
    const drop = one(svg, "feDropShadow");
    expect([drop.getAttribute("dx"), drop.getAttribute("dy"), drop.getAttribute("stdDeviation")]).toEqual(["4", "6", "5"]);
    expect(drop.getAttribute("flood-color")).toBe("rgba(0, 0, 0, 0.5)");
    const shadowed = all(svg, `g[filter="url(#${filter.id})"]`);
    expect(shadowed).toHaveLength(2);
    expect(all(svg, "rect")).toHaveLength(3);
  });

  it("a clip wraps later paint in a clip-path group until restore, and nested clips nest", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "black";
    context.save();
    context.beginPath();
    context.rect(0, 0, 50, 50);
    context.clip();
    context.fillRect(0, 0, 100, 100);
    context.save();
    context.beginPath();
    context.rect(10, 10, 10, 10);
    context.clip();
    context.fillRect(0, 0, 100, 100);
    context.restore();
    context.restore();
    context.fillRect(0, 0, 5, 5);
    const clips = all(svg, "clipPath");
    expect(clips).toHaveLength(2);
    expect(clips[0]?.querySelector("path")?.getAttribute("d")).toBe("M0 0L50 0L50 50L0 50ZM0 0");
    const rects = all(svg, "rect");
    expect(rects[0]?.parentElement?.getAttribute("clip-path")).toBe(`url(#${clips[0]?.id ?? ""})`);
    expect(rects[1]?.parentElement?.getAttribute("clip-path")).toBe(`url(#${clips[1]?.id ?? ""})`);
    expect(rects[1]?.parentElement?.parentElement?.getAttribute("clip-path")).toBe(`url(#${clips[0]?.id ?? ""})`);
    expect(rects[2]?.parentElement?.tagName).toBe("svg");
  });

  it("ids take the prefix, so two exports in one page cannot collide", () => {
    const svg = createSvgContext({ width: 10, height: 10, measure, idPrefix: "x-" });
    svg.context.beginPath();
    svg.context.rect(0, 0, 5, 5);
    svg.context.clip();
    expect(one(svg, "clipPath").id).toBe("x-clip-1");
  });

  it("ctx.filter becomes a CSS filter on the painted element's group", () => {
    const svg = target();
    svg.context.fillStyle = "red";
    svg.context.filter = "grayscale(1)";
    svg.context.fillRect(0, 0, 5, 5);
    expect(one(svg, "rect").parentElement?.getAttribute("style")).toBe("filter:grayscale(1)");
  });
});

describe("canvas: createSvgContext text", () => {
  it("fillText writes a text element in the context's font, alignment and baseline", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "white";
    context.font = "12px serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("hi", 5, 6);
    const text = one(svg, "text");
    expect([text.getAttribute("x"), text.getAttribute("y")]).toEqual(["5", "6"]);
    expect(text.getAttribute("style")).toBe("font:12px serif;white-space:pre");
    expect(text.getAttribute("text-anchor")).toBe("middle");
    expect(text.getAttribute("dominant-baseline")).toBe("central");
    expect(text.getAttribute("fill")).toBe("white");
  });

  it("maps every baseline and alignment, and leaves the SVG defaults out", () => {
    const svg = target();
    const { context } = svg;
    context.fillStyle = "black";
    const cases: Array<[CanvasTextBaseline, string | null]> = [
      ["top", "text-before-edge"],
      ["hanging", "hanging"],
      ["alphabetic", null],
      ["ideographic", "ideographic"],
      ["bottom", "text-after-edge"],
    ];
    for (const [baseline] of cases) {
      context.textBaseline = baseline;
      context.fillText("a", 0, 0);
    }
    expect(all(svg, "text").map((text) => text.getAttribute("dominant-baseline"))).toEqual(cases.map(([, value]) => value));
    const aligned = target();
    aligned.context.fillStyle = "black";
    for (const align of ["left", "start", "right", "end"] as CanvasTextAlign[]) {
      aligned.context.textAlign = align;
      aligned.context.fillText("a", 0, 0);
    }
    expect(all(aligned, "text").map((text) => text.getAttribute("text-anchor"))).toEqual([null, null, "end", "end"]);
  });

  it("strokeText strokes, under the transform; empty text writes nothing", () => {
    const svg = target();
    const { context } = svg;
    context.strokeStyle = "red";
    context.translate(3, 4);
    context.strokeText("", 0, 0);
    context.strokeText("ab", 1, 2);
    const text = one(svg, "text");
    expect(text.getAttribute("stroke")).toBe("red");
    expect(text.getAttribute("fill")).toBe("none");
    expect(text.getAttribute("transform")).toBe("matrix(1 0 0 1 3 4)");
  });

  it("measureText answers with the measure, in the context's font", () => {
    const fonts: Array<string | undefined> = [];
    const svg = createSvgContext({ width: 10, height: 10, measure: (text, font) => (fonts.push(font), text.length * 7) });
    svg.context.font = "9px mono";
    expect(svg.context.measureText("abc").width).toBe(21);
    expect(fonts).toEqual(["9px mono"]);
  });

  it("a text block lays out in SVG exactly as layoutText breaks it", () => {
    const svg = target(200, 200);
    const rect = { x: 10, y: 20, width: 50, height: 100 };
    const text = "aa bb cc dd\nee";
    drawTextBlock(svg.context, rect, text, { fill: "#fff" }, measure);
    const written = all(svg, "text").map((node) => ({ text: node.textContent, x: Number(node.getAttribute("x")), y: Number(node.getAttribute("y")) }));
    const expected = layoutText(text, rect.width, measure).map((line) => ({ text: line.text, x: rect.x + line.x, y: Math.round((rect.y + line.y) * 1000) / 1000 }));
    expect(written).toEqual(expected);
    // The block clips to its box, and the clip ends with the block.
    expect(all(svg, "clipPath")).toHaveLength(1);
    expect(all(svg, "text")[0]?.parentElement?.hasAttribute("clip-path")).toBe(true);
  });

  it("rejects a maxWidth rather than ignoring it", () => {
    const { context } = target();
    expect(() => context.fillText("a", 0, 0, 10)).toThrow(/maxWidth/);
  });
});

describe("canvas: createSvgContext images", () => {
  /** A canvas-shaped source of a known size, read back through the href option. */
  const source = { width: 40, height: 20 } as unknown as CanvasImageSource;

  it("draws a source into a rect as an image with its href, stretched", () => {
    const svg = target();
    svg.context.drawImage(source, 5, 6, 30, 10);
    const image = one(svg, "image");
    expect([image.getAttribute("x"), image.getAttribute("y"), image.getAttribute("width"), image.getAttribute("height")]).toEqual(["5", "6", "30", "10"]);
    expect(image.getAttribute("href")).toBe("data:image/png;base64,AA==");
    expect(image.getAttribute("preserveAspectRatio")).toBe("none");
  });

  it("the three-argument form uses the source's intrinsic size", () => {
    const svg = target();
    svg.context.drawImage(source, 1, 2);
    const image = one(svg, "image");
    expect([image.getAttribute("width"), image.getAttribute("height")]).toEqual(["40", "20"]);
  });

  it("a source rect becomes a nested viewport whose viewBox is that part", () => {
    const svg = target();
    svg.context.drawImage(source, 10, 0, 20, 20, 0, 0, 50, 50);
    const viewport = one(svg, "svg > g > svg");
    expect(viewport.getAttribute("viewBox")).toBe("10 0 20 20");
    expect(viewport.getAttribute("overflow")).toBe("hidden");
    expect(viewport.querySelector("image")?.getAttribute("width")).toBe("40");
  });

  it("encodes each source once, and turns off smoothing as pixelated", () => {
    let encoded = 0;
    const svg = createSvgContext({ width: 10, height: 10, measure, imageHref: () => (encoded += 1, "x.png") });
    svg.context.imageSmoothingEnabled = false;
    svg.context.drawImage(source, 0, 0, 5, 5);
    svg.context.drawImage(source, 5, 5, 5, 5);
    expect(encoded).toBe(1);
    expect(all(svg, "image").map((image) => image.getAttribute("image-rendering"))).toEqual(["pixelated", "pixelated"]);
  });

  it("drawImage from draw.ts goes through mask, opacity and smoothing without an unsupported member", () => {
    const svg = target();
    drawImage(svg.context, source, { x: 0, y: 0, width: 40, height: 40 }, { fit: "contain", opacity: 0.5, mask: { shape: "ellipse" }, filter: { grayscale: 1 } });
    const image = one(svg, "image");
    expect([image.getAttribute("y"), image.getAttribute("height")]).toEqual(["10", "20"]);
    expect(image.getAttribute("opacity")).toBe("0.5");
    expect(all(svg, "clipPath")).toHaveLength(1);
    expect(image.parentElement?.getAttribute("style")).toBe("filter:grayscale(1)");
  });
});

describe("canvas: createSvgContext under the draw helpers", () => {
  it("every helper paints through it, and the result parses", () => {
    const svg = target(300, 300);
    const { context } = svg;
    const style = { fill: "#a00", stroke: "#fff", strokeWidth: 2, dash: [3, 1], shadow: { colour: "#000", offsetX: 2, offsetY: 2, blur: 4 } };
    drawRect(context, { x: 0, y: 0, width: 20, height: 20 }, style);
    drawRoundedRect(context, { x: 30, y: 0, width: 20, height: 20 }, 4, style);
    drawEllipse(context, { x: 60, y: 0, width: 20, height: 10 }, style);
    drawLine(context, { x: 0, y: 30 }, { x: 50, y: 30 }, { stroke: "#0f0" });
    drawStroke(context, [{ x: 0, y: 40 }, { x: 10, y: 45 }, { x: 20, y: 40 }], { stroke: "#00f", strokeWidth: 3 });
    drawStroke(context, [{ x: 50, y: 50 }], { stroke: "#00f", strokeWidth: 4 });
    drawConnector(context, [{ x: 0, y: 60 }, { x: 40, y: 60 }], "end", { stroke: "#ccc", strokeWidth: 2 });
    drawText(context, { x: 0, y: 70, width: 100, height: 20 }, { text: "label", fill: "#fff", align: "center" }, measure);
    const root = parse(svg);
    // rect fill + stroke path; rounded fill + stroke; ellipse fill + stroke; line; ink; dot; connector line + head.
    expect(root.querySelectorAll("rect")).toHaveLength(1);
    expect(root.querySelectorAll("path")).toHaveLength(10);
    expect(root.querySelectorAll("text")).toHaveLength(1);
    expect(root.querySelectorAll("feDropShadow")).toHaveLength(1);
    const ink = [...root.querySelectorAll("path")].find((path) => path.getAttribute("stroke") === "#00f");
    expect(ink?.getAttribute("stroke-linecap")).toBe("round");
    expect(ink?.getAttribute("d")).toContain("Q");
  });

  it("handles rotate, roundRect corner cases, negative widths, and invalid inputs", () => {
    const svg = target(100, 100);
    const ctx = svg.context;
    ctx.save();
    ctx.rotate(Math.PI / 2);
    ctx.fillRect(0, -10, 10, 10);
    ctx.restore();

    ctx.beginPath();
    ctx.roundRect(10, 10, 20, 20, [0]);
    ctx.roundRect(10, 10, -20, 20, 4);
    ctx.roundRect(10, 10, 20, -20, 4);
    ctx.roundRect(10, 10, 20, 20, 0);
    ctx.fill();

    expect(() => ctx.roundRect(0, 0, 10, 10, [2, 4])).toThrow(/per-corner radii/);
    expect(() => ctx.roundRect(0, 0, 10, 10, -1)).toThrow(/roundRect radius is negative/);
    expect(() => ctx.arc(0, 0, -1, 0, Math.PI)).toThrow(/arc radius is negative/);
    expect(() => ctx.ellipse(0, 0, -1, 2, 0, 0, Math.PI)).toThrow(/ellipse radius is negative/);
    expect(() => ctx.ellipse(0, 0, 2, -1, 0, 0, Math.PI)).toThrow(/ellipse radius is negative/);

    // Non-finite arguments are ignored cleanly or guard against NaN paths.
    ctx.translate(Number.NaN, 0);
    ctx.scale(Number.POSITIVE_INFINITY, 1);
    ctx.rotate(Number.NaN);
    ctx.beginPath();
    ctx.moveTo(Number.NaN, 0);
    ctx.lineTo(0, Number.NaN);
    ctx.quadraticCurveTo(Number.NaN, 0, 10, 10);
    ctx.bezierCurveTo(0, 0, Number.NaN, 0, 10, 10);
    ctx.arc(Number.NaN, 0, 5, 0, Math.PI);
    ctx.ellipse(0, 0, Number.NaN, 5, 0, 0, Math.PI);
    ctx.roundRect(Number.NaN, 0, 10, 10, 2);
    ctx.fill();

    expect(() => ctx.fill({} as Path2D)).toThrow(/fill\/clip with a Path2D/);
    expect(() => ctx.fillText("hi", 0, 0, 20)).toThrow(/maxWidth/);
    expect(() => (ctx.drawImage as (...a: unknown[]) => void)({}, 0)).toThrow(/3, 5 or 9/);
    ctx.fillText("", 0, 0);
    ctx.drawImage({ width: 10, height: 10 } as CanvasImageSource, 0, 0, 0, 10);
    ctx.globalAlpha = 0;
    ctx.drawImage({ width: 10, height: 10 } as CanvasImageSource, 0, 0, 10, 10);
    expect(all(svg, "path").length).toBeGreaterThanOrEqual(1);
  });
});
