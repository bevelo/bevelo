/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@ui-kit/runtime";
import {
  composePathDash,
  composeSvgTransform,
  createSvgStage,
  createSvgWriter,
  isSvgAttribute,
  SVG_ATTRIBUTE_NAMES,
} from "../src/live/svg";
import type { SvgStage } from "../src/live/svg";

// jsdom implements SVG elements as plain Elements in the SVG namespace: setAttribute works, style
// works, and getTotalLength() does not exist at all. That last absence is the point of half these
// tests — the fallback a host must supply on a server is the only path jsdom can take, so it is
// exercised rather than stubbed away except where the test is specifically about a browser.

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * An SVG element with its inline style declaration. The DOM lib types style on the subclasses
 * (HTMLElement, SVGElement), not on Element, and createElementNS answers Element here; one alias
 * keeps that narrowing out of every assertion.
 */
type SvgShape = Element & { readonly style: CSSStyleDeclaration };

/** An SVG element attached to the document, so writes land on a live element. */
function shape(tag: string): SvgShape {
  const element = document.createElementNS(SVG_NS, tag) as SvgShape;
  document.body.append(element);
  return element;
}

/** The frame + stage pair most tests want: instant travel, so a value is the attribute immediately. */
function instantStage(element: Element, length?: number): { stage: SvgStage; loop: ReturnType<typeof createManualFrameLoop> } {
  const loop = createManualFrameLoop();
  const stage = createSvgStage(
    element,
    // exactOptionalPropertyTypes: an absent length is a different declaration from an undefined
    // one, so the key is only added when the test supplies it.
    length === undefined
      ? { frame: loop, reducedMotion: () => false, policy: { type: "instant" } }
      : { frame: loop, reducedMotion: () => false, policy: { type: "instant" }, length },
  );
  return { stage, loop };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("the SVG attribute routing", () => {
  it("writes r as a unitless attribute, never as a px length", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle);
    stage.track({ name: "r", intent: () => 12 });

    loop.advance(16);

    // r="12px" is not a radius: the parser drops it and the element keeps its old one, which is
    // the silent frozen animation this module exists to prevent.
    expect(circle.getAttribute("r")).toBe("12");
    expect(circle.getAttribute("r")).not.toContain("px");
    // and it never became a CSS property, where jsdom would have accepted the same text.
    expect(circle.style.getPropertyValue("r")).toBe("");
  });

  it("routes opacity to style and cx to the attribute", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle);
    stage.track({ name: "cx", intent: () => 24 });
    stage.track({ name: "opacity", intent: () => 0.5 });

    loop.advance(16);

    expect(circle.getAttribute("cx")).toBe("24");
    expect(circle.getAttribute("opacity")).toBeNull();
    expect(circle.style.getPropertyValue("cx")).toBe("");
    expect(circle.style.opacity).toBe("0.5");

    // The curated list is the contract, and it is what a host can ask about.
    expect(isSvgAttribute("cx")).toBe(true);
    expect(isSvgAttribute("d")).toBe(true);
    expect(isSvgAttribute("transform")).toBe(true);
    expect(isSvgAttribute("opacity")).toBe(false);
    expect(isSvgAttribute("stroke-dasharray")).toBe(false);
    for (const name of SVG_ATTRIBUTE_NAMES) expect(isSvgAttribute(name)).toBe(true);
  });

  it("writes a derived path as the d attribute, not as CSS", () => {
    const path = shape("path");
    const { stage, loop } = instantStage(path);
    stage.track({ name: "progress", intent: () => 30 });
    const d = stage.derived("d", ["progress"], (values) => "M0,0 L" + String(values["progress"] ?? 0) + ",0");

    loop.advance(16);

    expect(path.getAttribute("d")).toBe("M0,0 L30,0");
    expect(path.style.getPropertyValue("d")).toBe("");
    expect(d.value()).toBe("M0,0 L30,0");
  });

  it("refuses a number for path data, because the browser would drop it", () => {
    const path = shape("path");
    const { stage, loop } = instantStage(path);
    stage.track({ name: "d", intent: () => 30 });

    expect(() => loop.advance(16)).toThrow(/path data and needs a string/);
  });

  it("rejects a 3D channel and a whole transform string at registration", () => {
    const circle = shape("circle");
    const { stage } = instantStage(circle);

    // The transform attribute has no 3D function, and a silently dropped channel is a frozen
    // element; a whole transform string is the second-writer bug the writer exists to prevent.
    expect(() => stage.track({ name: "z", intent: () => 10 })).toThrow(/3D transform channel/);
    expect(() => stage.track({ name: "rotateX", intent: () => 10 })).toThrow(/3D transform channel/);
    expect(() => stage.track({ name: "transform", intent: () => 0 })).toThrow(/composed from channels/);
    expect(() => stage.track({ name: "stroke-dasharray", intent: () => 0 })).toThrow(/belongs to path drawing/);
  });

  it("refuses an element outside the SVG namespace", () => {
    const div = document.createElement("div");
    expect(() => instantStage(div)).toThrow(/SVG namespace/);
  });
});

describe("the transform attribute", () => {
  it("composes translate, scale and rotate in the writer's order, unitless", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle);
    stage.track({ name: "translateX", intent: () => 10, role: "transform" });
    stage.track({ name: "translateY", intent: () => 20, role: "transform" });
    stage.track({ name: "scale", intent: () => 2, role: "scale" });
    stage.track({ name: "rotate", intent: () => 45, role: "transform" });

    loop.advance(16);

    expect(circle.getAttribute("transform")).toBe("translate(10, 20) scale(2) rotate(45)");
    // Not CSS: the attribute is the sink, so a style transform would be a second writer.
    expect(circle.style.transform).toBe("");
    expect(circle.getAttribute("transform")).not.toContain("px");
    expect(circle.getAttribute("transform")).not.toContain("deg");
  });

  it("writes skew as two functions, because the attribute has no skew(x, y)", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle);
    stage.track({ name: "skewX", intent: () => 10, role: "transform" });
    stage.track({ name: "skewY", intent: () => 5, role: "transform" });

    loop.advance(16);

    expect(circle.getAttribute("transform")).toBe("skewX(10) skewY(5)");
  });

  it("wraps the transform between the origin translate pair", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle);
    stage.track({ name: "originX", intent: () => 50 });
    stage.track({ name: "originY", intent: () => 50 });
    stage.track({ name: "rotate", intent: () => 90, role: "transform" });

    loop.advance(16);

    // transform-origin is not part of the attribute, so the conversion is the conjugation: a
    // rotation about (50, 50) in the element's own user space.
    expect(circle.getAttribute("transform")).toBe("translate(50, 50) rotate(90) translate(-50, -50)");
    expect(composeSvgTransform({ rotate: 90 }, { originX: 50, originY: 50 })).toBe(
      "translate(50, 50) rotate(90) translate(-50, -50)",
    );
    // No origin is SVG's own (0, 0), so no wrapper: two no-op translates are not written.
    expect(composeSvgTransform({ rotate: 90 })).toBe("rotate(90)");
    expect(composeSvgTransform({})).toBe("");
  });

  it("x on an SVG element is the rect's geometry, not a translate", () => {
    const rect = shape("rect");
    const { stage, loop } = instantStage(rect);
    stage.track({ name: "x", intent: () => 24 });
    stage.track({ name: "y", intent: () => 8 });

    loop.advance(16);

    // The documented trade: geometry keeps the short name, translation is translateX/translateY.
    expect(rect.getAttribute("x")).toBe("24");
    expect(rect.getAttribute("y")).toBe("8");
    expect(rect.getAttribute("transform")).toBeNull();
  });
});

describe("path drawing", () => {
  it("computes the dash pair from the supplied length", () => {
    const circle = shape("circle");
    // jsdom has no getTotalLength, so the length a host supplies on a server is the only length
    // this environment can use; 100 units makes the fractions readable.
    const { stage, loop } = instantStage(circle, 100);
    let progress = 0.25;
    stage.track({ name: "pathLength", intent: () => progress });

    loop.advance(16);
    expect(circle.style.getPropertyValue("stroke-dasharray")).toBe("25 100");
    expect(circle.style.getPropertyValue("stroke-dashoffset")).toBe("0");

    progress = 0.5;
    stage.request();
    loop.advance(16);
    expect(circle.style.getPropertyValue("stroke-dasharray")).toBe("50 100");
  });

  it("pathLength 1 fully reveals the path, and anything above it is the same reveal", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle, 100);
    let progress = 0;
    stage.track({ name: "pathLength", intent: () => progress });

    loop.advance(16);
    expect(circle.style.getPropertyValue("stroke-dasharray")).toBe("0 100");

    progress = 1;
    stage.request();
    loop.advance(16);
    // One dash of the whole path, then a gap of the whole path: every point of the path is drawn.
    expect(circle.style.getPropertyValue("stroke-dasharray")).toBe("100 100");
    expect(circle.style.getPropertyValue("stroke-dashoffset")).toBe("0");

    // The clamp gives "fully drawn" one representation, so present() and the last frame agree.
    expect(composePathDash(100, 2, 0, 1)).toEqual(composePathDash(100, 1, 0, 1));
    expect(composePathDash(100, -1, 0, 1)).toEqual(composePathDash(100, 0, 0, 1));
    // A non-finite progress draws nothing rather than writing NaN into a dash.
    expect(composePathDash(100, Number.NaN, 0, 1).dasharray).toBe("0 100");
  });

  it("pathOffset starts the dash later and pathSpacing sets the gap", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle, 100);
    stage.track({ name: "pathLength", intent: () => 0.5 });
    stage.track({ name: "pathOffset", intent: () => 0.25 });
    stage.track({ name: "pathSpacing", intent: () => 0.5 });

    loop.advance(16);

    expect(circle.style.getPropertyValue("stroke-dasharray")).toBe("50 50");
    // The offset is emitted negated: a negative dash offset shifts the pattern forward along the
    // path, so a positive pathOffset starts the visible dash later.
    expect(circle.style.getPropertyValue("stroke-dashoffset")).toBe("-25");
  });

  it("reads getTotalLength once, not once per frame", () => {
    const path = shape("path");
    let reads = 0;
    // A browser answer, supplied the way SVGGeometryElement would: on the element itself.
    Object.assign(path, {
      getTotalLength: () => {
        reads += 1;
        return 200;
      },
    });
    const loop = createManualFrameLoop();
    let progress = 0.5;
    const stage = createSvgStage(path, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.track({ name: "pathLength", intent: () => progress });

    loop.advance(16);
    expect(reads).toBe(1);
    expect(path.style.getPropertyValue("stroke-dasharray")).toBe("100 200");

    progress = 1;
    stage.request();
    loop.advance(300);
    // A getTotalLength() per frame is a geometry read per frame; the length is read once.
    expect(reads).toBe(1);
    expect(path.style.getPropertyValue("stroke-dasharray")).toBe("200 200");
  });

  it("reports the length it uses, and refreshes it on request", () => {
    const path = shape("path");
    let measured = 100;
    Object.assign(path, { getTotalLength: () => measured });

    const stage = createSvgStage(path, { frame: createManualFrameLoop(), reducedMotion: () => false });
    expect(stage.pathLength?.length).toBe(100);

    // A path whose d changed has a new length; the stage cannot see the data change, so the host
    // says so.
    measured = 250;
    expect(stage.pathLength?.refresh()).toBe(250);
    expect(stage.pathLength?.length).toBe(250);
  });

  it("refuses a drawing channel when the element reports no length", () => {
    const circle = shape("circle");
    const stage = createSvgStage(circle, { frame: createManualFrameLoop(), reducedMotion: () => false });

    expect(stage.pathLength).toBeUndefined();
    // Refused at registration, where the message can name both ways to supply a length.
    expect(() => stage.track({ name: "pathLength", intent: () => 1 })).toThrow(/no total length/);
    expect(() => stage.track({ name: "r", intent: () => 1 })).not.toThrow();
  });
});

describe("the SVG stage", () => {
  it("animates an attribute to its intent through a segment, then settles", () => {
    const circle = shape("circle");
    const loop = createManualFrameLoop();
    let radius = 0;
    const stage = createSvgStage(circle, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.track({ name: "r", intent: () => radius });

    // The creation frame and the quiet frame after it; then the loop is asleep.
    loop.advance(64);
    radius = 12;
    stage.request();

    // The frame that notices the change starts the segment and writes its start value.
    loop.advance(16);
    expect(circle.getAttribute("r")).toBe("0");
    // The next one moves: 16 ms of a 100 ms travel over 12 units.
    loop.advance(16);
    expect(circle.getAttribute("r")).toBe("1.92");

    loop.advance(300);
    expect(circle.getAttribute("r")).toBe("12");
    expect(stage.settled).toBe(true);
    expect(stage.attributes()).toEqual({ r: "12" });
  });

  it("splits the intent into the attribute half and the style half", () => {
    const circle = shape("circle");
    const { stage } = instantStage(circle, 100);
    stage.track({ name: "cx", intent: () => 24 });
    stage.track({ name: "opacity", intent: () => 0.5 });
    stage.track({ name: "translateX", intent: () => 8, role: "transform" });
    stage.track({ name: "pathLength", intent: () => 0.5 });

    // The two outputs of one intent: attributes() for geometry and the composed transform,
    // present() for CSS (the same promise the shared Stage interface makes).
    expect(stage.attributes()).toEqual({ cx: "24", transform: "translate(8, 0)" });
    expect(stage.present()).toEqual({
      opacity: "0.5",
      "stroke-dasharray": "50 100",
      "stroke-dashoffset": "0",
    });
    for (const name of Object.keys(stage.attributes())) expect(isSvgAttribute(name)).toBe(true);
  });

  it("writes no compositor hint for an attribute-only animation", () => {
    const circle = shape("circle");
    const loop = createManualFrameLoop();
    const stage = createSvgStage(circle, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 200, ease: "linear" },
    });
    let radius = 0;
    stage.track({ name: "r", intent: () => radius });
    loop.advance(16);
    radius = 12;
    stage.request();
    loop.advance(32);

    // Mid-flight: an attribute change is repainted, not composited, so a will-change hint would be
    // a promise the browser cannot keep.
    expect(stage.settled).toBe(false);
    expect(circle.style.getPropertyValue("will-change")).toBe("");

    // A CSS property on the same element is hinted, because that one can be composited.
    const second = shape("circle");
    const loop2 = createManualFrameLoop();
    const stage2 = createSvgStage(second, {
      frame: loop2,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 200, ease: "linear" },
    });
    let opacity = 1;
    stage2.track({ name: "opacity", intent: () => opacity });
    loop2.advance(16);
    opacity = 0;
    stage2.request();
    loop2.advance(32);
    expect(second.style.getPropertyValue("will-change")).toContain("opacity");
  });

  it("dispose() stops writing", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle);
    let radius = 4;
    stage.track({ name: "r", intent: () => radius });
    loop.advance(16);
    expect(circle.getAttribute("r")).toBe("4");

    stage.dispose();
    radius = 40;
    loop.advance(300);

    expect(circle.getAttribute("r")).toBe("4");
    expect(() => stage.track({ name: "cx", intent: () => 1 })).toThrow(/after dispose/);
  });
});

describe("the SVG writer", () => {
  it("writes an attribute only when its value changed", () => {
    const circle = shape("circle");
    const writer = createSvgWriter(circle);
    const setAttribute = vi.spyOn(circle, "setAttribute");

    writer.set("r", 12);
    writer.flush();
    writer.flush();

    expect(setAttribute.mock.calls.filter((call) => call[0] === "r")).toHaveLength(1);
    expect(circle.getAttribute("r")).toBe("12");
  });

  it("peek() reports every sink in the names it writes them as", () => {
    const circle = shape("circle");
    const writer = createSvgWriter(circle, { length: () => 100 });
    writer.set("r", 12);
    writer.set("translateX", 5);
    writer.set("opacity", 0.5);
    writer.set("pathLength", 0.25);

    expect(writer.peek()).toEqual({
      opacity: "0.5",
      r: "12",
      transform: "translate(5, 0)",
      "stroke-dasharray": "25 100",
      "stroke-dashoffset": "0",
    });
    // peek() is a projection: nothing was written to the element.
    expect(circle.getAttribute("r")).toBeNull();
  });
});
