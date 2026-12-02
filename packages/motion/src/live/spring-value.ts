// One number on a spring, driven by the runtime frame loop. The value at a frame is the
// closed-form solution sampled at that frame's time, so the motion does not depend on
// the frame rate. A retarget solves a new spring from the current value and velocity,
// which is what keeps a reversed motion continuous.
//
// @experimental — may change in any minor release.

import { getDocumentRuntime } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";
import { solveSpring } from "../spring";
import type { SpringConfig, SpringSolution } from "../spring";
import type { PresenceRunner } from "./presence";

/** A number that springs to its targets. */
export interface SpringValue {
  /** The value as of the last sampled frame, or the last `jump`. */
  readonly value: number;
  /** The rate of change as of the last sampled frame, in value units per second. */
  readonly velocity: number;
  /**
   * Springs to `target` from the current value and velocity. Resolves true once at rest on
   * `target`, false when a later `to`, `jump` or `stop` takes over first.
   */
  to(target: number, spring?: SpringConfig): Promise<boolean>;
  /** Sets the value with no motion; `onUpdate` sees it in the next write pass. */
  jump(value: number): void;
  /** Halts where the value is now. */
  stop(): void;
}

/** What {@link createSpringValue} needs. */
export interface SpringValueOptions {
  /** Called in the write pass of each frame that changed the value. */
  onUpdate(value: number): void;
  /** The spring every `to` uses unless the call passes its own. Endpoints and velocity are ignored. */
  readonly spring?: SpringConfig | undefined;
  /** The loop to run on. Defaults to the document runtime's frame. */
  readonly frame?: FrameLoop | undefined;
}

interface Run {
  readonly solution: SpringSolution;
  readonly target: number;
  readonly duration: number;
  readonly resolve: (atRest: boolean) => void;
  /** Frame time the solution starts at: the last sample on a retarget, else the first compute pass after `to`. */
  start: number | null;
}

/** Samples the analytic solveSpring in the compute pass; onUpdate runs in the write pass. Retarget keeps velocity. */
export function createSpringValue(initial: number, options: SpringValueOptions): SpringValue {
  const frame = options.frame ?? getDocumentRuntime().frame;
  let value = initial;
  let velocity = 0;
  let run: Run | null = null;
  let dirty = false;
  let jobs: (() => void) | null = null;
  /** Frame time of the last sample while moving; a retarget starts from it so no frame is held. */
  let lastSample: number | null = null;

  function compute(now: number): void {
    if (run === null) return;
    lastSample = now;
    if (run.start === null) run.start = now;
    const seconds = (now - run.start) / 1000;
    dirty = true;
    if (seconds >= run.duration) {
      value = run.target;
      velocity = 0;
      const finished = run;
      run = null;
      finished.resolve(true);
      return;
    }
    value = run.solution.at(seconds);
    velocity = run.solution.velocityAt(seconds);
  }

  function write(): void {
    if (dirty) {
      dirty = false;
      options.onUpdate(value);
    }
    if (run === null) sleep();
  }

  /** Registers the frame jobs and holds the loop awake while there is work. */
  function wake(): void {
    if (jobs !== null) return;
    const release = frame.keepAlive();
    const offCompute = frame.job({ kind: "compute", run: compute, name: "spring-value" });
    const offWrite = frame.job({ kind: "write", run: write, name: "spring-value" });
    jobs = () => {
      release();
      offCompute();
      offWrite();
    };
  }

  function sleep(): void {
    jobs?.();
    jobs = null;
  }

  function interrupt(): void {
    const previous = run;
    run = null;
    previous?.resolve(false);
  }

  return {
    get value() {
      return value;
    },
    get velocity() {
      return velocity;
    },
    to(target: number, spring?: SpringConfig): Promise<boolean> {
      const moving = run !== null && run.start !== null;
      interrupt();
      if (target === value && velocity === 0) return Promise.resolve(true);
      const config = spring ?? options.spring ?? {};
      const solution = solveSpring({ ...config, from: value, to: target, velocity });
      // The tolerance scales with the travel, so a pixel move and a 0..1 progress settle alike.
      const epsilon = Math.max(1e-4, Math.abs(target - value) * 1e-3);
      return new Promise<boolean>((resolve) => {
        run = { solution, target, duration: solution.duration(epsilon), resolve, start: moving ? lastSample : null };
        wake();
      });
    },
    jump(next: number): void {
      interrupt();
      value = next;
      velocity = 0;
      dirty = true;
      wake();
    },
    stop(): void {
      interrupt();
      velocity = 0;
    },
  };
}

/** What {@link springRunner} needs. */
export interface SpringRunnerOptions {
  /** Writes a progress value onto the element, in the write pass. 0 is closed, 1 is open. */
  write(el: Element, progress: number): void;
  /** The spring both phases use. */
  readonly spring?: SpringConfig | undefined;
  /** The loop to run on. Defaults to the element's document runtime frame. */
  readonly frame?: FrameLoop | undefined;
}

/** progress 0 -> 1 on enter, 1 -> 0 on exit, through `write`. Reduced motion: jumps. */
export function springRunner(options: SpringRunnerOptions): PresenceRunner {
  // One spring per element, so a reopen mid-exit retargets the moving spring and keeps its velocity.
  const springs = new WeakMap<Element, SpringValue>();
  return (el, phase, signal) => {
    const target = phase === "entering" ? 1 : 0;
    const runtime = getDocumentRuntime(el.ownerDocument);
    let spring = springs.get(el);
    if (spring === undefined) {
      spring = createSpringValue(1 - target, {
        onUpdate: (progress) => options.write(el, progress),
        spring: options.spring,
        frame: options.frame ?? runtime.frame,
      });
      springs.set(el, spring);
    }
    if (runtime.env.reducedMotion()) {
      spring.jump(target);
      return Promise.resolve();
    }
    const running = spring.to(target);
    return new Promise<void>((resolve) => {
      // An aborted run hands the spring to the next run, which retargets it.
      signal.addEventListener("abort", () => resolve(), { once: true });
      void running.then(() => resolve());
    });
  };
}
