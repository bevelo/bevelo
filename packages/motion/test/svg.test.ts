/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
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

  it("keeps a claimed lane out of both passes, and adopts the run's value on the way back", () => {
    const circle = shape("circle");
    const loop = createManualFrameLoop();
    let radius = 0;
    const stage = createSvgStage(circle, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "r", intent: () => radius });
    loop.advance(64);
    expect(circle.getAttribute("r")).toBe("0");

    // The SVG sink honours the same contract as the HTML one (./lane): the browser owns r, so
    // neither the compute pass nor the writer touches it.
    const release = stage.claim("r");
    radius = 12;
    stage.request();
    loop.advance(64);
    expect(track.value()).toBe(0);
    expect(circle.getAttribute("r")).toBe("0");

    // 16 ms into a 100 ms travel from 5 to 12 is 6.12, which only holds if the track adopted 5
    // rather than starting its own tween from 0.
    stage.adopt("r", 5);
    release();
    loop.advance(16);
    expect(circle.getAttribute("r")).toBe("5");
    loop.advance(16);
    expect(circle.getAttribute("r")).toBe("6.12");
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

describe("the SVG writer's sink rules", () => {
  it("composes scaleX and scaleY as a pair, because the attribute has one scale function", () => {
    // A single axis still renders as a pair: a caller animating scaleX alone must not be
    // followed by a stale scaleY it never set, and the missing axis is 1, not 0.
    expect(composeSvgTransform({ scaleX: 2 })).toBe("scale(2, 1)");
    expect(composeSvgTransform({ scaleX: 2, scaleY: 3 })).toBe("scale(2, 3)");
    // The long name wins over the short one, as in the writer: two names for one axis must not
    // double the travel.
    expect(composeSvgTransform({ scale: 2, scaleY: 4 })).toBe("scale(2, 4)");
  });

  it("draws nothing rather than NaN when a dash input is not a finite number", () => {
    // A NaN in a dash is dropped by the parser, which leaves the previous dash on screen — the
    // frozen value this module exists to prevent. Every unsound input lands on the same zero.
    expect(composePathDash(Number.NaN, 1, 0, 1)).toEqual({ dasharray: "0 0", dashoffset: "0" });
    expect(composePathDash(100, 1, 0, Number.NaN)).toEqual({ dasharray: "100 0", dashoffset: "0" });
    expect(composePathDash(100, 1, Number.POSITIVE_INFINITY, 1)).toEqual({
      dasharray: "100 100",
      dashoffset: "0",
    });
  });

  it("a repeated channel and a repeated origin are not writes, and dirty says so", () => {
    const circle = shape("circle");
    const writer = createSvgWriter(circle);
    writer.set("translateX", 10);
    writer.set("originX", 5);
    expect(writer.dirty).toBe(true);
    writer.flush();
    expect(circle.getAttribute("transform")).toBe("translate(5, 0) translate(10, 0) translate(-5, 0)");
    expect(writer.dirty).toBe(false);

    const setAttribute = vi.spyOn(circle, "setAttribute");
    writer.set("translateX", 10);
    writer.set("originX", 5);
    // The same value is not a change: a frame that re-sets every track must not re-write the
    // attribute the browser already has.
    expect(writer.dirty).toBe(false);
    writer.flush();
    expect(setAttribute).not.toHaveBeenCalled();
  });

  it("an origin with no transform channel composes nothing, so a stale transform is removed", () => {
    const circle = shape("circle");
    const writer = createSvgWriter(circle);
    circle.setAttribute("transform", "rotate(45)");

    // The origin conjugates a transform. With no channel there is nothing to conjugate, and an
    // empty transform attribute is a parse error the browser drops, so the honest answer is to
    // remove the attribute the writer used to own.
    writer.set("originX", 10);
    writer.flush();
    expect(circle.getAttribute("transform")).toBeNull();
  });

  it("peek() reports only what is there: no transform line and no dash when nothing composes one", () => {
    const circle = shape("circle");
    const writer = createSvgWriter(circle);
    writer.set("r", 5);
    writer.set("opacity", 0.5);

    // Attribute names as attribute names, CSS as CSS, and the two composed sinks absent rather
    // than present-and-empty.
    expect(writer.peek()).toEqual({ r: "5", opacity: "0.5" });
  });

  it("a destroyed writer is inert: set(), flush() and a second destroy() do nothing", () => {
    const circle = shape("circle");
    const writer = createSvgWriter(circle);
    writer.set("r", 5);
    writer.flush();
    writer.destroy();

    writer.set("r", 9);
    writer.flush();
    writer.destroy();
    // A job already scheduled when the host tore the element down must not write to it.
    expect(circle.getAttribute("r")).toBe("5");
    expect(writer.dirty).toBe(false);
  });
});

describe("the SVG stage's registration and length edges", () => {
  it("accepts a numeric string for a drawing channel, because a derived value may produce one", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle, 100);
    stage.track({ name: "progress", intent: () => 0.5 });
    stage.derived("pathLength", ["progress"], (values) => String(values["progress"] ?? 0));

    loop.advance(16);
    // "0.5" and 0.5 mean one number to a drawing channel; the string is not written anywhere.
    expect(circle.style.getPropertyValue("stroke-dasharray")).toBe("50 100");
  });

  it("pathOffset alone draws the whole path, because a missing pathLength means one full dash", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle, 100);
    stage.track({ name: "pathOffset", intent: () => 0.25 });

    loop.advance(16);
    // A host that registers only an offset must not have to register a length to get a path.
    expect(circle.style.getPropertyValue("stroke-dasharray")).toBe("100 100");
    expect(circle.style.getPropertyValue("stroke-dashoffset")).toBe("-25");
  });

  it("refuses a derived drawing value on an element with no length, when it draws", () => {
    const circle = shape("circle");
    const stage = createSvgStage(circle, { frame: createManualFrameLoop(), reducedMotion: () => false });
    stage.track({ name: "progress", intent: () => 0.5 });
    // A derived value is not screened by the registration check track() applies, so the error
    // arrives at the first flush or present that draws — with the same message and the same fix.
    stage.derived("pathLength", ["progress"], (values) => values["progress"] ?? 0);

    expect(stage.pathLength).toBeUndefined();
    expect(() => stage.present()).toThrow(/needs a total length/);
    expect(() => stage.flush()).toThrow(/needs a total length/);
  });

  it("a getTotalLength that answers nothing is not a length: the option's fallback is used", () => {
    const path = shape("path");
    Object.assign(path, { getTotalLength: () => Number.NaN });

    // A server render's stubbed geometry, or an element whose d is empty: a non-finite answer is
    // not a measurement, so the length the host supplied is what the stage draws with.
    const stage = createSvgStage(path, {
      frame: createManualFrameLoop(),
      reducedMotion: () => false,
      length: 120,
    });
    expect(stage.pathLength?.length).toBe(120);
  });

  it("refresh() that answers nothing keeps the length it had", () => {
    const path = shape("path");
    let measured = 100;
    Object.assign(path, { getTotalLength: () => measured });
    const stage = createSvgStage(path, { frame: createManualFrameLoop(), reducedMotion: () => false });

    // A briefly detached path must not turn a working stage into a throwing one; the stale dash
    // the host asked to refresh is the smaller wrong.
    measured = Number.NaN;
    expect(stage.pathLength?.refresh()).toBe(100);
    expect(stage.pathLength?.length).toBe(100);
  });

  it("inherits the module's environment when no reducedMotion is passed, and labels its errors", () => {
    const circle = shape("circle");
    // No reducedMotion: the stage falls back to the module's one environment (a media query per
    // module graph, not per stage). present() only has to agree with the intent.
    const stage = createSvgStage(circle, { frame: createManualFrameLoop() });
    stage.track({ name: "r", intent: () => 8 });
    expect(stage.attributes()).toEqual({ r: "8" });
    stage.dispose();

    // The name is what every refusal message from this stage is prefixed with, which is the
    // point of the option: a page with three stages must be able to tell them apart in a log.
    const named = createSvgStage(shape("circle"), { frame: createManualFrameLoop(), name: "badge" });
    named.track({ name: "r", intent: () => 1 });
    expect(() => named.track({ name: "r", intent: () => 1 })).toThrow(/svg stage:badge/);
  });

  it("attributes() carries the composed transform and present() the CSS half of one intent", () => {
    const circle = shape("circle");
    const stage = createSvgStage(circle, { frame: createManualFrameLoop(), reducedMotion: () => false });
    stage.track({ name: "translateX", intent: () => 10, role: "transform" });
    stage.track({ name: "originX", intent: () => 5 });

    // The attribute half: geometry and the matrix, with the origin conjugated around it.
    expect(stage.attributes()).toEqual({
      transform: "translate(5, 0) translate(10, 0) translate(-5, 0)",
    });
    // The style half: nothing here is a CSS property, so nothing is promised.
    expect(stage.present()).toEqual({});
  });

  it("is inert after dispose, including a second dispose() and a flush", () => {
    const circle = shape("circle");
    const { stage, loop } = instantStage(circle, 100);
    stage.track({ name: "r", intent: () => 12 });
    // The write frame and the quiet one it earns, so the demand counted below is the teardown's.
    loop.advance(64);
    expect(circle.getAttribute("r")).toBe("12");

    stage.dispose();
    const frames = loop.stats.frames;
    stage.flush();
    stage.request();
    stage.dispose();
    loop.advance(64);

    expect(loop.stats.frames).toBe(frames);
    // The element keeps what it was left with, like a destroyed writer.
    expect(circle.getAttribute("r")).toBe("12");
  });

  it("refuses duplicate names and a derived value that reads another derived value", () => {
    const stage = createSvgStage(shape("circle"), {
      frame: createManualFrameLoop(),
      reducedMotion: () => false,
    });
    stage.track({ name: "r", intent: () => 1 });
    stage.derived("area", ["r"], (values) => (values["r"] ?? 0) * 2);

    // One namespace across tracks and derived values; both directions of a collision throw.
    expect(() => stage.track({ name: "r", intent: () => 2 })).toThrow(/already registered/);
    expect(() => stage.track({ name: "area", intent: () => 2 })).toThrow(/already registered/);
    expect(() => stage.derived("area", ["r"], () => 0)).toThrow(/already registered/);
    // A derived value reads tracks only, so chaining is refused at the line that made it.
    expect(() => stage.derived("other", ["area"], () => 0)).toThrow(/may only read tracks/);
    expect(() => stage.derived("third", ["nope"], () => 0)).toThrow(/not a track registered before it/);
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
