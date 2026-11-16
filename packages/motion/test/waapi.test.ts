/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@ui-kit/runtime";
import { inertiaSegment, keyframesSegment, springSegment, tweenSegment } from "../src/pure/segment";
import type { Segment } from "../src/pure/types";
import { createStage } from "../src/live/stage";
import type { Stage, Track } from "../src/live/types";
import { createWaapiDriver, DEFAULT_STOPS } from "../src/live/waapi";
import type { WaapiAnimate, WaapiAnimation } from "../src/live/waapi";

// jsdom has no Element.animate and no compositor, which is exactly enough: the driver is
// only responsible for what it hands over and for the value it hands back, so a fake
// animate records the call and lets the test decide when (and how) it ends. The frame loop
// and the clock are the runtime's real ones.

/** The travel every equivalence assertion is about, in pixels. */
const TRAVEL = 240;

/**
 * How far the browser's interpolation may stray from the segment: half a pixel of a 240 px
 * travel, the same "below what a frame can show" threshold the inertia segment uses to call
 * itself settled. Measured at the default 32 stops: 0.25 px for the default spring, 0.38 px
 * for one damped near critical, 0.21 px for a released fling — so this is a bound, not a
 * tolerance chosen to fit.
 */
const EQUIVALENCE_PX = 0.5;

/** The spring the acceleration tests use: underdamped, so its curve has an overshoot to lose. */
const SPRING = { type: "spring", stiffness: 300, damping: 30 } as const;

/** A keyframes list with a kink halfway: the shape a single easing cannot describe. */
const KEYFRAMES = { type: "keyframes", values: [0, 200, TRAVEL] } as const;

/** A div attached to the document, so style writes and animations land on a live element. */
function createElement(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

/** One recorded element.animate call, with the fake's own way of ending it. */
interface Recorded {
  readonly element: Element;
  readonly keyframes: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  readonly animation: WaapiAnimation;
  /** How many times the driver (or the test) cancelled it. */
  cancels: number;
  /** Resolve its finished promise, as a completing animation does. */
  finish(): void;
  /** Reject its finished promise, as a cancelled animation does. */
  abort(): void;
}

/** A fake animate: records the call and hands back an animation the test controls. */
function createFakeAnimations(): { animate: WaapiAnimate; created: Recorded[] } {
  const created: Recorded[] = [];
  const animate: WaapiAnimate = (element, keyframes, options): WaapiAnimation => {
    let resolve: (value: unknown) => void = () => {};
    let reject: (reason: unknown) => void = () => {};
    const finished = new Promise<unknown>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const record: Recorded = {
      element,
      keyframes,
      options,
      cancels: 0,
      // A real Animation rejects finished with an AbortError when cancelled; reproducing
      // that is what proves the driver does not leak an unhandled rejection.
      animation: {
        cancel(): void {
          record.cancels += 1;
          reject(new Error("AbortError"));
        },
        finished,
      },
      finish: () => resolve(undefined),
      abort: () => reject(new Error("AbortError")),
    };
    created.push(record);
    return record.animation;
  };
  return { animate, created };
}

/**
 * A stage on the same loop and element, with one track whose intent the test moves: the
 * ownership side of a handover. A linear tween, so a mid-frame value is arithmetic.
 */
function createLane(
  element: HTMLElement,
  loop: ReturnType<typeof createManualFrameLoop>,
): { readonly stage: Stage; readonly track: Track; to(target: number): void } {
  const stage = createStage(element, {
    frame: loop,
    reducedMotion: () => false,
    policy: { type: "tween", durationMs: 100, ease: "linear" },
  });
  let value = 0;
  const track = stage.track({ name: "x", intent: () => value, role: "transform" });
  return {
    stage,
    track,
    to(target: number): void {
      value = target;
      stage.request();
    },
  };
}

/** One stop of a generated linear(): its value, and its own position in the span. */
interface ParsedStop {
  readonly value: number;
  readonly position: number;
}

/** The stops of a generated linear() easing, parsed back so a test can interpolate it. */
function parseLinear(easing: string): ParsedStop[] {
  const match = /^linear\((.*)\)$/.exec(easing);
  const body = match?.[1];
  if (body === undefined) throw new Error("not a linear() easing: " + easing);
  const entries = body.split(",");
  return entries.map((entry, index) => {
    const parts = entry.trim().split(/\s+/);
    const value = Number(parts[0]);
    const position = parts[1];
    return {
      value,
      // A stop without a position lands at its even share of the list, which is what CSS
      // promises; the driver writes one, so this is the parser being honest, not lenient.
      position: position === undefined ? index / (entries.length - 1) : Number(position.replace("%", "")) / 100,
    };
  });
}

/** What the browser's linear() easing reports at a progress: piecewise linear between stops. */
function easingValueAt(stops: readonly ParsedStop[], progress: number): number {
  for (let index = 0; index < stops.length - 1; index += 1) {
    const left = stops[index];
    const right = stops[index + 1];
    if (left === undefined || right === undefined) throw new Error("a linear() easing needs two stops");
    if (progress <= right.position) {
      const span = right.position - left.position;
      return span === 0 ? right.value : left.value + ((right.value - left.value) * (progress - left.position)) / span;
    }
  }
  const last = stops[stops.length - 1];
  if (last === undefined) throw new Error("a linear() easing needs two stops");
  return last.value;
}

/** The segment the JS-path tests travel, with an exact linear tween so values are assertable. */
function linearSegment(durationMs = 320, to = 160): Segment {
  return tweenSegment({ type: "tween", durationMs, ease: "linear" }, { from: 0, to, velocity: 0 });
}

/**
 * The worst gap, in pixels, between the value the browser's easing would show and the
 * segment's own value, over 97 progress points: the equivalence this module is about, since
 * the easing is the browser's copy of one closed form and a handoff continues from the
 * original at the point the copy has reached. A linear segment is exact by keyword, so its
 * gap is 0 by construction rather than by sampling.
 */
function worstGap(segment: Segment, stops?: number): number {
  const frame = createManualFrameLoop();
  const to = segment.at(segment.durationMs).value;
  const fake = createFakeAnimations();
  createWaapiDriver({ animate: fake.animate }).play(createElement(), {
    property: "x",
    from: 0,
    to,
    segment,
    frame,
    ...(stops === undefined ? {} : { stops }),
  });
  const call = fake.created[0];
  if (call === undefined) throw new Error("the driver never called animate");
  if (call.options.easing === "linear") return 0;
  const easing = parseLinear(String(call.options.easing));
  let worst = 0;
  for (let step = 0; step <= 96; step += 1) {
    const progress = step / 96;
    const shown = to * easingValueAt(easing, progress);
    worst = Math.max(worst, Math.abs(shown - segment.at(progress * segment.durationMs).value));
  }
  return worst;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("createWaapiDriver", () => {
  it("hands a whole segment over as its two endpoint keyframes, with the duration and a linear() of the requested stops", () => {
    const frame = createManualFrameLoop();
    const segment = springSegment(SPRING, { from: 0, to: TRAVEL, velocity: 0 });
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment,
      frame,
      stops: 24,
    });

    expect(run.kind).toBe("waapi");
    expect(run.reason).toBeUndefined();
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    expect(call.keyframes).toEqual([
      { offset: 0, transform: "translate3d(0px, 0px, 0px)" },
      { offset: 1, transform: "translate3d(240px, 0px, 0px)" },
    ]);
    expect(call.options.duration).toBe(segment.durationMs);
    expect(parseLinear(String(call.options.easing))).toHaveLength(24);

    // The untouched default is the documented stop count, not the requested one.
    createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment,
      frame,
    });
    const second = fake.created[1];
    if (second === undefined) throw new Error("the second play never called animate");
    expect(parseLinear(String(second.options.easing))).toHaveLength(DEFAULT_STOPS);
  });

  it("drives the same value as the sampler: at every progress the easing agrees within half a pixel", () => {
    // Four shapes with different curvature, each travelling the same 240 px: the bound is
    // about the sampling, not about one lucky curve. Every one of them ends where its own
    // function ends, which is the contract the driver checks before it hands anything over.
    const cases = [
      { name: "the default spring", segment: springSegment(SPRING, { from: 0, to: TRAVEL, velocity: 0 }) },
      {
        name: "a spring damped near critical",
        segment: springSegment({ type: "spring", stiffness: 500, damping: 27 }, { from: 0, to: TRAVEL, velocity: 0 }),
      },
      // A release velocity of 400 px/s lands 400 * 0.8 * 0.75 s = 240 px away.
      { name: "a released fling", segment: inertiaSegment({ type: "inertia" }, { from: 0, to: 0, velocity: 400 }) },
      { name: "a keyframes list", segment: keyframesSegment(KEYFRAMES, { from: 0, to: TRAVEL, velocity: 0 }) },
    ];
    for (const testCase of cases) {
      expect(worstGap(testCase.segment), testCase.name).toBeLessThanOrEqual(EQUIVALENCE_PX);
    }
  });

  it("needs more stops for a spring that overshoots a quarter of its travel, and says so in pixels", () => {
    // Damping ratio 0.4: the curve turns twice as hard as the default spring, and the crest
    // is a small part of a long duration. The default budget keeps it inside 1% of the travel;
    // 64 stops bring it under half a pixel, which is what a caller that cares passes.
    const stiff = springSegment({ type: "spring", stiffness: 500, damping: 18 }, { from: 0, to: TRAVEL, velocity: 0 });
    expect(worstGap(stiff)).toBeLessThanOrEqual(TRAVEL * 0.01);
    expect(worstGap(stiff, 64)).toBeLessThanOrEqual(EQUIVALENCE_PX);
  });

  it("pins the endpoints and keeps an overshoot outside the 0..1 range rather than flattening it", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment: springSegment(SPRING, { from: 0, to: TRAVEL, velocity: 0 }),
      frame,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    const stops = parseLinear(String(call.options.easing));
    const first = stops[0];
    const last = stops[stops.length - 1];
    expect(first?.value).toBe(0);
    expect(last?.value).toBe(1);
    // The overshoot is in the easing, so the tolerance above is a bound on the sampling and
    // not a bound wide enough to hide the curve.
    expect(stops.some((stop) => stop.value > 1)).toBe(true);
  });

  it("uses the linear keyword when the segment already travels in a straight line", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "opacity",
      from: 0,
      to: 1,
      segment: linearSegment(320, 1),
      frame,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    expect(call.options.easing).toBe("linear");
    expect(call.keyframes).toEqual([
      { offset: 0, opacity: "0" },
      { offset: 1, opacity: "1" },
    ]);
  });

  it("composes the element's static sibling channels into both endpoints, so a scale is not erased", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment: linearSegment(320, TRAVEL),
      frame,
      rest: { scale: 2 },
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    expect(call.keyframes).toEqual([
      { offset: 0, transform: "translate3d(0px, 0px, 0px) scale(2)" },
      { offset: 1, transform: "translate3d(240px, 0px, 0px) scale(2)" },
    ]);
  });

  it("rejects a stop budget below two, which cannot describe a curve", () => {
    const driver = createWaapiDriver({ animate: createFakeAnimations().animate });
    expect(() =>
      driver.play(createElement(), {
        property: "x",
        from: 0,
        to: TRAVEL,
        segment: linearSegment(320, TRAVEL),
        frame: createManualFrameLoop(),
        stops: 1,
      }),
    ).toThrow(RangeError);
  });

  it("refuses a property that is not compositable, with the reason as data", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "background-color",
      from: 0,
      to: 1,
      segment: linearSegment(),
      frame,
    });

    expect(run.kind).toBe("js");
    expect(run.reason).toContain("not compositable");
    expect(fake.created).toHaveLength(0);
    expect(frame.stats.frames).toBe(0);
  });

  it("refuses the transform lane itself and names the channel to use instead", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "transform",
      from: 0,
      to: TRAVEL,
      segment: linearSegment(),
      frame,
    });
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("name the channel");
    expect(fake.created).toHaveLength(0);
  });

  it("refuses a value a derived lane reads in the same pass", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment: linearSegment(320, TRAVEL),
      frame,
      pure: false,
    });
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("pure is false");
    expect(fake.created).toHaveLength(0);
  });

  it("refuses a segment whose own end disagrees with the endpoints, instead of scaling it to the wrong span", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    // An inertia segment ignores `to`: it lands where the release velocity carries it (here
    // 600 px), so passing the intent as `to` would animate a curve 240 px long for a travel
    // of 600.
    const segment = inertiaSegment({ type: "inertia" }, { from: 0, to: TRAVEL, velocity: 1000 });
    expect(segment.at(segment.durationMs).value).toBeGreaterThan(TRAVEL * 1.01);
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment,
      frame,
    });
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("endpoints disagree");
    expect(fake.created).toHaveLength(0);
  });

  it("degrades to the JS path when the platform has no element.animate, and the values match the sampler", async () => {
    const frame = createManualFrameLoop();
    const segment = linearSegment();
    const element = createElement();
    // jsdom 26 implements no Element.animate; if that ever changes this line fails loudly,
    // because the fake above is then no longer standing in for a browser.
    expect("animate" in element).toBe(false);

    const run = createWaapiDriver().play(element, {
      property: "x",
      from: 0,
      to: 160,
      segment,
      frame,
    });
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("no Element.animate");

    frame.advance(96);
    expect(run.value()).toBe(segment.at(96).value);

    frame.advance(320);
    await run.finished;
    expect(run.value()).toBe(160);
  });

  it("demotes to the JS path when element.animate throws, and still samples the segment", () => {
    const frame = createManualFrameLoop();
    const segment = linearSegment();
    const animate: WaapiAnimate = () => {
      throw new TypeError("animate is not a function");
    };
    const run = createWaapiDriver({ animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: 160,
      segment,
      frame,
    });
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("threw");

    frame.advance(96);
    expect(run.value()).toBe(segment.at(96).value);
  });

  it("cancelling mid-flight hands back the value at the cancel frame, with no jump", async () => {
    const frame = createManualFrameLoop();
    const segment = springSegment(SPRING, { from: 0, to: TRAVEL, velocity: 0 });
    expect(segment.durationMs).toBeGreaterThan(96);
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment,
      frame,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");

    // The clock moves and the loop delivers nothing: that is the acceleration working.
    frame.advance(96);
    expect(frame.stats.frames).toBe(0);
    const atCancel = segment.at(96).value;
    run.cancel();

    expect(call.cancels).toBe(1);
    expect(run.value()).toBe(atCancel);
    // A handoff is only a handoff if the browser was showing that number: the easing at the
    // cancel progress is the frozen value within the sampling bound.
    const shown = TRAVEL * easingValueAt(parseLinear(String(call.options.easing)), 96 / segment.durationMs);
    expect(Math.abs(shown - atCancel)).toBeLessThanOrEqual(EQUIVALENCE_PX);

    // Frozen: the caller re-segments from this number, so a later read must not advance.
    frame.advance(200);
    expect(run.value()).toBe(atCancel);
    await run.finished;
  });

  it("demotes for the rest of the segment when the animation is cancelled outside the driver", async () => {
    const frame = createManualFrameLoop();
    const segment = springSegment(SPRING, { from: 0, to: TRAVEL, velocity: 0 });
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment,
      frame,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");

    call.abort();
    await Promise.resolve();
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("outside the driver");

    frame.advance(96);
    expect(run.value()).toBe(segment.at(96).value);
  });

  it("a segment with a duration of 0 completes without calling animate at all", async () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    const segment = tweenSegment({ type: "tween", durationMs: 0 }, { from: 0, to: TRAVEL, velocity: 0 });
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment,
      frame,
    });

    expect(fake.created).toHaveLength(0);
    expect(frame.stats.frames).toBe(0);
    await run.finished;
    expect(run.value()).toBe(TRAVEL);
  });

  it("finished resolves once when the animation completes", async () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment: linearSegment(320, TRAVEL),
      frame,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    const resolutions = vi.fn();
    const tracked = run.finished.then(resolutions);

    call.finish();
    // A late rejection from an already-settled run must not resolve finished a second way.
    call.abort();
    await tracked;

    expect(resolutions).toHaveBeenCalledTimes(1);
    expect(run.kind).toBe("waapi");
    expect(run.value()).toBe(TRAVEL);
  });

  it("finished resolves once when the run is cancelled", async () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment: springSegment(SPRING, { from: 0, to: TRAVEL, velocity: 0 }),
      frame,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    const resolutions = vi.fn();
    const tracked = run.finished.then(resolutions);

    frame.advance(48);
    run.cancel();
    // Idempotent: the second cancel must not cancel the fake twice or resolve again.
    run.cancel();
    await tracked;

    expect(resolutions).toHaveBeenCalledTimes(1);
    expect(call.cancels).toBe(1);
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("cancelled");
  });
});

describe("the reasons and readings a run reports", () => {
  it("refuses endpoints that do not travel, because two equal keyframes show no motion", () => {
    const frame = createManualFrameLoop();
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 24,
      to: 24,
      segment: linearSegment(320, 24),
      frame,
    });

    expect(run.kind).toBe("js");
    expect(run.reason).toContain("from and to are equal");
    // Nothing was started: a refused run leaves the element and the loop alone.
    expect(fake.created).toHaveLength(0);
    expect(frame.stats.frames).toBe(0);
  });

  it("names a thrown value that is not an Error in the demotion reason", () => {
    const frame = createManualFrameLoop();
    // A polyfill or an injected script can throw anything; the reason still has to say what,
    // which is why the driver reads String(error) rather than assuming an Error's message.
    const animate: WaapiAnimate = () => {
      throw "the GPU process was lost";
    };
    const run = createWaapiDriver({ animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: 160,
      segment: linearSegment(),
      frame,
    });

    expect(run.kind).toBe("js");
    expect(run.reason).toContain("the GPU process was lost");
    expect(run.reason).toContain("element.animate threw");
  });

  it("a JS-path run reports the closed form before it has sampled a frame", () => {
    const frame = createManualFrameLoop();
    const segment = linearSegment();
    const run = createWaapiDriver().play(createElement(), {
      property: "x",
      from: 0,
      to: 160,
      segment,
      frame,
    });
    expect(run.kind).toBe("js");

    // No frame has run, so there is no sampled value yet: the run answers from the function at
    // the frame it started on, which is where the caller's own continuation begins.
    expect(run.value()).toBe(segment.at(0).value);
    frame.advance(32);
    // Once a frame has run, the reported value is the one that frame produced.
    expect(run.value()).toBe(segment.at(32).value);
  });

  it("a handoff the browser completes after the caller took the lane back does not move the value", async () => {
    const frame = createManualFrameLoop();
    const segment = linearSegment(320, TRAVEL);
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(createElement(), {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment,
      frame,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");

    frame.advance(96);
    const atCancel = segment.at(96).value;
    // The animation completes, so its finished handler is queued rather than run — and the
    // caller takes the lane back before that microtask is delivered. Settling is final: the
    // completion must not overwrite the value the caller is already re-segmenting from.
    call.finish();
    run.cancel();
    expect(run.value()).toBe(atCancel);

    await Promise.resolve();
    expect(run.value()).toBe(atCancel);
    await run.finished;
  });

  it("reads element.animate off the element per play, through the element as receiver", () => {
    const frame = createManualFrameLoop();
    const element = createElement();
    const fake = createFakeAnimations();
    let receiver: unknown;
    Object.assign(element, {
      animate: function (
        this: Element,
        keyframes: Keyframe[],
        options: KeyframeAnimationOptions,
      ): WaapiAnimation {
        receiver = this;
        return fake.animate(element, keyframes, options);
      },
    });

    // A driver created with no animate option must use the platform's own method, called through
    // the element: a stored function loses its receiver, and a method captured once belongs to
    // the document that created it.
    const run = createWaapiDriver().play(element, {
      property: "x",
      from: 0,
      to: TRAVEL,
      segment: linearSegment(320, TRAVEL),
      frame,
    });

    expect(receiver).toBe(element);
    expect(run.kind).toBe("waapi");
    expect(fake.created).toHaveLength(1);
    run.cancel();
  });
});

describe("lane ownership", () => {
  it("claims the lane while the browser owns it, and adopts the run's value when it completes", async () => {
    const loop = createManualFrameLoop();
    const element = createElement();
    const lane = createLane(element, loop);
    loop.advance(16);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");

    // The host moves its state and hands the travel to the browser in the same turn: the claim
    // is taken before the track gets a frame to start its own segment to 100.
    lane.to(100);
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(element, {
      property: "x",
      from: 0,
      to: 100,
      segment: linearSegment(320, 100),
      frame: loop,
      stage: lane.stage,
    });
    expect(run.kind).toBe("waapi");
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");

    // The stage's own tween would have written by now; the claim is what keeps it out.
    loop.advance(64);
    expect(lane.track.value()).toBe(0);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");

    call.finish();
    await run.finished;
    // Completing releases the forwards fill — otherwise the browser keeps outranking the inline
    // transform the stage is about to write — and the value the screen reached becomes the
    // track's history.
    expect(call.cancels).toBe(1);
    loop.advance(16);
    expect(lane.track.value()).toBe(100);
    expect(element.style.transform).toBe("translate3d(100px, 0px, 0px)");
  });

  it("sends the next state change from the adopted value, seen mid-frame rather than only at the end", async () => {
    const loop = createManualFrameLoop();
    const element = createElement();
    const lane = createLane(element, loop);
    loop.advance(16);

    lane.to(100);
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(element, {
      property: "x",
      from: 0,
      to: 100,
      segment: linearSegment(320, 100),
      frame: loop,
      stage: lane.stage,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    call.finish();
    await run.finished;
    loop.advance(16);
    expect(lane.track.value()).toBe(100);

    // 16 ms into a 100 ms linear tween from 100 to 200 is 116. A stage that had not adopted
    // would be travelling from 0 and would write 16 here.
    lane.to(200);
    loop.advance(16);
    expect(lane.track.value()).toBe(100);
    loop.advance(16);
    expect(lane.track.value()).toBeCloseTo(116, 6);
    expect(element.style.transform).toBe("translate3d(116px, 0px, 0px)");
  });

  it("hands the lane back at the cancel frame, so the caller re-segments from the screen", () => {
    const loop = createManualFrameLoop();
    const element = createElement();
    const lane = createLane(element, loop);
    loop.advance(16);
    lane.to(100);
    const segment = linearSegment(320, 100);
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(element, {
      property: "x",
      from: 0,
      to: 100,
      segment,
      frame: loop,
      stage: lane.stage,
    });

    // Time moves and the loop delivers nothing: the acceleration working. The cancel frame is
    // the value on screen, and the stage must continue from it rather than from 0.
    loop.advance(96);
    const atCancel = segment.at(96).value;
    expect(atCancel).toBeCloseTo(30, 6);
    run.cancel();
    expect(run.value()).toBe(atCancel);
    expect(lane.track.value()).toBeCloseTo(atCancel, 6);

    loop.advance(16);
    expect(lane.track.value()).toBeCloseTo(atCancel, 6);
    expect(element.style.transform).toBe("translate3d(30px, 0px, 0px)");
    run.cancel();
    expect(lane.track.value()).toBeCloseTo(atCancel, 6);
  });

  it("hands the lane back when the animation is aborted outside the driver, instead of demoting to a second writer", async () => {
    const loop = createManualFrameLoop();
    const element = createElement();
    const lane = createLane(element, loop);
    loop.advance(16);
    lane.to(100);
    const segment = linearSegment(320, 100);
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(element, {
      property: "x",
      from: 0,
      to: 100,
      segment,
      frame: loop,
      stage: lane.stage,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");

    loop.advance(96);
    call.abort();
    await Promise.resolve();
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("outside the driver");
    expect(run.reason).toContain("stage");
    // The stage is the only writer now: it resumes from the value the screen shows, which is
    // where a demoted sampler would have been the second writer this seam exists to delete.
    expect(run.value()).toBeCloseTo(segment.at(96).value, 6);
    expect(lane.track.value()).toBeCloseTo(segment.at(96).value, 6);
    loop.advance(16);
    expect(element.style.transform).toBe("translate3d(30px, 0px, 0px)");
  });

  it("without a stage is exactly what it was: no claim, no fill release, no adoption", async () => {
    const loop = createManualFrameLoop();
    const element = createElement();
    const lane = createLane(element, loop);
    loop.advance(16);

    // The stage's own tween keeps running while a run without a stage is in flight: the driver
    // cannot claim a lane it was never told about.
    lane.to(100);
    const fake = createFakeAnimations();
    const run = createWaapiDriver({ animate: fake.animate }).play(element, {
      property: "x",
      from: 0,
      to: 100,
      segment: linearSegment(320, 100),
      frame: loop,
    });
    const call = fake.created[0];
    if (call === undefined) throw new Error("the driver never called animate");
    loop.advance(32);
    expect(lane.track.value()).toBeCloseTo(16, 6);

    call.finish();
    await run.finished;
    // Completion does not cancel the animation's fill when nobody owns the lane: releasing it is
    // the caller's job, exactly as before this seam existed.
    expect(call.cancels).toBe(0);
    expect(lane.track.value()).toBeCloseTo(16, 6);
    run.cancel();
    expect(call.cancels).toBe(1);
  });

  it("releases a lane claimed for an animation the platform then refuses to start", () => {
    const loop = createManualFrameLoop();
    const element = createElement();
    const lane = createLane(element, loop);
    loop.advance(16);

    // The claim is taken before element.animate() is called (there must be no window in which
    // both are writers), so a throw has to put it back — otherwise the stage would be locked
    // out of a lane nothing owns and a host's next state change would go nowhere.
    lane.to(100);
    const animate: WaapiAnimate = () => {
      throw new TypeError("animate is not a function");
    };
    const run = createWaapiDriver({ animate }).play(element, {
      property: "x",
      from: 0,
      to: 100,
      segment: linearSegment(320, 100),
      frame: loop,
      stage: lane.stage,
    });
    expect(run.kind).toBe("js");
    expect(run.reason).toContain("threw");

    loop.advance(32);
    expect(lane.track.value()).toBeCloseTo(16, 6);
  });

  it("a refused run given a stage neither claims the lane nor adopts a value", () => {
    const loop = createManualFrameLoop();
    const element = createElement();
    const lane = createLane(element, loop);
    loop.advance(16);
    lane.to(100);

    const run = createWaapiDriver({ animate: createFakeAnimations().animate }).play(element, {
      property: "background-color",
      from: 0,
      to: 1,
      segment: linearSegment(320, 1),
      frame: loop,
      stage: lane.stage,
    });
    expect(run.kind).toBe("js");
    // The caller's own track was the writer all along, so the refusal path is untouched.
    loop.advance(32);
    expect(lane.track.value()).toBeCloseTo(16, 6);
  });
});
