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
import type { Policy, PropertyRole, ResolvedPolicy } from "../pure/types";

/** What a track needs to run. */
export interface TrackSpec {
  /** The property it drives: a transform channel (x, scale), or a CSS property (opacity). */
  readonly name: string;
  /** The desired value right now. Read once per frame; a change re-segments from continuity. */
  readonly intent: () => number;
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
  /** Registers a track. Names are unique per stage; a duplicate throws. */
  track(spec: TrackSpec): Track;
  /** Registers a derived value. Inputs must already exist; a cycle throws. */
  derived(name: string, inputs: readonly string[], compute: (values: Readonly<Record<string, number>>) => number | string): DerivedTrack;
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
export type StageIntent = Readonly<Record<string, number>>;
