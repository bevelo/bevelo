/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@ui-kit/runtime";
import type { Segment, SegmentInput, ResolvedPolicy } from "../src/pure/types";
import { instantSegment } from "../src/pure/segment";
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

  it("marks the animating properties with will-change and retires the hint when nothing changes", () => {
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
    // The settle frame ran, so the compositor hint has been retired.
    expect(element.style.willChange).toBe("");

    const frames = loop.stats.frames;
    loop.advance(300);
    expect(loop.stats.frames).toBe(frames);
  });

  it("retires will-change after a gesture moved a track without animating", () => {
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
