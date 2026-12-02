// Conformance suite for @bevelo/motion.
//
// Any implementation of the motion API is swappable for this one when it passes these
// tests. Each test pins a
// documented contract line; where the behaviour is legitimately open (overshoot),
// the test asserts what the package documents, quoted, and no internal number.
import { describe, expect, it } from "vite-plus/test";
import type {
  AnimateOptions, Animation, Easing, ManualScheduler, Presence, PresenceOptions, PresenceRunner,
  SpringConfig, SpringSolution,
} from "../src/index";
// The members this suite uses, named structurally, so an adapter can satisfy it.
interface MotionApi {
  readonly linear: Easing;
  readonly easeIn: Easing;
  readonly easeOut: Easing;
  readonly easeInOut: Easing;
  readonly easeOutCubic: Easing;
  readonly easeInOutCubic: Easing;
  readonly easeOutQuint: Easing;
  readonly easeOutExpo: Easing;
  readonly easeOutBack: Easing;
  readonly cubicBezier: (x1: number, y1: number, x2: number, y2: number) => Easing;
  readonly springEasing: (config?: SpringConfig) => Easing;
  readonly solveSpring: (config?: SpringConfig) => SpringSolution;
  readonly animate: (options: AnimateOptions) => Animation;
  readonly createPresence: (open: boolean, options?: PresenceOptions) => Presence;
  readonly createManualScheduler: () => ManualScheduler;
}

export function runMotionConformance(api: MotionApi): void {
  // Every named curve, plus a cubic-bezier and a spring easing: the whole family.
  const easings: ReadonlyArray<readonly [string, Easing]> = [
    ["linear", api.linear], ["easeIn", api.easeIn], ["easeOut", api.easeOut],
    ["easeInOut", api.easeInOut], ["easeOutCubic", api.easeOutCubic],
    ["easeInOutCubic", api.easeInOutCubic], ["easeOutQuint", api.easeOutQuint],
    ["easeOutExpo", api.easeOutExpo], ["easeOutBack", api.easeOutBack],
    ["springEasing", api.springEasing()], ["cubicBezier", api.cubicBezier(0.42, 0, 0.58, 1)],
  ];
  describe("motion: easing endpoints", () => {
    // "The endpoints are exact ... an animation that finishes on progress 1 lands on
    // the target rather than 1 - 1e-9" — asserted with toBe, not toBeCloseTo.
    it("maps progress 0 and 1 to exactly the endpoints", () => {
      for (const [name, easing] of easings) {
        expect(easing(0), name).toBe(0);
        expect(easing(1), name).toBe(1);
      }
    });
    // easeOutBack documents "Deliberately not monotone: the overshoot is the point",
    // so non-monotonicity is contract here, not a defect.
    it("overshoots where the package documents an overshoot", () => {
      const samples = Array.from({ length: 101 }, (_, index) => api.easeOutBack(index / 100));
      expect(Math.max(...samples)).toBeGreaterThan(1);
      expect(samples.some((value, index) => index > 0 && value < (samples[index - 1] ?? 0))).toBe(true);
    });
  });
  describe("motion: springs", () => {
    // "A spring has a finite settling time and approaches the target monotonically
    // (before any documented overshoot)": critically damped and overdamped springs
    // have no overshoot, so the whole flight is monotone.
    it("settles finitely and monotonically when not underdamped", () => {
      const configs: readonly SpringConfig[] = [
        { stiffness: 100, damping: 20, mass: 1 },
        { stiffness: 100, damping: 40, mass: 1 },
      ];
      for (const config of configs) {
        const spring = api.solveSpring({ ...config, from: 0, to: 1 });
        const duration = spring.duration();
        expect(Number.isFinite(duration)).toBe(true);
        expect(duration).toBeGreaterThan(0);
        let previous = spring.at(0);
        for (let step = 1; step <= 200; step += 1) {
          const value = spring.at((step / 200) * duration);
          expect(value).toBeGreaterThanOrEqual(previous);
          expect(value).toBeLessThanOrEqual(1 + 1e-9);
          previous = value;
        }
        expect(Math.abs(spring.at(duration) - 1)).toBeLessThanOrEqual(0.001 + 1e-9);
      }
    });
    // Underdamped springs pass the target: the module documents "more overshoot at
    // equal damping" as a property of lower damping, so monotonicity only holds up
    // to the first crossing; the settling time is still finite.
    it("passes the target before settling when underdamped, as documented", () => {
      const spring = api.solveSpring({ stiffness: 170, damping: 5, mass: 1, from: 0, to: 1 });
      const duration = spring.duration();
      expect(Number.isFinite(duration)).toBe(true);
      const values = Array.from({ length: 400 }, (_, index) => spring.at((index / 400) * duration));
      expect(Math.max(...values)).toBeGreaterThan(1);
      const crossing = values.findIndex((value) => value >= 1);
      expect(crossing).toBeGreaterThan(0);
      for (let index = 1; index <= crossing; index += 1) {
        expect(values[index]).toBeGreaterThanOrEqual(values[index - 1]!);
      }
      expect(Math.abs(spring.at(duration) - 1)).toBeLessThanOrEqual(0.001 + 1e-9);
    });
  });
  describe("motion: animate", () => {
    // "The last frame always reports exactly the target and progress 1" and progress
    // only moves forward; the motion completes and resolves finished.
    it("emits increasing progress, ends exactly on the target and completes", async () => {
      const scheduler = api.createManualScheduler();
      const progress: number[] = [];
      const values: number[] = [];
      let completed = 0;
      const animation = api.animate({
        from: 0, to: 100, easing: api.easeOutCubic, durationMs: 320,
        driver: { scheduler, reducedMotion: () => false },
        onUpdate: (value, fraction) => {
          // This motion's endpoints are numbers; the union is animate()'s
          // widened callback for text endpoints.
          if (typeof value !== "number") return;
          progress.push(fraction);
          values.push(value);
        },
        onComplete: () => { completed += 1; },
      });
      scheduler.advance(320);
      expect(completed).toBe(1);
      expect(animation.done).toBe(true);
      expect(progress.length).toBeGreaterThan(1);
      expect(progress.at(-1)).toBe(1);
      expect(values.at(-1)).toBe(100);
      for (let index = 1; index < progress.length; index += 1) {
        expect(progress[index]).toBeGreaterThan(progress[index - 1]!);
        expect(values[index]).toBeGreaterThanOrEqual(values[index - 1]!);
      }
      await animation.finished;
    });
  });
  describe("motion: presence", () => {
    // "presence keeps the element mounted while exiting": it unmounts only when the exit run settles.
    it("stays mounted until the exit run settles", async () => {
      let finishExit: () => void = () => {};
      const runner: PresenceRunner = (_el, phase) =>
        phase === "entering" ? Promise.resolve() : new Promise<void>((resolve) => (finishExit = resolve));
      const presence = api.createPresence(false, { runner });
      expect(presence.get()).toEqual({ mounted: false, state: "closed" });
      presence.setOpen(true);
      expect(presence.get()).toEqual({ mounted: true, state: "entering" });
      presence.attach({ setAttribute() {} } as unknown as Element);
      await Promise.resolve();
      await Promise.resolve();
      expect(presence.get().state).toBe("open");
      presence.setOpen(false);
      expect(presence.get()).toEqual({ mounted: true, state: "exiting" });
      await Promise.resolve();
      expect(presence.get().mounted).toBe(true);
      finishExit();
      await Promise.resolve();
      await Promise.resolve();
      expect(presence.get()).toEqual({ mounted: false, state: "closed" });
    });
  });
}