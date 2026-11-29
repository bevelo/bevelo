// The live half of the motion engine: a track remembers what state cannot (the value
// on screen and the velocity behind it), a writer owns the element's style, and a
// stage binds the two to one element.
//
// The split matters: intent comes from the host's state and is read as a function, so
// a signal, a machine state, a drag delta and a scroll offset are all the same shape. A
// track never becomes the source of a value the host already owns.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { FrameLoop, Rect } from "@ui-kit/runtime";
import type { KeyframesPolicy, Policy, PropertyRole, ResolvedPolicy, TimingOverrides } from "../pure/types";
import type { ValueTrack, ValueTrackSpec } from "./bundle";

/** What a track needs to run. */
export interface TrackSpec {
  /** The property it drives: a transform channel (x, scale), or a CSS property (opacity). */
  readonly name: string;
  /** Internal input tracks can feed derived values without becoming a CSS property. */
  readonly write?: boolean;
  /** The desired value right now. Read once per frame; a change re-segments from continuity. */
  readonly intent: () => number;
  /**
   * A keyframe sequence the intent currently names, or undefined for ordinary
   * single-target travel. When present, a change in the sequence — not just in
   * its last stop — re-segments through the stops: the segment plays
   * values[0]…values[n] and lands on the last, which is also what `intent()`
   * reports as the target. The getter is read once per sample, so a new array
   * on the next render replays the path without re-registering the track.
   */
  readonly keyframes?: () => KeyframesPolicy | undefined;
  /** Distinguishes an intentional replay from an equal array on a new render. */
  readonly keyframeRevision?: () => string | number;
  /** On initial=false, mount at the resting stop instead of playing the mount sequence. */
  readonly settleKeyframes?: boolean;
  /** How to travel. Defaults to the policy of the stage, then to the role's default. */
  readonly policy?: Policy | ResolvedPolicy;
  /** Which family the property belongs to; decides the default policy. */
  readonly role?: PropertyRole;
}

/**
 * What a host hands a track when it wants to start travel itself.
 *
 * The case this exists for: a gesture has been moving the element with `jump()`, which is
 * the right tool while the pointer owns the value (no travel to interpolate, no velocity to
 * inherit). On release the host knows two things the track does not — where the element was
 * let go and how fast — and wants the travel to continue from there. Without this the only
 * way was to re-target with `jump()` (velocity zeroed, so the throw is gone) or to sample an
 * inertia segment by hand in a frame job, which is engine work leaking into a component.
 *
 * Rejected alternative: a `velocity` field on the spec, read once at registration. A release
 * velocity is known at release, not at registration.
 */
export interface LaunchInput {
  /** Where the element is now. Defaults to the value on screen. */
  readonly value?: number;
  /** Units per second it is moving. Defaults to 0 — a launch from rest. */
  readonly velocity?: number;
  /** Where to travel. Defaults to the intent, which is the usual case: the resting slot. */
  readonly to?: number;
  /**
   * How to travel, for this launch only.
   *
   * A track's policy is resolved when it registers, which is right for state-driven travel:
   * the same element interrupts the same way all session. A throw is not that — the release
   * velocity wants an inertia policy while the snap back on the same lane wants a spring —
   * and re-registering a track to change its curve would lose the continuity that made
   * launching worth it. Omitted means the track's own policy.
   */
  readonly policy?: Policy;
}

/** One animatable lane with continuity. */
export interface Track {
  readonly name: string;
  /** The value the last sampled frame produced. */
  value(): number;
  /** Units per second at the last sample. */
  velocity(): number;
  /** True when no segment is in flight and the value is the intent. */
  readonly settled: boolean;
  /**
   * Advance one frame: re-segment if the intent changed, then sample. Returns true while
   * a segment is still running, which is the stage's cue to request a frame.
   */
  sample(now: number): boolean;
  /** Use this policy for the next retarget without interrupting the current segment. */
  updatePolicy(policy?: Policy | ResolvedPolicy, role?: PropertyRole, timing?: TimingOverrides): void;
  /** Jump to a value without animating: a gesture moving the target, or reduced motion. */
  jump(to: number): void;
  /**
   * Start travel from a value and a velocity the host measured — the release of a drag.
   *
   * The segment begins on the next frame (so the launch value is what that frame reports) and
   * travels to the intent's target unless `to` names another. It requests a frame by itself:
   * a launch is standing demand, unlike registering a track. Non-finite fields are ignored
   * rather than thrown on, because a pointer stream that produced NaN must not crash the
   * handler that ends a gesture.
   */
  launch(input?: LaunchInput): void;
  /** Notified once per frame with the sampled value. Returns the unsubscribe. */
  subscribe(listener: (value: number) => void): () => void;
}

/** A value computed from other tracks, once per frame, after its inputs. */
export interface DerivedTrack {
  readonly name: string;
  /** The inputs it reads, by name; used to order the pass and to reject cycles. */
  readonly inputs: readonly string[];
  value(): number | string;
}

/** What a stage needs. */
export interface StageOptions {
  /** The loop decisions are taken on. Defaults to the process frame loop. */
  readonly frame?: FrameLoop;
  /** The policy every track on this stage inherits unless it declares its own. */
  readonly policy?: Policy;
  /**
   * Per-property policies, keyed by track name: `x` gets its own curve while
   * `opacity` keeps the stage default. A name absent from the map falls through
   * to `policy`, then to the role default — the same order a spec's own
   * `policy` field already uses.
   */
  readonly policies?: Readonly<Record<string, Policy | ResolvedPolicy>>;
  /**
   * Timing every track inherits: delay before the first play, repeats after it.
   * Unlike `policy` this composes with whatever each track resolves to —
   * including the role defaults — which is what an orchestration stagger needs:
   * children keep their own curves and only their start times fan out.
   */
  readonly timing?: TimingOverrides;
  /** Whether the user asked for reduced motion. Defaults to the runtime environment. */
  readonly reducedMotion?: () => boolean;
  /** A label for diagnostics and test failures. */
  readonly name?: string;
}

/**
 * One element's visual state.
 *
 * The stage is the only thing that writes the element's style, and it writes each
 * property once per frame. It owns the tracks for the element, evaluates them in the
 * compute pass, and flushes them in the write pass — which is what makes "two
 * subsystems fight over one transform" impossible rather than unlikely.
 *
 * One property can be handed to someone else: `claim()` takes a lane away from the
 * stage's own passes, and `adopt()` is how the value the screen reached comes back. The
 * pair exists for acceleration, where the browser owns a composited transform channel
 * for the length of one segment.
 */
export interface Stage {
  readonly element: Element;
  /**
   * Ask the frame loop for a frame because something an intent reads has changed.
   *
   * Registering a job is not standing demand: the loop sleeps when nothing asks. A
   * track that is animating asks from inside its own sample; everything else is the
   * host's job — a component calls this from the effect that reads its state, so the
   * engine never has to poll a signal it does not know about.
   */
  request(): void;
  /** Update future retargets after a host commit; in-flight segments keep their curve. */
  update(options: Pick<StageOptions, "policy" | "policies" | "timing">): void;
  /** Registers a track. Names are unique per stage; a duplicate throws. */
  track(spec: TrackSpec): Track;
  /**
   * Registers a track whose value is CSS text rather than a number: a colour, a
   * unit pair, a complex string. The same lifecycle as `track`, with the value
   * decomposed into numeric lanes underneath (live/bundle.ts).
   *
   * Names share the track namespace, so a property is either numeric or textual
   * for the life of the stage — a host that might write `x: "50%"` registers a
   * value track up front. `claim`/`adopt` do not apply: acceleration only ever
   * takes transform and opacity lanes, which are numeric. A derived value may
   * not read one either: its inputs are numbers.
   */
  valueTrack(spec: ValueTrackSpec): ValueTrack;
  /**
   * Takes a lane away from the stage: while the claim is outstanding, the write pass does
   * not write this channel or property and the track for it does not sample.
   *
   * This is the missing half of "one writer per property". A driver that hands a whole
   * segment to the browser (`createWaapiDriver`) owns that property for the length of the
   * run, so the stage must stop writing it — otherwise the inline style and the animation
   * disagree about who is right, and a later plain write silently loses to the browser's
   * fill. Claiming is by name, so a name with no track is a valid claim: a host may claim a
   * lane before it registers the track, and the claim then applies when the track arrives.
   * The name is the track's name, not the CSS spelling: the writer treats `x` and
   * `translateX` as one lane, but a claim matches one string, so a driver must be handed the
   * name the stage's track has.
   *
   * The claim is counted, not a boolean: twice-claimed returns a second release, and the
   * lane is the stage's again only when the last one runs. Returns the release, which is
   * idempotent — a teardown path that runs twice must not release a claim it no longer
   * holds. Rejected alternative: a non-counted `claim()/release()` pair, which cannot tell
   * "the second animation on this lane finished" apart from the claim "the first one did".
   *
   * Two consequences the host inherits. `settled` still reports the claimed track's own
   * state, so a lane claimed mid-segment reads as unsettled until the run releases and
   * adopts — presence waits for the handover, which is the run's completion, not a lie about
   * the value. And a lane a derived value reads must not be claimed: the derived pass reads
   * the track's last value, which is exactly the disagreement `WaapiRunOptions.pure` refuses
   * to accelerate.
   */
  claim(name: string): () => void;
  /**
   * Takes a value the screen already shows as the track's own, without animating to it.
   *
   * The seam `claim()` needs on the way out: when the browser finishes (or is demoted, or
   * cancelled), the element is on the run's last value while the track still remembers the
   * one before it. Releasing without adopting makes the next state-driven change travel
   * from where the track was — a visible jump at exactly the handover this pair exists to
   * hide. Adoption jumps the track: value and target become `value`, velocity zero, and a
   * segment in flight is dropped, because the motion that was in flight belonged to the
   * browser and is over.
   *
   * It is a separate call rather than a parameter on the release because the release does
   * not know the value: only the owner of the run does, and a claim can also be released
   * with nothing to adopt. Rejected alternative: a `launch()`-shaped adopt with a
   * velocity, which would restart travel in the same call — the handover is "this is where
   * we are", and the host's next state change is what starts the next travel.
   *
   * A name with no track, or a non-finite value from a pointer stream, is ignored: this is
   * called from teardown and demotion paths that must not throw.
   */
  adopt(name: string, value: number): void;
  /** Move a live channel to a gesture's value without starting a new segment. */
  jump(name: string, value: number | string): void;
  /** Registers a derived value. Inputs must already exist; a cycle throws. */
  derived(name: string, inputs: readonly string[], compute: (values: Readonly<Record<string, number>>) => number | string): DerivedTrack;
  /** The last sampled value of a track, or undefined when the stage does not own that name. */
  value(name: string): number | string | undefined;
  /** Writes the current values to the DOM. Runs in the write beat. */
  flush(): void;
  /** The static style for the current intent, with no animation: the server render, reduced motion, a test. */
  present(): Readonly<Record<string, string>>;
  /** Frames the element's current bounding box, through the runtime cache when it has one. */
  readonly rect: () => Rect;
  /** True when every track has settled. */
  readonly settled: boolean;
  /** Removes every track, job and listener. */
  dispose(): void;
}

/** What a writer can be asked to write. */
export interface StyleWriter {
  /** Set a value. Transform channels are composed into one transform; anything else is one property. */
  set(property: string, value: number | string): void;
  /** Write everything that changed since the last flush, in one pass. */
  flush(): void;
  /** The style that would be written next, without writing. Used by present() and tests. */
  peek(): Readonly<Record<string, string>>;
  /** True when a write is pending. */
  readonly dirty: boolean;
  /** Leaves the element as it is. Called on teardown. */
  destroy(): void;
}

/**
 * A whole-element intent: property to value, the shape a host writes.
 *
 * The engine itself deals in one intent per track (a function), which is what keeps a track
 * from re-segmenting when an unrelated property changes. This type is the convenience the
 * adapters and the docs share: this element wants y 240 and opacity 1, and a stage turns it
 * into one track per key.
 */
export type StageIntent = Readonly<Record<string, number | string>>;
