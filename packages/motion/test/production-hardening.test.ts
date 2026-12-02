// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import { animate } from "../src/animate";
import { linear } from "../src/easing";
import { layoutAnimation } from "../src/layout";
import { createGestureState } from "../src/live/gesture";
import { createScene } from "../src/live/scene";
import { createStage } from "../src/live/stage";
import { createSvgStage } from "../src/live/svg";
import { createTrack } from "../src/live/track";
import { createValueTrack } from "../src/live/bundle";
import { animateView } from "../src/live/view";
import { createStyleWriter } from "../src/live/writer";
import { delaySegment, repeatSegment } from "../src/pure/decorators";
import { decomposePair } from "../src/pure/decompose";
import { inertiaSegment, keyframesSegment, springSegment, tweenSegment } from "../src/pure/segment";
import { parseValue } from "../src/pure/values";
import { createManualScheduler, solveSpring, springFromDuration } from "../src/index";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("motion production hardening", () => {
  it("memoizes springFromDuration, rejects infinite epsilon, and catches stiff false settles", () => {
    const a = springFromDuration(400, 0.25);
    const b = springFromDuration(400, 0.25);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);

    const spring = solveSpring({ stiffness: 500, damping: 12, from: 0, to: 100 });
    expect(() => spring.duration(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    const settledAt = spring.duration(0.5);
    expect(Math.abs(spring.at(settledAt) - 100)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(spring.velocityAt(settledAt))).toBeLessThanOrEqual(0.5);
  });

  it("handles policy.velocity, NaN durations, boundary slopes, and inertia wall bounces", () => {
    const pushed = springSegment({ type: "spring", stiffness: 200, damping: 20, velocity: 500 }, { from: 0, to: 0, velocity: 0 });
    expect(pushed.at(30).value).toBeGreaterThan(0);

    const withRest = springSegment({ type: "spring", stiffness: 200, damping: 20, restDistance: 1 }, { from: 100, to: 100, velocity: 500 });
    expect(withRest.durationMs).toBeGreaterThan(0);

    expect(tweenSegment({ type: "tween", durationMs: Number.NaN }, { from: 0, to: 100, velocity: 0 }).durationMs).toBe(0);
    expect(keyframesSegment({ type: "keyframes", values: [0, 100], durationMs: Number.NaN }, { from: 0, to: 100, velocity: 0 }).durationMs).toBe(0);
    expect(delaySegment(tweenSegment({ type: "tween", durationMs: 100 }, { from: 0, to: 10, velocity: 0 }), Number.NaN).durationMs).toBe(100);
    expect(repeatSegment(tweenSegment({ type: "tween", durationMs: 100 }, { from: 0, to: 10, velocity: 0 }), { count: 1, gapMs: Number.NaN }).durationMs).toBe(200);

    const fast = tweenSegment({ type: "tween", durationMs: 1, ease: "easeOut" }, { from: 0, to: 100, velocity: 0 });
    expect(Number.isFinite(fast.at(0).velocity)).toBe(true);
    expect(fast.at(0).velocity).toBeGreaterThan(0);

    const bounded = inertiaSegment({ type: "inertia", min: 0, max: 100, timeConstant: 2000 }, { from: 95, to: 95, velocity: 500 });
    expect(bounded.durationMs).toBeLessThan(3500);
  });

  it("parses transparent as rgba and rejects mismatched complex templates", () => {
    expect(parseValue("transparent")).toEqual({ kind: "color", r: 0, g: 0, b: 0, a: 0 });
    const plan = decomposePair(parseValue("blur(4px)"), parseValue("brightness(2)"));
    expect(plan.kind).toBe("jump");
  });

  it("lands cleanly within custom restDistance and honors reducedMotion on keyframes/ValueTrack", () => {
    let target = 0;
    const track = createTrack(
      { name: "x", intent: () => target, policy: { type: "spring", stiffness: 200, damping: 20, restDistance: 0.5 } },
      { reducedMotion: () => false },
    );
    target = 100;
    track.sample(0);
    track.sample(5000);
    expect(track.settled).toBe(true);
    expect(track.value()).toBe(100);

    let step = 0;
    const kfTrack = createTrack(
      { name: "x", intent: () => 0, keyframes: () => (step === 1 ? { type: "keyframes", values: [0, 50, 100], durationMs: 300 } : undefined) },
      { reducedMotion: () => true },
    );
    step = 1;
    expect(kfTrack.sample(0)).toBe(false);

    // ValueTrack preserves sequence position and color velocity, and honors reducedMotion for transforms.
    let color = "rgb(0, 0, 0)";
    const vt = createValueTrack(
      { name: "color", role: "color", intent: () => color, policy: { type: "tween", durationMs: 200, ease: "linear" } },
      { reducedMotion: () => false },
    );
    color = "rgb(255, 0, 0)";
    vt.sample(0);
    vt.sample(50);
    color = "rgb(0, 255, 0)";
    vt.sample(66);
    expect(vt.settled).toBe(false);

    let xVal = "0%";
    const transformVt = createValueTrack(
      { name: "x", intent: () => xVal, policy: { type: "tween", durationMs: 200 } },
      { reducedMotion: () => true },
    );
    xVal = "50%";
    expect(transformVt.sample(0)).toBe(false);
    expect(transformVt.value()).toBe("50%");
  });

  it("retires will-change on stage.jump, filters non-composited hints, and wires svg request/derived guards", () => {
    const el = document.createElement("div");
    const writer = createStyleWriter(el);
    writer.set("width", "100px");
    writer.flush();
    expect(el.style.willChange).toBe("");

    const loop = createManualFrameLoop();
    const stage = createStage(el, { frame: loop, reducedMotion: () => false });
    stage.track({ name: "x", intent: () => 0 });
    stage.jump("x", 40);
    expect(el.style.willChange).toBe("transform");
    loop.advance(16);
    expect(el.style.willChange).toBe("");
    stage.dispose();

    const svgNS = "http://www.w3.org/2000/svg";
    const circle = document.createElementNS(svgNS, "circle");
    const svgStage = createSvgStage(circle, { frame: loop });
    const vt = svgStage.valueTrack({ name: "fill", intent: () => "#000" });
    void vt;
    expect(() => svgStage.derived("fill", [], () => 1)).toThrow(/already registered/);
    const cx = svgStage.track({ name: "cx", intent: () => 0 });
    cx.launch({ to: 50 });
    loop.advance(32);
    expect(cx.value()).not.toBe(0);
    svgStage.dispose();
  });

  it("clears transform-origin and compensates nested scene translations", async () => {
    const loop = createManualFrameLoop();
    const scene = createScene({ frame: loop, policy: { type: "tween", durationMs: 100, ease: "linear" }, reducedMotion: () => false });
    const outer = document.createElement("div");
    const mid = document.createElement("div");
    const inner = document.createElement("div");
    outer.append(mid);
    mid.append(inner);
    document.body.append(outer);

    let outerBox = { x: 0, y: 0, width: 100, height: 100 };
    let midBox = { x: 0, y: 0, width: 100, height: 100 };
    let innerBox = { x: 10, y: 10, width: 20, height: 20 };
    const stubRect = (el: Element, get: () => { x: number; y: number; width: number; height: number }) => {
      Object.defineProperty(el, "getBoundingClientRect", {
        configurable: true,
        value: () => {
          const r = get();
          return { ...r, left: r.x, top: r.y, right: r.x + r.width, bottom: r.y + r.height };
        },
      });
    };
    stubRect(outer, () => outerBox);
    stubRect(mid, () => midBox);
    stubRect(inner, () => innerBox);

    scene.register("outer", outer, { mode: "size" });
    scene.register("mid", mid, { mode: "size" });
    scene.register("inner", inner, { mode: "position" });

    const done = scene.commit(() => {
      outerBox = { x: 20, y: 0, width: 200, height: 200 };
      midBox = { x: 20, y: 0, width: 200, height: 200 };
      innerBox = { x: 40, y: 20, width: 20, height: 20 };
    });

    // Mid's translation was compensated relative to outer, so it only scales; inner counter-scales outer.
    expect(mid.style.transform).not.toContain("translate3d(-20px");
    expect(inner.style.transform).toContain("scale(2, 2)");

    loop.advance(200);
    await done;
    expect(outer.style.transformOrigin).toBe("");
    scene.dispose();
  });

  it("guards animate negative dt, view unhandled rejection + non-view pseudos, interruptible layout, and gesture event retention", async () => {
    const scheduler = createManualScheduler();
    const values: number[] = [];
    const anim = animate({
      from: 0,
      to: 100,
      durationMs: 100,
      easing: linear,
      driver: { scheduler: { ...scheduler, now: () => 50 }, reducedMotion: () => false },
      onUpdate: (v) => values.push(v),
    });
    scheduler.advance(10); // timestamp < startedAt -> clamped to dt >= 0
    expect(values[0]).toBe(0);
    anim.stop();

    const otherPseudo = { effect: { pseudoElement: "::before", updateTiming: vi.fn() } };
    (document as unknown as { startViewTransition?: unknown }).startViewTransition = () => ({
      finished: Promise.resolve(),
      ready: Promise.reject(new Error("aborted")),
      updateCallbackDone: Promise.resolve(),
      skipTransition: vi.fn(),
    });
    (document as unknown as { getAnimations?: unknown }).getAnimations = () => [otherPseudo];
    const view = animateView(() => {}, { duration: 400 });
    await view.finished;
    expect(otherPseudo.effect.updateTiming).not.toHaveBeenCalled();

    // Preserve pre-existing inline transform in layoutAnimation.
    const box = document.createElement("div");
    box.style.transform = "rotate(10deg)";
    let x = 0;
    Object.defineProperty(box, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x, y: 0, width: 50, height: 50, left: x, top: 0, right: x + 50, bottom: 50 }),
    });
    const done = layoutAnimation([box], () => { x = 100; }, { driver: { scheduler, reducedMotion: () => false }, durationMs: 100 });
    scheduler.advance(150);
    await done;
    expect(box.style.transform).toBe("rotate(10deg)");

    const gesture = createGestureState();
    const btn = document.createElement("button");
    document.body.append(btn);
    gesture.attach(btn);
    gesture.dispose();
    expect(gesture.hovered).toBe(false);
  });
});
