// MotionValue facades: the value layer a framer-motion host reads — get/set/on,
// plus the derived-value hooks (useTransform/useSpring/useVelocity/useCycle)
// chained off them. Split out of compat.tsx.
//
// These are facades, not a value graph (GAPS.1): set() notifies synchronously,
// animate() tweens the facade itself, and a stage's track never samples one.
// See the doc comments on MotionValueFacade for what that does and does not do.

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_TWEEN_MS, animate, easeOut, easeOutCubic } from "@ui-kit/motion";
import type { Easing } from "@ui-kit/motion";
import { useIsomorphicLayoutEffect } from "./use-component";
import { useTrack } from "./stage-hooks";
import { createBrowserDriver, refuse } from "./compat-internal";
import type { AnimatePlayback } from "./compat";

// ---------------------------------------------------------------------------
// useMotionValue / useTransform / useMotionTemplate: facades, not cells
// ---------------------------------------------------------------------------

/**
 * The facade a host's imperative code reads.
 *
 * Deliberately not a MotionValue: the engine has no value graph (GAPS.1). A facade is a
 * value and a listener set; set() notifies synchronously and nothing animates. on() takes
 * the listener rather than an event name, because there is exactly one event.
 */
export interface MotionValueFacade<T> {
  get(): T;
  set(value: T): void;
  on(change: (value: T) => void): () => void;
  /** Kept for source compatibility: a facade has no continuity, so it lands immediately. */
  jump(value: T): void;
  /**
   * Travel to a value on the engine's loop instead of jumping.
   *
   * This is the one part of the reference's value graph that transfers without the graph:
   * a MotionValue here stays a value plus a listener set, and `animate` is an ordinary
   * tween over it that calls `set` per frame. What it does NOT do is drive a *track* — a
   * stage's track reads host state, not a facade — so a value animated this way moves
   * whatever reads the facade and nothing else. A number facade is the case: `opacity`
   * set on an element from a subscription, a scroll offset, a progress read. Interrupting
   * re-issues from the value it is at, which is the continuity the engine gives a segment.
   */
  animate(to: T, options?: { readonly duration?: number; readonly ease?: Easing }): AnimatePlayback;
}

interface FacadeStore<T> {
  value: T;
  readonly listeners: Set<(value: T) => void>;
}

/** A facade without the hook: imperative surfaces (scroll(), drag readouts) build one directly. */
export function createFacade<T>(initial: T): MotionValueFacade<T> {
  const store: FacadeStore<T> = { value: initial, listeners: new Set() };
  const read = (): T => store.value;
  const write = (value: T): void => {
    if (Object.is(store.value, value)) return;
    store.value = value;
    // A copy, so a listener that subscribes or unsubscribes during the dispatch cannot
    // change who hears about the change it is being told about (gesture.ts's rule).
    for (const listener of [...store.listeners]) listener(value);
  };
  return {
    get: read,
    set: write,
    on(change) {
      store.listeners.add(change);
      return () => {
        store.listeners.delete(change);
      };
    },
    jump: write,
    animate(to, options) {
      if (typeof store.value !== "number" || typeof to !== "number") {
        // A non-numeric value has no distance to travel; the honest answer is to land.
        write(to);
        return { then: (resolve) => resolve(), stop: () => undefined, finish: () => undefined, paused: true };
      }
      const from = store.value;
      const target = to;
      const cancel = { current: false };
      const running = animate({
        from,
        to: target,
        driver: createBrowserDriver(),
        easing: options?.ease ?? easeOutCubic,
        durationMs: options?.duration === undefined ? DEFAULT_TWEEN_MS : options.duration * 1000,
        onUpdate: (value: number) => {
          if (!cancel.current) write(value as T);
        },
        onComplete: () => {
          if (!cancel.current) write(target as T);
        },
      });
      const waiters: (() => void)[] = [];
      let settled = false;
      void running.finished.then(() => {
        settled = true;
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
          running.stop();
        },
        finish: () => {
          cancel.current = true;
          running.stop();
          write(target as T);
        },
        paused: false,
      };
    },
  };
}

/** Stable identity for a facade across renders, so effects that depend on it do not re-run. */
function useFacade<T>(initial: T): MotionValueFacade<T> {
  const ref = useRef<MotionValueFacade<T> | null>(null);
  ref.current ??= createFacade(initial);
  return ref.current;
}

/**
 * A host's imperative value, as a facade.
 *
 * Honest limit: this is not a track. Nothing the engine animates writes it, and nothing
 * it holds animates; a host that wants an engine value reads one with useTrack.
 */
export function useMotionValue(initial: number): MotionValueFacade<number> {
  return useFacade(initial);
}

/**
 * A value derived from a facade.
 *
 * The derivation runs when the source notifies, not once per frame: there is no frame
 * graph to attach to (GAPS.1), and a per-frame recompute would be a subscription the
 * engine does not offer. The transform may be inline: it is read through a ref.
 */
/**
 * A value mapped through a range: input [a, b] to output [c, d].
 *
 * Linear between the bounds, clamped outside them unless `clamp` is false —
 * the same answer mixValue gives a two-stop segment, computed without a
 * segment because a transform is a pure function, not a motion.
 */
function rangeTransform(
  input: readonly [number, number],
  output: readonly [number, number],
  clamp: boolean,
): (value: number) => number {
  const [inMin, inMax] = input;
  const [outMin, outMax] = output;
  const span = inMax - inMin;
  return (value) => {
    let t = span === 0 ? 1 : (value - inMin) / span;
    if (clamp) t = Math.min(1, Math.max(0, t));
    return outMin + t * (outMax - outMin);
  };
}

export function useTransform(
  source: MotionValueFacade<number>,
  input: readonly [number, number],
  output: readonly [number, number],
  options?: { readonly clamp?: boolean },
): MotionValueFacade<number>;
export function useTransform(
  source: MotionValueFacade<number>,
  transform: (value: number) => number,
): MotionValueFacade<number>;
export function useTransform(
  source: MotionValueFacade<number>,
  inputOrTransform: readonly [number, number] | ((value: number) => number),
  output?: readonly [number, number],
  options?: { readonly clamp?: boolean },
): MotionValueFacade<number> {
  if (typeof inputOrTransform === "function") {
    return useTransformFn(source, inputOrTransform);
  }
  if (output === undefined) {
    refuse("useTransform range form needs both an input and an output range");
  }
  return useTransformFn(source, rangeTransform(inputOrTransform, output, options?.clamp ?? true));
}

function useTransformFn(
  source: MotionValueFacade<number>,
  transform: (value: number) => number,
): MotionValueFacade<number> {
  const transformRef = useRef(transform);
  transformRef.current = transform;
  const derived = useFacade(transform(source.get()));
  const last = useRef(source.get());
  useIsomorphicLayoutEffect(() => {
    return source.on((value) => {
      if (Object.is(last.current, value)) return;
      last.current = value;
      derived.set(transformRef.current(value));
    });
  }, [source, derived]);
  return derived;
}

/**
 * A template string over facades.
 *
 * The tagged-template shape is kept, including the static chunks: the result is a facade
 * of strings for the same reason useTransform is a facade of numbers. The subscription is
 * re-made when the facade list's identity changes, which is the caller's render
 * behaviour; subscribing is a Set add, so the cost is the effect, not a frame.
 */
export function useMotionTemplate(
  strings: TemplateStringsArray,
  ...values: readonly MotionValueFacade<number | string>[]
): MotionValueFacade<string> {
  const render = (): string => {
    let text = strings[0] ?? "";
    for (let index = 0; index < values.length; index += 1) {
      const value = values[index];
      text += (value === undefined ? "" : String(value.get())) + (strings[index + 1] ?? "");
    }
    return text;
  };
  const template = useFacade(render());
  const read = useRef(render);
  read.current = render;
  useIsomorphicLayoutEffect(() => {
    const stops = values.map((value) =>
      value.on(() => {
        template.set(read.current());
      }),
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [template, values]);
  return template;
}

/**
 * A facade that chases another facade on a spring.
 *
 * The chase is the facade's own animate(): every source notification retargets
 * the spring from wherever it currently is, which is the same continuity rule
 * the stage's tracks keep. There is no shared clock between the two facades —
 * the spring runs on the driver's scheduler like any animate() call.
 */
export function useSpring(
  source: MotionValueFacade<number>,
  config?: { readonly stiffness?: number; readonly damping?: number; readonly mass?: number },
): MotionValueFacade<number> {
  const spring = useFacade(source.get());
  const configRef = useRef(config);
  configRef.current = config;
  useIsomorphicLayoutEffect(() => {
    let playback: { stop(): void } | undefined;
    const stop = source.on((value) => {
      playback?.stop();
      const current = configRef.current;
      playback = animate({
        from: spring.get(),
        to: value,
        spring: {
          ...(current?.stiffness === undefined ? {} : { stiffness: current.stiffness }),
          ...(current?.damping === undefined ? {} : { damping: current.damping }),
          ...(current?.mass === undefined ? {} : { mass: current.mass }),
        },
        driver: createBrowserDriver(),
        onUpdate: (next) => spring.set(next),
      });
    });
    return () => {
      stop();
      playback?.stop();
    };
  }, [source, spring]);
  return spring;
}

/**
 * The rate a facade's value is changing, units per second, as a facade.
 *
 * Sampled on the driver's scheduler — one read per frame while subscribed —
 * and differenced against the previous sample. The first frame reports 0:
 * there is no earlier sample to difference against, and inventing one would
 * report a velocity the value never had.
 */
export function useVelocity(source: MotionValueFacade<number>): MotionValueFacade<number> {
  const velocity = useFacade(0);
  useIsomorphicLayoutEffect(() => {
    let lastValue = source.get();
    let lastTime = performance.now();
    const driver = createBrowserDriver();
    const tick = (): void => {
      const now = performance.now();
      const value = source.get();
      const dt = (now - lastTime) / 1000;
      if (dt > 0) velocity.set((value - lastValue) / dt);
      lastValue = value;
      lastTime = now;
      handle = driver.scheduler.request(tick);
    };
    let handle: number | undefined = driver.scheduler.request(tick);
    return () => {
      if (handle !== undefined) driver.scheduler.cancel(handle);
    };
  }, [source, velocity]);
  return velocity;
}

/**
 * A named event on a facade.
 *
 * The facade's only real event is change; "update" is the same notification
 * under the reference's other name. The animation-lifecycle events
 * (animationStart/animationComplete/velocityChange) have no facade equivalent —
 * a facade's animate() is fire-and-forget — so naming one refuses rather than
 * silently never firing (GAPS.1).
 */
export function useMotionValueEvent(
  source: MotionValueFacade<number>,
  event: "change" | "update" | "animationStart" | "animationComplete" | "velocityChange",
  callback: (value: number) => void,
): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  useIsomorphicLayoutEffect(() => {
    if (event !== "change" && event !== "update") {
      refuse(
        'useMotionValueEvent "' + event + '" has no facade equivalent: a facade is not a track, so it fires no animation lifecycle (GAPS.1)',
      );
    }
    return source.on((value) => callbackRef.current(value));
  }, [source, event]);
}

/**
 * A value that cycles through a list on each call.
 *
 * Pure React state — no engine involvement at all, which is why this one
 * finally needs no facade.
 */
export function useCycle<const Values extends readonly unknown[]>(
  ...values: Values
): readonly [Values[number], (next?: number) => void] {
  const [index, setIndex] = useState(0);
  const cycle = useCallback((next?: number) => {
    setIndex((current) => next ?? (current + 1) % values.length);
  }, [values.length]);
  return [values[index % values.length] as Values[number], cycle];
}

