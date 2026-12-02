// Segment acceleration: hand a whole segment to the browser instead of sampling it per
// frame (§6).
//
// A segment is closed form, so the entire curve can be one element.animate() call: two
// keyframes at the segment's endpoints and a linear() easing generated from the function.
// No per-frame JS, no velocity estimate, nothing left to sample. On interruption the
// animation is cancelled and the engine continues from the segment's own value — which is
// why this is a driver over one animation instead of upstream's grouped-transform engine
// (motion-dom's TransformAnimation is 1,196 lines because a transform lane there is a group
// of independently interrupted animations; here one segment is one animation).
//
// Decisions:
//
// 1. Two keyframes, not one per sampled stop. The curve is the easing, so the keyframes are
//    exactly the endpoints and an interruption has one animation to cancel. Rejected
//    alternative: a keyframe per stop, which makes the browser interpolate a polyline in
//    keyframe space — the same picture for N times the memory, and a cancel that has to map
//    the current time back to an offset.
// 2. 32 stops, placed where the curve turns (DEFAULT_STOPS, the top of the 24-32 a spring
//    needs). Uniform spacing is the obvious choice and the wrong one: a spring spends most of
//    its duration in a flat tail (the solver runs until its velocity is 1e-3 units per second,
//    far past the last pixel the eye can see), so a uniform 24 stops leaves 8.7 px of error on
//    a 240 px move — a visible step at exactly the interruption this module exists to hide.
//    Refinement — repeatedly split the interval whose probe strays furthest from its chord —
//    spends the same budget where the curve bends: measured 0.1% of the travel (0.25 px on
//    240 px) for the default spring, 0.16% for one damped near critical, 0.3% for a spring
//    that overshoots a quarter of its travel. Rejected alternative: more uniform stops, which
//    needs about 100 to match and pays for them in the string the browser parses.
// 3. The endpoints come from the caller and are checked against the function. An inertia
//    segment ignores `to` (a released value has no target), so a caller that passes the
//    intent where it meant the landing point would get an animation scaled to the wrong
//    span, with no error anywhere. A disagreement over 1% of travel is refused with that
//    reason instead.
// 4. Eligibility is property *and* purity, not an allowlist by property name. A value
//    another lane derives from in the same pass is a value two readers can disagree about
//    — the compositor applies the generated approximation while the derived lane reads the
//    exact function — and a name allowlist cannot see that. So the caller declares it.
// 5. Demotion is the same function. Cancelled, absent or throwing, the JS path samples
//    segment.at, which is what the track already samples, so the value at the demotion
//    frame is continuous by construction. Rejected alternative: keeping a velocity
//    estimate to restart from, which is the thing a closed form makes unnecessary.
// 6. The lane is claimed, not merely animated. Handing a segment to the browser makes the
//    browser the writer of that property, so a run given a `stage` claims the property for
//    as long as it owns it, and on every way out — completion, cancel, an abort outside the
//    driver — adopts the value the screen reached and releases the claim. Without that the
//    stage's write pass and the animation's forwards fill both claim the lane, and the
//    later plain write silently loses. Rejected alternative: having the caller coordinate
//    the two, which is the bug report this seam closes — every caller gets it wrong in the
//    same way, on the frames where the animation ends.
//
// Nothing here calls requestAnimationFrame: the wall clock is frame.scheduler.now(), and the
// browser's own currentTime owns the animation once it starts.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { FrameLoop } from "@bevelo/runtime";
import type { Segment } from "../pure/types";
import type { Stage } from "./types";
import { composeTransform, formatCssValue, isTransformChannel } from "./writer";

/**
 * Stops in a generated easing: the top of the 24-32 range a spring needs, which is what puts
 * the worst error at 0.1% of the travel for an ordinarily damped spring. See decision 2.
 */
export const DEFAULT_STOPS = 32;

/** The part of Animation this driver uses, so a test (and a platform without one) can supply its own. */
export interface WaapiAnimation {
  cancel(): void;
  readonly finished: Promise<unknown>;
}

/** One element.animate call, narrowed to what a segment needs. */
export type WaapiAnimate = (
  element: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) => WaapiAnimation;

/** What a driver needs. */
export interface WaapiDriverOptions {
  /**
   * The platform's element.animate. Defaults to it; the driver reads the element's own
   * method per play rather than at creation, because a driver is reusable across documents
   * (an iframe, a test window) and a method captured once belongs to the document that
   * created it.
   */
  readonly animate?: WaapiAnimate;
}

/** One segment handed to the browser. */
export interface WaapiRunOptions {
  /**
   * A transform channel ("x", "y", "scale", "rotate"…) or a compositable CSS property
   * ("opacity"). Not "transform": the lane's endpoint is a matrix, not the number the
   * segment travels through — name the channel.
   */
  readonly property: string;
  /** Where the segment starts, in the property's own units. */
  readonly from: number;
  /** Where it ends. Must be where the function ends: see decision 3. */
  readonly to: number;
  /** The closed form to hand over. */
  readonly segment: Segment;
  /** The loop the wall clock comes from. */
  readonly frame: FrameLoop;
  /**
   * Declares that no derived value reads this value in the same pass (decision 4).
   * Defaults to true: the common case is an unconsumed value, and a default of false would
   * put every eligible segment on the JS path, which is the expensive failure. The caller
   * that knows a derived lane reads it is the one exception, and it says so.
   */
  readonly pure?: boolean;
  /**
   * The element's other transform channels, held at these values in both endpoints. The
   * writer composes every channel into one transform string, so an animation carrying only
   * its own channel would erase a static scale or rotation the element has. Ignored for a
   * CSS property.
   */
  readonly rest?: Readonly<Record<string, number | string>>;
  /**
   * The stage the element's visual state belongs to, when the host has one. Passing it makes
   * the driver take the lane properly: an accelerated run claims `property` while it is in
   * flight, and completion, cancellation or demotion adopt the value the screen reached and
   * release the claim, so the stage's next state-driven change travels from where the element
   * is rather than from where the track was.
   *
   * Per run, not per driver. A driver is reusable across elements and documents (that is why
   * `animate` is read off the element), while a stage belongs to exactly one element — a
   * driver-level stage would silently claim the wrong element's lane the second time it was
   * used. Only an accelerated run claims: a refused or demoted run is on the JS path, where
   * the caller's own track was the writer all along. Omitted means the old contract,
   * unchanged: the caller owns the lane and writes the value back itself.
   */
  readonly stage?: Stage;
  /**
   * Stops in the generated easing. Defaults to DEFAULT_STOPS; at least 2. More stops buy a
   * tighter copy of a hard curve: a spring that overshoots a quarter of its travel is 0.3% of
   * the travel at 32 and 0.08% at 64.
   */
  readonly stops?: number;
}

/** A segment in flight. */
export interface WaapiRun {
  /** "waapi" while the browser owns the motion; "js" when the engine samples instead. */
  readonly kind: "waapi" | "js";
  /** Why this run is on the JS path. Undefined only while kind is "waapi". */
  readonly reason: string | undefined;
  /** Resolves once, on completion, demotion or cancellation. Never rejects. */
  readonly finished: Promise<void>;
  /**
   * The value the engine continues from. On the accelerated path there is no per-frame
   * sample to report, so this is the function at the current frame time — what the engine
   * would have sampled, and what the browser is showing to within the easing's error. On the
   * JS path it is the value the last frame produced. Frozen once the run ends, so an
   * interruption cannot move while the caller re-segments.
   */
  value(): number;
  /**
   * Takes the lane back: cancels the animation, releases its forwards fill and freezes the
   * value at this frame. Idempotent, and the only way to release a *completed* run's fill —
   * with fill: "both" the browser keeps applying the end value until then, which is what
   * makes the handover seamless and what must not outlive the caller's ownership.
   */
  cancel(): void;
}

/** Hands segments to the browser. */
export interface WaapiDriver {
  play(element: Element, request: WaapiRunOptions): WaapiRun;
}

/** The endpoints as CSS text for the animated property. */
function endpointText(
  property: string,
  value: number,
  rest: Readonly<Record<string, number | string>>,
): string {
  if (!isTransformChannel(property)) return formatCssValue(value);
  // The channel wins over rest: a rest that repeats it would otherwise animate the two
  // different endpoints the caller asked for in one string.
  const channels: Record<string, number | string> = { ...rest };
  channels[property] = value;
  return composeTransform(channels);
}

/** One curve sample: where in the segment's span it sits, and its value normalised to 0..1. */
interface CurveStop {
  readonly progress: number;
  readonly value: number;
}

/** A stop the refinement loop has already proved exists. Thrown rather than defaulted: a gap here is a broken invariant, not a curve. */
function stopAt(stops: readonly CurveStop[], index: number): CurveStop {
  const stop = stops[index];
  if (stop === undefined) throw new RangeError("the stop table is missing entry " + index);
  return stop;
}

/** A number as CSS text: four decimals, never -0. */
function cssNumber(value: number): string {
  const rounded = Math.round(value * 1e4) / 1e4;
  return String(rounded === 0 ? 0 : rounded);
}

/**
 * The segment's curve as one linear() list: `stops` samples placed where the curve bends,
 * each with its own percentage position, normalised to the from→to span.
 *
 * Evenly spaced stops are the obvious choice and the wrong one for a spring. The normalised
 * curve spends most of its duration in a flat tail — the solver runs until the velocity is
 * 1e-3 units per second, far past the last pixel the eye can see — so a uniform 24 stops
 * leaves 8.7 px of error on a 240 px move (3.6% of the travel, a visible step exactly at the
 * interruption this module exists to make invisible). Placing the same 32 stops by
 * refinement — split the interval whose probe strays furthest from its chord — brings the
 * worst error to 0.1% of the travel (0.25 px on 240 px), because every stop lands where the
 * curve turns. Rejected alternative: raising a uniform count until it works, which needs
 * about 100 stops for this spring and pays for them in the string the browser parses.
 *
 * The first and last stop are exactly 0 and 1 whatever the function reports there: the
 * keyframes already pin the endpoints, and a last stop of 0.998 would leave the final frame
 * shy of `to` — the seam this module exists to avoid.
 */
/** Where inside an interval the refinement probes: the quarters and the middle. */
const PROBES: readonly number[] = [0.25, 0.5, 0.75];

export function segmentCssEasing(segment: Segment, from = 0, to = 1, stops = DEFAULT_STOPS): string {
  return from === to || travelsLinearly(segment, from, to) ? "linear" : linearEasing(segment, from, to, stops);
}

function linearEasing(segment: Segment, from: number, to: number, stops: number): string {
  const travel = to - from;
  const valueAt = (progress: number): number =>
    (segment.at(progress * segment.durationMs).value - from) / travel;
  const table: CurveStop[] = [
    { progress: 0, value: 0 },
    { progress: 1, value: 1 },
  ];
  while (table.length < stops) {
    let worstIndex = 0;
    let worstError = -1;
    let worstStop: CurveStop = { progress: 0, value: 0 };
    for (let index = 0; index < table.length - 1; index += 1) {
      const left = stopAt(table, index);
      const right = stopAt(table, index + 1);
      // Three probes per interval, at the quarters and the middle: the chord through the
      // interval's endpoints says what it would show at each, and the worst gap names both the
      // interval to split and the point to split it at. Rejected alternative: splitting every
      // interval at its midpoint, one evaluation instead of three — measured on the spring
      // that overshoots a quarter of its travel at 32 stops, the midpoint split leaves 1.82 px
      // of error where the probe split leaves 0.71 px, because the crest is a small part of a
      // long duration and a midpoint probe walks past it.
      for (const fraction of PROBES) {
        const progress = left.progress + (right.progress - left.progress) * fraction;
        const sampled = valueAt(progress);
        const chord = left.value + (right.value - left.value) * fraction;
        const deviation = Math.abs(sampled - chord);
        if (deviation > worstError) {
          worstError = deviation;
          worstIndex = index;
          worstStop = { progress, value: sampled };
        }
      }
    }
    table.splice(worstIndex + 1, 0, worstStop);
  }
  return (
    "linear(" +
    table
      .map((stop) => cssNumber(stop.value) + " " + cssNumber(stop.progress * 100) + "%")
      .join(", ") +
    ")"
  );
}

/**
 * True when the segment is its own CSS timing function: three interior samples on the
 * from→to line, to within float noise, so easing: "linear" is exact and no stops are needed.
 *
 * Three probes are not a proof for an arbitrary function, but the segment builders in
 * pure/segment.ts are the only producers: a linear tween computes from + (to - from) * p
 * exactly, and a spring, an inertia decay or a piecewise keyframes list would have to put its
 * curvature on all three probe points at once. The epsilon is float noise, not a tolerance,
 * which is why a merely almost-linear curve takes the sampled path.
 */
function travelsLinearly(segment: Segment, from: number, to: number): boolean {
  const travel = to - from;
  const noise = 1e-9 * Math.max(1, Math.abs(travel));
  for (const fraction of [0.25, 0.5, 0.75]) {
    const sampled = segment.at(segment.durationMs * fraction).value;
    if (Math.abs(sampled - (from + travel * fraction)) > noise) return false;
  }
  return true;
}

/** Why the browser cannot take this segment, or undefined when it can. */
function refusalOf(
  endpoints: { readonly property: string; readonly from: number; readonly to: number },
  segment: Segment,
  pure: boolean,
): string | undefined {
  const { property, from, to } = endpoints;
  if (property === "transform") {
    return (
      '"transform" is the lane, not a value: name the channel ("x", "y", "scale", "rotate"…) ' +
      "and pass the sibling channels as rest"
    );
  }
  if (!isTransformChannel(property) && property !== "opacity") {
    return (
      '"' + property + '" is not compositable: acceleration covers transform channels and ' +
      "opacity, because anything else is not a number one keyframe pair can carry or would " +
      "trigger layout"
    );
  }
  if (to === from) {
    return (
      "from and to are equal: two equal keyframes show no motion, and a spring launched " +
      "with velocity overshoots one of them"
    );
  }
  const landed = segment.at(segment.durationMs).value;
  if (Math.abs(landed - to) > Math.abs(to - from) * 0.01) {
    return (
      "the segment ends at " + landed + ", not at to=" + to + ": the endpoints disagree with " +
      "the function (an inertia segment ignores to), so the animation would be scaled to the " +
      "wrong span"
    );
  }
  if (!pure) {
    return (
      "pure is false: a value another lane derives from in the same pass must stay on the JS " +
      "path, or the derived lane would read the function while the compositor applies the " +
      "approximation"
    );
  }
  return undefined;
}

/** A thrown value as a reason fragment. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Creates a driver. One driver can play any number of segments. */
export function createWaapiDriver(options: WaapiDriverOptions = {}): WaapiDriver {
  return {
    play(element: Element, request: WaapiRunOptions): WaapiRun {
      const { property, from, to, segment, frame, stage } = request;
      const stops = request.stops ?? DEFAULT_STOPS;
      if (!Number.isInteger(stops) || stops < 2) {
        throw new RangeError("stops must be an integer of at least 2, received " + String(stops));
      }
      const rest = request.rest ?? {};
      // The wall clock starts here, and the animation likewise starts no earlier than the
      // next frame: the offset is at most one frame, and both sides of a handoff are on this
      // clock, so they cannot drift apart.
      const startedAt = frame.scheduler.now();
      let kind: WaapiRun["kind"] = "js";
      let reason: string | undefined;
      let animation: WaapiAnimation | undefined;
      let release: (() => void) | undefined;
      /** The value the last JS-path frame produced. */
      let sampled: number | undefined;
      /** The value the run ended on: once set, value() never moves again. */
      let frozen: number | undefined;
      /**
       * The lane this run took from the stage, while it holds it. Undefined on the JS path:
       * a refused run never claimed anything, so it has nothing to hand back, and a demoted
       * run hands back at the moment it demotes.
       */
      let claimRelease: (() => void) | undefined;
      let settled = false;
      const finish: { resolve: () => void } = { resolve: () => {} };
      const finished = new Promise<void>((resolve) => {
        finish.resolve = resolve;
      });

      const settle = (): void => {
        if (settled) return;
        settled = true;
        release?.();
        release = undefined;
        finish.resolve();
      };

      const freeze = (elapsedMs: number): void => {
        frozen = segment.at(elapsedMs).value;
      };

      /**
       * Gives the lane back: the value the screen reached becomes the track's own, then the
       * claim lifts. Adoption before release, in that order, because the release is what lets
       * the stage's write pass touch the property again — a frame that ran between the two
       * would write the track's stale value over the animation's last one.
       *
       * Only a run that claimed has anything to hand back: a refused or demoted run is on the
       * JS path, where the caller's own track was the writer all along.
       */
      const handBack = (value: number): void => {
        const release = claimRelease;
        if (stage === undefined || release === undefined) return;
        claimRelease = undefined;
        stage.adopt(property, value);
        release();
      };

      const run: WaapiRun = {
        get kind(): WaapiRun["kind"] {
          return kind;
        },

        get reason(): string | undefined {
          return reason;
        },

        finished,

        value(): number {
          if (frozen !== undefined) return frozen;
          if (sampled !== undefined) return sampled;
          return segment.at(frame.scheduler.now() - startedAt).value;
        },

        cancel(): void {
          const cancelAt = frame.scheduler.now();
          // Cancelling the animation releases its forwards fill: the element falls back to
          // the writer's style, which the engine is about to own again.
          animation?.cancel();
          animation = undefined;
          if (frozen === undefined) freeze(cancelAt - startedAt);
          // The value at the cancel frame is what the screen shows, so it is what the stage
          // adopts: the caller re-segments from here, not from the value the track remembered
          // before the run. No-op for a run that never claimed.
          handBack(segment.at(cancelAt - startedAt).value);
          if (!settled) {
            kind = "js";
            reason = "cancelled: the engine continues from the segment's own value";
          }
          settle();
        },
      };

      /**
       * The JS path: a compute job samples the segment once per frame, asks for its own
       * successor (demand, not a permanent loop) and lands on `to` at the end, exactly as the
       * track does. Rejected alternative: reporting values from value() with no job, which
       * would leave finished waiting for a clock nothing drives.
       */
      const startJsPath = (why: string): void => {
        kind = "js";
        reason = why;
        animation = undefined;
        if (segment.durationMs <= 0) {
          freeze(0);
          settle();
          return;
        }
        release = frame.job({
          kind: "compute",
          beat: "sample",
          name: "waapi:" + property,
          run: (now: number): void => {
            const elapsed = now - startedAt;
            if (segment.done(elapsed)) {
              // Landing rather than sampling, for the same reason the track lands: a
              // spring's last sample is asymptotically close and present()/the last frame
              // must agree.
              frozen = to;
              settle();
              return;
            }
            sampled = segment.at(elapsed).value;
            frame.request();
          },
        });
      };

      const refusal = refusalOf({ property, from, to }, segment, request.pure ?? true);
      if (refusal !== undefined) {
        reason = refusal;
        // A refused run never started anything: the caller's own JS path is already the
        // answer, so this run resolves without touching the element or waking the loop.
        // Rejected alternative: driving a sample job anyway, which duplicates the track the
        // caller is about to run and spends the frames the run was meant to save.
        settle();
        return run;
      }
      if (segment.durationMs <= 0) {
        startJsPath("the segment has no duration: there is nothing to hand over");
        return run;
      }
      // The platform method is read off the element and called back through it: a stored
      // function would lose its receiver, and a driver created for one document must not
      // animate an element that belongs to another.
      const platform = typeof element.animate === "function" ? element.animate : undefined;
      const animate: WaapiAnimate | undefined =
        options.animate ??
        (platform === undefined
          ? undefined
          : (target, keyframes, settings) => platform.call(target, keyframes, settings));
      if (animate === undefined) {
        startJsPath("this platform has no Element.animate; the engine keeps the JS path");
        return run;
      }

      const target = isTransformChannel(property) ? "transform" : property;
      const keyframes: Keyframe[] = [
        { offset: 0, [target]: endpointText(property, from, rest) },
        { offset: 1, [target]: endpointText(property, to, rest) },
      ];
      const easing = travelsLinearly(segment, from, to)
        ? "linear"
        : linearEasing(segment, from, to, stops);
      // Claimed before the call, not after it: `animate()` starts the animation with its
      // backwards fill already applied, and a stage write between the two would be a write to
      // a property the browser has just taken. A throw releases it in the catch below.
      if (stage !== undefined) claimRelease = stage.claim(property);
      try {
        animation = animate(element, keyframes, {
          duration: segment.durationMs,
          easing,
          // Both halves of the fill matter: backwards covers the frame between this call and
          // the animation's first sample, forwards covers the frames after it ends, so the
          // element never falls back to the writer's pre-run value. cancel() releases the
          // forwards half when the caller takes the lane back.
          fill: "both",
        });
      } catch (error) {
        // Nothing was handed over, so the lane was never taken: release the claim the same
        // way the refusal paths never made one.
        claimRelease?.();
        claimRelease = undefined;
        startJsPath("element.animate threw (" + describe(error) + "); the engine keeps the JS path");
        return run;
      }
      kind = "waapi";
      // No frame job and no request: that is the whole point. The loop sleeps while the
      // browser composites, and the wall clock is only read at a handoff.
      animation.finished.then(
        () => {
          if (settled) return;
          frozen = to;
          // The handover is only complete when the browser stops applying the end value: with
          // fill "both" a finished animation still outranks the inline transform, so a stage
          // that resumed writing would write underneath a value it cannot beat. Cancelling
          // the animation is what hands the property back; only a run that claimed does it.
          if (claimRelease !== undefined) {
            animation?.cancel();
            animation = undefined;
          }
          handBack(to);
          settle();
        },
        () => {
          if (settled) return;
          if (claimRelease !== undefined) {
            // Aborted by someone else while the browser owned the lane: the stage is the only
            // writer again, so hand it back at the value the screen shows and end the run.
            // The track's intent has not moved, so its next sample continues from here —
            // which is what "the engine keeps the JS path" means once a stage owns the lane.
            // Demoting to the driver's own sampler as well would be a second writer.
            const showed = segment.at(frame.scheduler.now() - startedAt).value;
            frozen = showed;
            handBack(showed);
            kind = "js";
            reason =
              "the animation was cancelled outside the driver; the stage resumes from the value on screen";
            settle();
            return;
          }
          // Demote for the rest of the segment rather than leaving the element where the
          // browser stopped.
          startJsPath(
            "the animation was cancelled outside the driver; the engine keeps the JS path",
          );
        },
      );
      return run;
    },
  };
}
