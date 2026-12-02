/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { Segment, SegmentInput, ResolvedPolicy } from "../src/pure/types";
import { instantSegment } from "../src/pure/segment";
import { resetProcessFrameLoop } from "../src/live/frame";
import { createStage } from "../src/live/stage";
import { createTrack } from "../src/live/track";
import { composeTransform, createStyleWriter } from "../src/live/writer";

// jsdom has no layout and no compositor, which is exactly enough: the writer and the
// stage are only responsible for what they tell the DOM, and the frame loop is the
// runtime's real manual loop with the clock hand-cranked.

/** A div attached to the document, so style writes land on a live element. */
function createElement(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

/**
 * A segment that travels linearly, so continuity is assertable without depending on
 * the segment builders next door (spring, keyframes, inertia are being written in
 * parallel). It is the same closed-form shape those produce.
 */
function linearSegment(input: SegmentInput, durationMs = 1000): Segment {
  const { from, to } = input;
  return {
    durationMs,
    at: (elapsed) => ({
      value: from + ((to - from) * elapsed) / durationMs,
      velocity: (to - from) * (1000 / durationMs),
    }),
    done: (elapsed) => elapsed >= durationMs,
  };
}

interface Capturing {
  /** The policy to hand a track; it records every segment request. */
  readonly policy: ResolvedPolicy;
  readonly inputs: SegmentInput[];
}

/** A resolved policy that records what the track asked for, so continuity is data. */
function capturing(build: (input: SegmentInput) => Segment): Capturing {
  const inputs: SegmentInput[] = [];
  return {
    inputs,
    policy: {
      kind: "tween",
      build: (input) => {
        inputs.push(input);
        return build(input);
      },
    },
  };
}

/** jsdom reports an empty box for everything; a test that needs a rect stubs one. */
function stubRect(element: HTMLElement, box: { x: number; y: number; width: number; height: number }): void {
  element.getBoundingClientRect = () => {
    const rect = {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      top: box.y,
      left: box.x,
      right: box.x + box.width,
      bottom: box.y + box.height,
    };
    return { ...rect, toJSON: () => rect } as DOMRect;
  };
}

/** The property names a spy saw, so "one write per property per frame" is assertable. */
function writtenNames(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.map((call) => String(call[0]));
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("createStyleWriter", () => {
  it("composes every transform channel into one write, in the documented order", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    const setProperty = vi.spyOn(element.style, "setProperty");

    writer.set("x", 10);
    writer.set("y", 20);
    writer.set("scale", 2);
    writer.set("rotate", 45);
    writer.set("skewX", 10);
    writer.flush();

    expect(element.style.transform).toBe(
      "translate3d(10px, 20px, 0px) scale(2) rotate(45deg) skew(10deg, 0deg)",
    );
    expect(writtenNames(setProperty).filter((name) => name === "transform")).toHaveLength(1);
  });

  it("writes only what changed since the last flush", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    const setProperty = vi.spyOn(element.style, "setProperty");

    writer.set("x", 10);
    writer.flush();
    setProperty.mockClear();

    writer.set("y", 20);
    writer.flush();

    expect(writtenNames(setProperty)).toEqual(["transform"]);
    expect(element.style.transform).toBe("translate3d(10px, 20px, 0px)");
  });

  it("a second flush with no change writes nothing", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    writer.set("opacity", 0.5);
    writer.flush();

    const setProperty = vi.spyOn(element.style, "setProperty");
    writer.flush();

    expect(setProperty).not.toHaveBeenCalled();
    expect(element.style.opacity).toBe("0.5");
  });

  it("peek() reports what flush writes, without touching the element", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    writer.set("x", 10);
    writer.set("y", 20);
    writer.set("opacity", 0.5);

    const peeked = writer.peek();
    expect(element.getAttribute("style")).toBeNull();
    expect(peeked).toEqual({ transform: "translate3d(10px, 20px, 0px)", opacity: "0.5" });
    expect(writer.dirty).toBe(true);

    writer.flush();
    expect(element.style.transform).toBe("translate3d(10px, 20px, 0px)");
    expect(element.style.opacity).toBe("0.5");
    expect(writer.dirty).toBe(false);
  });

  it("writes a non-transform property as its own property, as given", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    writer.set("opacity", 0.5);
    writer.set("color", "rgb(1, 2, 3)");
    writer.set("filter", "blur(2px)");
    writer.set("--accent", "red");
    writer.flush();

    expect(element.style.transform).toBe("");
    expect(element.style.opacity).toBe("0.5");
    expect(element.style.color).toBe("rgb(1, 2, 3)");
    expect(element.style.filter).toBe("blur(2px)");
    expect(element.style.getPropertyValue("--accent")).toBe("red");
  });

  it("passes a string value through unchanged and puts the origin on transform-origin", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    writer.set("x", "50%");
    writer.set("originX", "10%");
    writer.flush();

    expect(element.style.transform).toBe("translate3d(50%, 0px, 0px)");
    expect(element.style.transformOrigin).toBe("10% 50%");
  });

  it("marks the animating properties with will-change and clears the hint when nothing changes", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    writer.set("x", 10);
    writer.flush();
    expect(element.style.willChange).toBe("transform");

    // A flush with nothing to write means the element is at rest: the hint has done its
    // job and must not keep a compositor layer alive.
    writer.flush();
    expect(element.style.willChange).toBe("");
  });

  it("destroy() removes will-change and forgets the values, leaving the style alone", () => {
    const element = createElement();
    const writer = createStyleWriter(element);
    writer.set("x", 10);
    writer.flush();

    writer.destroy();
    expect(element.style.willChange).toBe("");
    expect(element.style.transform).toBe("translate3d(10px, 0px, 0px)");

    // A disposed writer is inert: a frame job that outlives teardown must not write.
    writer.set("x", 20);
    writer.flush();
    expect(element.style.transform).toBe("translate3d(10px, 0px, 0px)");
  });

  it("composeTransform is pure and ignores names that are not transform channels", () => {
    expect(composeTransform({})).toBe("");
    expect(composeTransform({ opacity: 0.5, x: 10 })).toBe("translate3d(10px, 0px, 0px)");
    expect(composeTransform({ z: 4, scaleY: 3, rotateY: 10, skewY: 5 })).toBe(
      "translate3d(0px, 0px, 4px) scale(1, 3) rotateY(10deg) skew(0deg, 5deg)",
    );
  });
});

describe("createTrack", () => {
  it("builds a segment from the current value and velocity when the intent changes", () => {
    let intent = 0;
    const { policy, inputs } = capturing(linearSegment);
    const track = createTrack({ name: "x", intent: () => intent, policy });

    expect(track.value()).toBe(0);
    expect(track.settled).toBe(true);

    intent = 100;
    expect(track.sample(0)).toBe(true);
    expect(inputs[0]).toEqual({ from: 0, to: 100, velocity: 0 });

    expect(track.sample(500)).toBe(true);
    expect(track.value()).toBe(50);
    expect(track.velocity()).toBe(100);

    // The interruption: a new segment, from where the element is and how fast it is
    // moving, not from the previous stop and not from zero.
    intent = -100;
    expect(track.sample(500)).toBe(true);
    expect(inputs[1]).toEqual({ from: 50, to: -100, velocity: 100 });
    expect(track.value()).toBe(50);
    expect(track.sample(1000)).toBe(true);
    expect(track.value()).toBe(-25);
    expect(inputs).toHaveLength(2);
  });

  it("lands instantly when the policy is instant, still from the current value", () => {
    let intent = 0;
    const captured: SegmentInput[] = [];
    const track = createTrack({
      name: "x",
      intent: () => intent,
      policy: {
        kind: "instant",
        build: (input) => {
          captured.push(input);
          return instantSegment(input);
        },
      },
    });

    intent = 100;
    expect(track.sample(16)).toBe(false);
    expect(track.value()).toBe(100);
    expect(track.settled).toBe(true);

    intent = 40;
    track.sample(32);
    expect(captured).toEqual([
      { from: 0, to: 100, velocity: 0 },
      { from: 100, to: 40, velocity: 0 },
    ]);
  });

  it("lands exactly on the target and reports settled", () => {
    let intent = 0;
    const { policy } = capturing(linearSegment);
    const track = createTrack({ name: "x", intent: () => intent, policy });

    intent = 240;
    expect(track.sample(0)).toBe(true);
    expect(track.sample(999)).toBe(true);
    expect(track.value()).toBeCloseTo(239.76, 2);
    expect(track.settled).toBe(false);

    expect(track.sample(1000)).toBe(false);
    expect(track.value()).toBe(240);
    expect(track.settled).toBe(true);
    expect(track.sample(5000)).toBe(false);
    expect(track.value()).toBe(240);
  });

  it("jump() lands instantly, keeps velocity at zero and asks for no frame", () => {
    let intent = 0;
    const { policy, inputs } = capturing(linearSegment);
    const track = createTrack({ name: "x", intent: () => intent, policy });

    intent = 240;
    track.jump(240);
    expect(track.value()).toBe(240);
    expect(track.velocity()).toBe(0);
    expect(track.settled).toBe(true);
    expect(track.sample(16)).toBe(false);
    expect(track.value()).toBe(240);
    expect(inputs).toHaveLength(0);
  });

  it("lands positional travel in one frame under reduced motion", () => {
    let intent = 0;
    const { policy, inputs } = capturing(linearSegment);
    const track = createTrack(
      { name: "y", intent: () => intent, role: "transform", policy },
      { reducedMotion: () => true },
    );

    intent = 240;
    expect(track.sample(16)).toBe(false);
    expect(track.value()).toBe(240);
    expect(track.settled).toBe(true);
    expect(inputs).toHaveLength(0);
  });

  it("keeps the curve for a fade under reduced motion", () => {
    let intent = 1;
    const { policy, inputs } = capturing(linearSegment);
    const track = createTrack(
      { name: "opacity", intent: () => intent, role: "opacity", policy },
      { reducedMotion: () => true },
    );

    intent = 0;
    expect(track.sample(0)).toBe(true);
    expect(track.value()).toBe(1);
    expect(inputs).toHaveLength(1);
  });

  it("notifies a subscriber once per sample, never during construction", () => {
    let intent = 0;
    const { policy } = capturing(linearSegment);
    const track = createTrack({ name: "x", intent: () => intent, policy });
    const seen: number[] = [];
    const unsubscribe = track.subscribe((value) => seen.push(value));
    expect(seen).toEqual([]);

    intent = 100;
    track.sample(0);
    track.sample(10);
    track.sample(20);
    expect(seen).toEqual([0, 1, 2]);

    unsubscribe();
    track.sample(30);
    expect(seen).toHaveLength(3);
  });
});

describe("createStage", () => {
  it("writes two tracks through one flush per frame, one write per property", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    let opacity = 1;
    const stage = createStage(element, {
      frame: loop,
      name: "probe",
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.track({ name: "x", intent: () => x, role: "transform" });
    stage.track({ name: "opacity", intent: () => opacity, role: "opacity" });

    x = 240;
    opacity = 0.5;
    // The first frame only starts the travel; the second is the first that moves.
    loop.advance(16);
    const setProperty = vi.spyOn(element.style, "setProperty");
    loop.advance(16);

    const names = writtenNames(setProperty);
    expect(names.filter((name) => name === "transform")).toHaveLength(1);
    expect(names.filter((name) => name === "opacity")).toHaveLength(1);
    expect(element.style.transform).toBe("translate3d(38.4px, 0px, 0px)");
    expect(element.style.opacity).toBe("0.92");
  });

  it("measures incompatible CSS length units into a shared pixel axis", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let width = "100%";
    vi.spyOn(globalThis, "getComputedStyle").mockImplementation((target) => {
      const inline = (target as HTMLElement).style.width;
      const measured = inline === "100%" ? "300px" : inline.startsWith("calc(") ? "250px" : inline;
      return {
        width: measured,
        getPropertyValue: (property: string) => property === "width" ? measured : "",
      } as CSSStyleDeclaration;
    });
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.valueTrack({ name: "width", intent: () => width });
    stage.flush();

    width = "calc(50% + 100px)";
    loop.advance(16);
    loop.advance(50);
    expect(element.style.width).toBe("275px");
    loop.advance(50);
    expect(element.style.width).toBe("calc(50% + 100px)");
  });

  it("measures a transform percentage into pixels and restores the target", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = "0px";
    vi.spyOn(globalThis, "getComputedStyle").mockImplementation((target) => {
      const inline = (target as HTMLElement).style.transform;
      return {
        transform: inline === "translateX(100%)" ? "matrix(1, 0, 0, 1, 200, 0)" : "matrix(1, 0, 0, 1, 0, 0)",
      } as CSSStyleDeclaration;
    });
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.valueTrack({ name: "x", intent: () => x });
    stage.flush();

    x = "100%";
    loop.advance(16);
    loop.advance(50);
    expect(element.style.transform).toBe("translate3d(100px, 0px, 0px)");
    loop.advance(50);
    expect(element.style.transform).toBe("translate3d(100%, 0px, 0px)");
  });

  it("restores an auto target after measuring it for travel", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let width = "0px";
    vi.spyOn(globalThis, "getComputedStyle").mockImplementation((target) => {
      const inline = (target as HTMLElement).style.width;
      return {
        width: inline,
        getPropertyValue: (property: string) => property === "width" ? inline === "auto" ? "300px" : inline : "",
      } as CSSStyleDeclaration;
    });
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.valueTrack({ name: "width", intent: () => width });
    stage.flush();

    width = "auto";
    loop.advance(16);
    loop.advance(50);
    expect(element.style.width).toBe("150px");
    loop.advance(50);
    expect(element.style.width).toBe("auto");
  });

  it("presents the intent, not the animated value", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let y = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "y", intent: () => y, role: "transform" });

    y = 240;
    loop.advance(32);

    expect(track.value()).toBe(38.4);
    expect(stage.present()).toEqual({ transform: "translate3d(0px, 240px, 0px)" });
  });

  it("settles on the intent, then present() equals what was written", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    let opacity = 1;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.track({ name: "x", intent: () => x, role: "transform" });
    stage.track({ name: "opacity", intent: () => opacity, role: "opacity" });

    x = 240;
    opacity = 0.5;
    loop.advance(300);

    expect(stage.settled).toBe(true);
    expect(element.style.transform).toBe("translate3d(240px, 0px, 0px)");
    expect(element.style.opacity).toBe("0.5");
    expect(stage.present()).toEqual({ transform: "translate3d(240px, 0px, 0px)", opacity: "0.5" });
  });

  it("stops asking the loop for frames once every track has settled", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.track({ name: "x", intent: () => x, role: "transform" });

    x = 240;
    loop.advance(300);
    expect(stage.settled).toBe(true);
    // The settle frame ran, so the compositor hint has been cleared.
    expect(element.style.willChange).toBe("");

    const frames = loop.stats.frames;
    loop.advance(300);
    expect(loop.stats.frames).toBe(frames);
  });

  it("clears will-change after a gesture moved a track without animating", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let target = 0;
    const stage = createStage(element, { frame: loop, reducedMotion: () => false });
    const track = stage.track({
      name: "x",
      intent: () => target,
      role: "transform",
      policy: { type: "instant" },
    });

    // A drag moves its own target: the value is jumped, never interpolated.
    target = 240;
    track.jump(240);
    loop.advance(16);
    expect(element.style.transform).toBe("translate3d(240px, 0px, 0px)");
    expect(element.style.willChange).toBe("transform");

    // The frame after the last write is quiet, which is the writer's settle signal.
    loop.advance(16);
    expect(element.style.willChange).toBe("");
    const frames = loop.stats.frames;
    loop.advance(160);
    expect(loop.stats.frames).toBe(frames);
  });

  it("evaluates derived values after their inputs and presents them from the intent", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let y = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.track({ name: "y", intent: () => y, role: "transform" });
    const fade = stage.derived("opacity", ["y"], (values) => 1 - (values["y"] ?? 0) / 240);

    y = 240;
    loop.advance(32);
    expect(fade.value()).toBeCloseTo(0.84, 5);
    expect(stage.present()).toEqual({ transform: "translate3d(0px, 240px, 0px)", opacity: "0" });

    loop.advance(300);
    expect(fade.value()).toBe(0);
  });

  it("measures the element through the runtime", () => {
    const element = createElement();
    stubRect(element, { x: 10, y: 20, width: 30, height: 40 });
    const stage = createStage(element, { frame: createManualFrameLoop() });

    expect(stage.rect()).toEqual({ x: 10, y: 20, width: 30, height: 40 });
  });

  it("rejects a duplicate name and a derived value that reads an unknown input", () => {
    const element = createElement();
    const stage = createStage(element, { frame: createManualFrameLoop() });
    stage.track({ name: "y", intent: () => 0 });

    expect(() => stage.track({ name: "y", intent: () => 0 })).toThrow(/already registered/);
    expect(() => stage.derived("opacity", ["nope"], () => 0)).toThrow(/nope/);
    expect(() => stage.derived("scale", ["scale"], () => 1)).toThrow(/is not a track registered before it/);
  });

  it("dispose() removes the jobs, so nothing is written afterwards", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    stage.track({ name: "x", intent: () => x, role: "transform" });

    x = 240;
    loop.advance(32);
    const written = element.style.transform;
    expect(written).not.toBe("");

    stage.dispose();
    x = 1000;
    loop.advance(300);
    expect(element.style.transform).toBe(written);
    expect(() => stage.track({ name: "z", intent: () => 0 })).toThrow(/after dispose/);
  });
});

describe("a claimed lane", () => {
  it("is neither sampled nor written while the claim is held, and is written again on release", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });
    loop.advance(16);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");

    const release = stage.claim("x");
    x = 100;
    // Frames run — the host asked for one after its state change — and the stage leaves the
    // channel alone: the value the screen shows is the browser's, not this track's.
    stage.request();
    loop.advance(64);
    expect(track.value()).toBe(0);
    expect(track.settled).toBe(true);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");

    release();
    // The lane is the stage's again, so the pending intent becomes its own state change: a
    // frame to start the segment, then a frame that moves.
    loop.advance(16);
    expect(track.value()).toBe(0);
    loop.advance(16);
    expect(track.value()).toBeCloseTo(16, 6);
    expect(element.style.transform).toBe("translate3d(16px, 0px, 0px)");
  });

  it("can be claimed before the track it names exists, and applies when the track arrives", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const release = stage.claim("x");
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });
    x = 100;
    stage.request();
    loop.advance(64);
    expect(track.value()).toBe(0);
    expect(element.style.transform).toBe("");

    release();
    loop.advance(32);
    expect(track.value()).toBeCloseTo(16, 6);
  });

  it("adopts the value the run reached, so the next state change travels from there", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });
    loop.advance(16);

    // The host's state moves to 100 and the browser is given the travel in the same turn: the
    // claim is taken before the track gets a frame to start its own segment, and adoption is
    // how the value the run reached becomes the track's own.
    const release = stage.claim("x");
    x = 100;
    stage.adopt("x", 100);
    release();
    loop.advance(32);
    expect(track.value()).toBe(100);
    expect(element.style.transform).toBe("translate3d(100px, 0px, 0px)");

    // 16 ms into a 100 ms linear tween from 100 to 200 is 116, not 16: the travel starts where
    // the screen is rather than where the track was before the run.
    x = 200;
    stage.request();
    loop.advance(16);
    expect(track.value()).toBe(100);
    loop.advance(16);
    expect(track.value()).toBeCloseTo(116, 6);
    expect(element.style.transform).toBe("translate3d(116px, 0px, 0px)");
  });

  it("stays claimed until the last of two claims is released", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });
    loop.advance(16);

    const first = stage.claim("x");
    const second = stage.claim("x");
    x = 50;
    stage.request();
    loop.advance(64);
    expect(track.value()).toBe(0);

    // A release that runs twice must not hand the lane back twice: the first animation ending
    // is not the second one ending.
    first();
    first();
    stage.request();
    loop.advance(64);
    expect(track.value()).toBe(0);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");

    second();
    loop.advance(32);
    expect(track.value()).toBeCloseTo(8, 6);
  });

  it("still animates the stage's other channels while one lane is claimed", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    let y = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const xTrack = stage.track({ name: "x", intent: () => x, role: "transform" });
    const yTrack = stage.track({ name: "y", intent: () => y, role: "transform" });
    loop.advance(16);

    stage.claim("x");
    x = 100;
    y = 100;
    stage.request();
    loop.advance(32);

    expect(xTrack.value()).toBe(0);
    expect(yTrack.value()).toBeCloseTo(16, 6);
    // One transform string, composed from both lanes: the claimed channel still contributes
    // its last written value, which is what keeps the other lane's motion a whole transform.
    expect(element.style.transform).toBe("translate3d(0px, 16px, 0px)");

    loop.advance(300);
    expect(yTrack.value()).toBe(100);
    expect(xTrack.value()).toBe(0);
  });

  it("does not throw when the stage is disposed with a lane still claimed", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, { frame: loop, reducedMotion: () => false });
    stage.track({ name: "x", intent: () => x, role: "transform" });

    const release = stage.claim("x");
    x = 100;
    expect(() => stage.dispose()).not.toThrow();
    // A driver that finishes after the stage was torn down is the ordinary unmount, not a bug:
    // the release and the adoption are inert rather than a crash in a pointer handler.
    expect(() => release()).not.toThrow();
    expect(() => stage.adopt("x", 100)).not.toThrow();
    const late = stage.claim("x");
    expect(() => late()).not.toThrow();
  });

  it("ignores an adoption for a name that has no track, and a non-finite value", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });
    loop.advance(16);
    x = 100;
    loop.advance(32);
    const travelled = track.value();
    expect(travelled).toBeGreaterThan(0);

    // A claim may exist for a name with no track (a host claiming before registering), so an
    // adoption for one is silent: there is no history to correct. A NaN from a pointer stream
    // must not become the track's history, or every later sample is NaN and the element
    // disappears — the same rule launch() follows.
    expect(() => stage.adopt("ghost", 5)).not.toThrow();
    expect(() => stage.adopt("x", Number.NaN)).not.toThrow();
    expect(track.value()).toBeCloseTo(travelled, 6);
  });
});

describe("stage request()", () => {
  it("does not sample until the host asks for a frame", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });

    // Creation asks for one frame, and the write it earns asks for the quiet one after it;
    // drain both, so the loop is asleep.
    loop.advance(64);
    const frames = loop.stats.frames;

    x = 240;
    loop.advance(320);

    // A registered job is not standing demand: no request, no frame, no sample.
    expect(loop.stats.frames).toBe(frames);
    expect(track.value()).toBe(0);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");
  });

  it("samples on request, and a tween reports its start value on the frame that notices the change", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    const stage = createStage(element, {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });

    loop.advance(64);
    x = 240;
    stage.request();

    // The frame that notices the change starts the segment and reports its start value.
    loop.advance(16);
    expect(track.value()).toBe(0);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");

    // The frame after it is the first that moves.
    loop.advance(16);
    expect(track.value()).toBe(38.4);
    expect(element.style.transform).toBe("translate3d(38.4px, 0px, 0px)");
  });
});

describe("the defaults a stage is given", () => {
  it("runs on the process loop when the host passes no frame", () => {
    const element = createElement();
    // No frame: the default a component relies on rather than an option it passes. present()
    // reads the intent, so the answer is assertable without a single frame being delivered.
    const stage = createStage(element);
    stage.track({ name: "x", intent: () => 10, role: "transform" });
    expect(stage.present()).toEqual({ transform: "translate3d(10px, 0px, 0px)" });
    stage.dispose();
    // The seam frame.ts exposes for this: the process loop is a module singleton, so a suite
    // drops it instead of leaving one requestAnimationFrame chain behind for the next file.
    resetProcessFrameLoop();
  });

  it("answers reduced motion from the module's one environment when the host passes no resolver", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    let x = 0;
    // No reducedMotion: positional travel asks the module's environment, which is built on the
    // first re-segment and reused after that — one media query per module graph, not one per
    // stage.
    const stage = createStage(element, { frame: loop });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });
    loop.advance(32);

    x = 240;
    // Registering a track is not standing demand, so the change is announced the way a host
    // announces it: request a frame. Without this the loop has nothing to run and the intent is
    // never read — which is the demand-driven contract working as designed, not a gap.
    stage.request();
    loop.advance(16);
    // The inherited answer here is "no preference", so the travel animates: the frame that
    // notices the change starts the segment and still reports its from value.
    expect(track.value()).toBe(0);
    loop.advance(16);
    expect(track.value()).toBeGreaterThan(0);
    expect(track.value()).toBeLessThan(240);

    // A second re-segment asks the same resolver again, which finds the environment it built.
    x = 0;
    stage.request();
    loop.advance(16);
    expect(track.settled).toBe(false);
  });

  it("is inert after dispose: request(), flush() and a second dispose() do nothing", () => {
    const element = createElement();
    const loop = createManualFrameLoop();
    const stage = createStage(element, { frame: loop, reducedMotion: () => false });
    stage.track({ name: "x", intent: () => 0, role: "transform" });
    // Drain the creation frame and the quiet one it earns, so the loop is asleep before the
    // teardown; otherwise the frame counted below belongs to the stage that already existed.
    loop.advance(64);
    const written = element.style.transform;
    stage.dispose();
    const frames = loop.stats.frames;

    // A frame job already scheduled when the host tore the element down must not turn teardown
    // into an exception, and must not write to an element the host may have dropped.
    stage.request();
    stage.flush();
    stage.dispose();
    loop.advance(64);

    expect(loop.stats.frames).toBe(frames);
    // The element keeps the style it was left with, like a destroyed writer: resetting it would
    // fight the host's own rendering of an element it may still own.
    expect(element.style.transform).toBe(written);
    // No tracks left, so "every track has settled" is true rather than vacuous-and-false.
    expect(stage.settled).toBe(true);
  });
});

describe("the stage's presentation edges", () => {
  it("presents an origin channel as transform-origin, and writes no transform when nothing moves", () => {
    const element = createElement();
    const stage = createStage(element, { frame: createManualFrameLoop(), reducedMotion: () => false });
    stage.track({ name: "originX", intent: () => 10 });
    stage.track({ name: "opacity", intent: () => 0.5, role: "opacity" });

    // An origin conjugates a transform; with no transform channel there is nothing to
    // conjugate, so the origin is presented alone and no empty transform line is written.
    expect(stage.present()).toEqual({ "transform-origin": "10px 50%", opacity: "0.5" });
  });

  it("refuses a derived value that repeats a name, reads a derived value, or reads no track", () => {
    const stage = createStage(createElement(), { frame: createManualFrameLoop(), reducedMotion: () => false });
    stage.track({ name: "x", intent: () => 0 });
    stage.derived("progress", ["x"], (values) => values["x"] ?? 0);

    // Tracks and derived values share one namespace, because a frame evaluates both from one
    // registry: a duplicate would silently shadow a lane that is already being written.
    expect(() => stage.derived("progress", ["x"], () => 0)).toThrow(/already registered/);
    // Chaining derived values would need a sorted graph, so it is refused at the line that
    // made the mistake instead of producing a frame of stale values.
    expect(() => stage.derived("opacity", ["progress"], () => 0)).toThrow(/may only read tracks/);
    expect(() => stage.derived("scale", ["nope"], () => 1)).toThrow(/not a track registered before it/);
  });
});
