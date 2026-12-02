// useAnimate: the imperative animation scope — `(element, keyframes, options?)`
// with a playback handle, plus the keyframe drivers it runs on. Split out of
// compat.tsx.
//
// This is the DOM-write path, not a stage: each call decomposes its keyframes
// into per-property frame lists and tweens them on the compat frame loop,
// writing style directly. Stage tracks are for declarative motion.* props;
// this is for code that already holds an element.
//
// @stable — follows semver.

import { useRef } from "react";
import {
  DEFAULT_TWEEN_MS,
  animate as animateNumber,
  cubicBezier,
  easeOut,
  easeOutCubic,
  easeIn,
  easeInOut,
  linear,
  keyframesSegment,
  mixValue,
  parseValue,
} from "@bevelo/motion";
import type { AnimateOptions, Animation, Easing } from "@bevelo/motion";
import type { MotionValueFacade } from "./compat-facades";
import { createBrowserDriver, refuse } from "./compat-internal";

// ---------------------------------------------------------------------------
// useAnimate: imperative animation with playback
// ---------------------------------------------------------------------------

/**
 * A running animation, as the host holds it.
 *
 * The reference's `useAnimate` returns a playback handle with `play`, `pause`, `stop`,
 * `time`, `speed` and `then`. What exists here is the half that means something without a
 * value graph: the animation travels from its current painted value to the target under
 * the engine's own segment, and the handle can stop it, jump to the end, or report when it
 * settled. `play()` after `pause()` restarts the remaining travel, and `speed` retimes it —
 * both are the same segment re-issued from where the screen is, which is what the engine
 * does for any interruption.
 */
export interface AnimatePlayback {
  /** Resolves when the travel lands, or at once when it is stopped. */
  then(resolve: () => void): void;
  /** Stop where it is and let it settle there. */
  stop(): void;
  /** Stop and jump to the target. */
  finish(): void;
  /** Nothing travels: there is no queued work to resume, so this is a no-op that reads true. */
  readonly paused: boolean;
  /** Current position and total duration in seconds. */
  time: number;
  readonly duration: number;
  speed: number;
  pause(): void;
  play(): void;
  reverse(): void;
}

/**
 * The animate function a `useAnimate` scope hands out: `(element, keyframes, options?)`.
 *
 * `keyframes` is the reference's shape — `{ opacity: [0, 1] }` — and every stop is a number
 * or CSS text ("#fff", "10px 4px"). Text stops travel through mixValue per segment: stops
 * that share a lane shape interpolate, stops that do not land on the next keyframe exactly,
 * which is the same rule the value tracks keep. A value that is neither number nor text
 * throws, because a silent no-op is the failure this whole module refuses.
 */
export interface CompatAnimateOptions {
  readonly duration?: number;
  readonly ease?: Easing | readonly [number, number, number, number] | "linear" | "easeIn" | "easeOut" | "easeInOut";
}

function compatEase(ease: CompatAnimateOptions["ease"]): Easing {
  if (typeof ease === "function") return ease;
  if (ease === "linear") return linear;
  if (ease === "easeIn") return easeIn;
  if (ease === "easeInOut") return easeInOut;
  if (ease === "easeOut") return easeOut;
  if (ease === undefined) return easeOutCubic;
  return cubicBezier(ease[0], ease[1], ease[2], ease[3]);
}

export type ScopedAnimate = (
  element: Element | null,
  keyframes: Readonly<Record<string, number | string | readonly (number | string)[]>>,
  options?: CompatAnimateOptions,
) => AnimatePlayback;

/**
 * An imperative animation scope, for a host that animates on an event rather than on a prop.
 *
 * The scope ref is accepted and unused: the engine writes to the element the host names, so
 * there is nothing to scope. `animate` returns a handle whose `then` resolves when the last
 * property lands, which is how a host sequences two calls.
 */
function noPlayback(): AnimatePlayback {
  return {
    then: (resolve) => resolve(),
    stop: () => undefined,
    finish: () => undefined,
    paused: true,
    time: 0,
    duration: 0,
    speed: 1,
    pause: () => undefined,
    play: () => undefined,
    reverse: () => undefined,
  };
}

function isFacadeAnimationTarget(value: unknown): value is MotionValueFacade<number | string> {
  if (typeof value !== "object" || value === null) return false;
  return "get" in value && typeof value.get === "function" && "set" in value && typeof value.set === "function" && "on" in value && typeof value.on === "function";
}

export function animate(options: AnimateOptions): Animation;
export function animate(from: number | string, to: number | string, options?: CompatAnimateOptions): Animation;
export function animate(value: MotionValueFacade<number>, to: number, options?: CompatAnimateOptions): Animation;
export function animate(value: MotionValueFacade<string>, to: string, options?: CompatAnimateOptions): Animation;
export function animate(
  element: Element | null,
  keyframes: Readonly<Record<string, number | string | readonly (number | string)[]>>,
  options?: CompatAnimateOptions,
): AnimatePlayback;
export function animate(
  first: Element | null | AnimateOptions | number | string | MotionValueFacade<number | string>,
  second?: number | string | Readonly<Record<string, number | string | readonly (number | string)[]>>,
  third?: CompatAnimateOptions,
): Animation | AnimatePlayback {
  if (second === undefined && first !== null && typeof first === "object" && "from" in first) return animateNumber(first as AnimateOptions);
  const options = third;
  if (typeof first === "number" || typeof first === "string" || isFacadeAnimationTarget(first)) {
    if (typeof second !== "number" && typeof second !== "string") return refuse("animate needs a numeric or CSS-text target");
    const from = isFacadeAnimationTarget(first) ? first.get() : first;
    return animateNumber({
      from,
      to: second,
      driver: createBrowserDriver(),
      easing: compatEase(options?.ease),
      durationMs: options?.duration === undefined ? DEFAULT_TWEEN_MS : options.duration * 1000,
      onUpdate: (value) => {
        if (isFacadeAnimationTarget(first)) first.set(value);
      },
    });
  }
  const target = first;
  if (target === null) return noPlayback();
  if (typeof second !== "object" || second === null) return refuse("animate(element, keyframes) needs a keyframe bag");
  const keyframes = second;
    if (target === null) {
      return noPlayback();
    }
    const node = target as HTMLElement;
    const entries = Object.entries(keyframes);
    if (entries.length === 0) {
      return noPlayback();
    }
    const durationMs = options?.duration === undefined ? DEFAULT_TWEEN_MS : options.duration * 1000;
    const driver = createBrowserDriver();
    const frames = entries.map(([property, value]) => {
      const values = Array.isArray(value) ? [...value] : [value];
      const hasText = values.some((entry) => typeof entry === "string");
      if (!hasText) {
        if (values.some((entry) => typeof entry !== "number" || !Number.isFinite(entry))) {
          refuse("useAnimate keyframes for " + property + " must be numbers or CSS text");
        }
        const numeric = values as number[];
        return {
          property,
          hasText: false as const,
          values: numeric,
          from: numeric[0] as number,
          to: numeric[numeric.length - 1] as number,
        };
      }
      if (values.some((entry) => typeof entry !== "number" && typeof entry !== "string")) {
        refuse("useAnimate keyframes for " + property + " must be numbers or CSS text");
      }
      return { property, hasText: true as const, values: values as (number | string)[] };
    });
    const cancel = { current: false };
    let settled = false;
    const done = (): void => {
      settled = true;
    };
    // One start per property, on the engine's loop. A multi-stop array travels through the
    // engine's own keyframes segment, so a host's three-value "pulse" is the same code path
    // as its two-value tween.
    const running = frames.map((frame) => {
      if (frame.hasText) {
        return animateTextKeyframes(node, frame.property, frame.values, durationMs, options?.ease);
      }
      if (frame.values.length > 2) {
        return animateKeyframes(node, frame.property, frame.values, durationMs, options?.ease);
      }
      return animate({
        from: frame.from,
        to: frame.to,
        driver,
        easing: compatEase(options?.ease),
        durationMs,
        onUpdate: (value) => {
          if (!cancel.current) writeValue(node, frame.property, value);
        },
        onComplete: () => {
          if (!cancel.current) writeValue(node, frame.property, frame.to);
        },
      });
    });
    let paused = false;
    const waiters: (() => void)[] = [];
    void Promise.all(running.map((animation) => animation.finished)).then(() => {
      done();
      for (const waiter of waiters) waiter();
    });
    return {
      then: (resolve) => {
        if (settled) {
          resolve();
          return;
        }
        waiters.push(resolve);
      },
      stop: () => {
        cancel.current = true;
        for (const animation of running) animation.stop();
        done();
      },
      finish: () => {
        cancel.current = true;
        for (const animation of running) animation.stop();
        for (const frame of frames) writeValue(node, frame.property, frame.values[frame.values.length - 1] as number | string);
        done();
      },
      get paused() {
        return paused;
      },
      get time() {
        return (running[0]?.time ?? 0) / 1000;
      },
      set time(value: number) {
        for (const animation of running) animation.time = value * 1000;
      },
      duration: durationMs / 1000,
      get speed() {
        return running[0]?.speed ?? 1;
      },
      set speed(value: number) {
        for (const animation of running) animation.speed = value;
      },
      pause: () => {
        paused = true;
        for (const animation of running) animation.pause();
      },
      play: () => {
        paused = false;
        for (const animation of running) animation.play();
      },
      reverse: () => {
        for (const animation of running) animation.reverse();
      },
    };
}

export function useAnimate(): [React.RefObject<null>, ScopedAnimate] {
  const scope = useRef<null>(null);
  return [scope, animate];
}

// createBrowserDriver moved to compat-internal.ts with refuse().


/**
 * A multi-stop keyframe animation for one property, driven by the engine's segment.
 *
 * `keyframesSegment` samples the whole curve at a time, so this writes `style` per frame
 * from that sample rather than starting one segment per pair of values. The handle is the
 * same shape `animate` returns, which is what lets the caller treat both the same way.
 */
function animateKeyframes(
  node: HTMLElement,
  property: string,
  values: readonly number[],
  durationMs: number,
  ease: CompatAnimateOptions["ease"],
): Animation {
  const driver = createBrowserDriver();
  const segment = keyframesSegment(
    {
      type: "keyframes",
      values,
      durationMs,
      ...(ease === undefined ? {} : { ease: compatEase(ease) }),
    },
    { from: values[0] as number, to: values[values.length - 1] as number, velocity: 0 },
  );
  let stop = false;
  let handle: number | undefined;
  let resolveFinished: (() => void) | undefined;
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  // The same playback model `animate` runs: one integrated clock, rate for
  // speed/reverse, elapsed for pause/time. `stop` doubles as the done flag.
  const spanMs = segment.durationMs;
  let elapsedMs = 0;
  let lastNow = driver.scheduler.now();
  let rate = 1;
  let playing = true;

  const endMotion = (atEnd: boolean): void => {
    stop = true;
    if (handle !== undefined) {
      driver.scheduler.cancel(handle);
      handle = undefined;
    }
    // The boundary value is written exactly, not sampled: a segment's last
    // stop must land on the requested keyframe, epsilon and all.
    writeValue(node, property, atEnd ? (values[values.length - 1] as number) : (values[0] as number));
    resolveFinished?.();
  };

  const tick = (now: number): void => {
    handle = undefined;
    if (stop || !playing) return;
    elapsedMs += (now - lastNow) * rate;
    lastNow = now;
    // Boundaries are rate-aware: a reversed motion parked at the top by a time
    // jump must travel back, not complete forwards; a frozen rate (speed 0)
    // reaches neither and keeps sampling its held position.
    if (rate > 0 && (elapsedMs >= spanMs || segment.done(elapsedMs))) {
      endMotion(true);
      return;
    }
    if (rate < 0 && elapsedMs <= 0) {
      endMotion(false);
      return;
    }
    writeValue(node, property, segment.at(elapsedMs).value);
    if (stop || !playing) return;
    handle = driver.scheduler.request(tick);
  };
  handle = driver.scheduler.request(tick);
  return {
    get done() {
      return stop;
    },
    stop: () => {
      if (stop) return;
      stop = true;
      if (handle !== undefined) {
        driver.scheduler.cancel(handle);
        handle = undefined;
      }
      resolveFinished?.();
    },
    finished,
    pause: () => {
      playing = false;
      if (handle !== undefined) {
        driver.scheduler.cancel(handle);
        handle = undefined;
      }
    },
    play: () => {
      if (stop || playing) return;
      playing = true;
      lastNow = driver.scheduler.now();
      handle = driver.scheduler.request(tick);
    },
    reverse: () => {
      if (stop) return;
      rate = rate === 0 ? -1 : -rate;
    },
    get time() {
      return Math.min(Math.max(elapsedMs, 0), spanMs);
    },
    set time(ms: number) {
      if (stop || !Number.isFinite(ms)) return;
      elapsedMs = Math.min(Math.max(ms, 0), spanMs);
      writeValue(node, property, segment.at(elapsedMs).value);
    },
    get speed() {
      return rate;
    },
    set speed(value: number) {
      if (!Number.isFinite(value)) {
        throw new RangeError(`animate speed must be finite, received ${value}`);
      }
      rate = value;
    },
  };
}

/**
 * A multi-stop keyframe animation whose stops are CSS text, sampled per segment.
 *
 * keyframesSegment is numeric, so text stops cannot ride it. Instead each frame
 * finds which stop-pair the clock is inside and asks mixValue for the blended
 * value: stops that share a lane shape interpolate, stops that do not land on
 * the next keyframe — the same compatibility rule the value tracks keep. The
 * playback model is animateKeyframes' verbatim: one integrated clock, rate for
 * speed/reverse, elapsed for pause/time.
 */
function animateTextKeyframes(
  node: HTMLElement,
  property: string,
  values: readonly (number | string)[],
  durationMs: number,
  ease: CompatAnimateOptions["ease"],
): Animation {
  const driver = createBrowserDriver();
  const easing = compatEase(ease);
  const stops = values.map((value) => parseValue(value));
  const count = Math.max(1, stops.length - 1);
  const segmentMs = durationMs / count;
  const last = values[values.length - 1] as number | string;
  const first = values[0] as number | string;

  /** The value at an elapsed time: segment index, eased local progress, mixValue. */
  const sampleAt = (elapsed: number): number | string => {
    if (stops.length < 2) return first;
    const index = Math.min(Math.floor(elapsed / segmentMs), count - 1);
    const local = Math.min(Math.max((elapsed - index * segmentMs) / segmentMs, 0), 1);
    return mixValue(stops[index]!, stops[index + 1]!, easing(local));
  };

  let stop = false;
  let handle: number | undefined;
  let resolveFinished: (() => void) | undefined;
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  const spanMs = durationMs;
  let elapsedMs = 0;
  let lastNow = driver.scheduler.now();
  let rate = 1;
  let playing = true;

  const endMotion = (atEnd: boolean): void => {
    stop = true;
    if (handle !== undefined) {
      driver.scheduler.cancel(handle);
      handle = undefined;
    }
    // The boundary value is the raw keyframe, not the sampled mix: a segment's
    // last stop must land on exactly what the host wrote.
    writeValue(node, property, atEnd ? last : first);
    resolveFinished?.();
  };

  const tick = (now: number): void => {
    handle = undefined;
    if (stop || !playing) return;
    elapsedMs += (now - lastNow) * rate;
    lastNow = now;
    if (rate > 0 && elapsedMs >= spanMs) {
      endMotion(true);
      return;
    }
    if (rate < 0 && elapsedMs <= 0) {
      endMotion(false);
      return;
    }
    writeValue(node, property, sampleAt(elapsedMs));
    if (stop || !playing) return;
    handle = driver.scheduler.request(tick);
  };
  handle = driver.scheduler.request(tick);
  return {
    get done() {
      return stop;
    },
    stop: () => {
      if (stop) return;
      stop = true;
      if (handle !== undefined) {
        driver.scheduler.cancel(handle);
        handle = undefined;
      }
      resolveFinished?.();
    },
    finished,
    pause: () => {
      playing = false;
      if (handle !== undefined) {
        driver.scheduler.cancel(handle);
        handle = undefined;
      }
    },
    play: () => {
      if (stop || playing) return;
      playing = true;
      lastNow = driver.scheduler.now();
      handle = driver.scheduler.request(tick);
    },
    reverse: () => {
      if (stop) return;
      rate = rate === 0 ? -1 : -rate;
    },
    get time() {
      return Math.min(Math.max(elapsedMs, 0), spanMs);
    },
    set time(ms: number) {
      if (stop || !Number.isFinite(ms)) return;
      elapsedMs = Math.min(Math.max(ms, 0), spanMs);
      writeValue(node, property, sampleAt(elapsedMs));
    },
    get speed() {
      return rate;
    },
    set speed(value: number) {
      if (!Number.isFinite(value)) {
        throw new RangeError(`animate speed must be finite, received ${value}`);
      }
      rate = value;
    },
  };
}

/** One CSS property written from an animated value: a number stringifies, text passes through. */
function writeValue(node: HTMLElement, property: string, value: number | string): void {
  // Bracket access, not setProperty: compat targets are camelCase (boxShadow),
  // which is the spelling CSSStyleDeclaration's named setters understand.
  (node.style as unknown as Record<string, string>)[property] = String(value);
}
