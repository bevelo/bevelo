// A track: one animatable lane with continuity.
//
// It remembers the three things host state cannot: the value on screen, the velocity
// behind it, and the segment in flight. Every frame it asks its intent what the value
// should be; a change re-segments from (value, velocity), which is what makes an
// interruption continuous instead of a restart.
//
// @experimental — may change in any minor release.

import { resolvePolicy } from "../pure/policy";
import { instantSegment } from "../pure/segment";
import type { Policy, PropertyRole, ResolvedPolicy, Segment, SegmentInput, TimingOverrides } from "../pure/types";
import type { LaunchInput, Track, TrackSpec } from "./types";
import { isTransformChannel } from "./writer";

/** What a track needs from its stage. */
export interface TrackDeps {
  /** The stage's policy, inherited when the spec has none. */
  readonly policy?: Policy | ResolvedPolicy;
  /** The stage's per-property policies, consulted before `policy`. */
  readonly policies?: Readonly<Record<string, Policy | ResolvedPolicy>>;
  /** The stage's orchestration timing, applied on top of the resolved policy. */
  readonly timing?: TimingOverrides;
  /** Whether the user asked for reduced motion; positional travel lands instead. */
  readonly reducedMotion?: () => boolean;
  /** Called after each sample, with the track, so the stage can write and schedule. */
  readonly onChange?: (track: Track) => void;
  /**
   * Asks the stage for a frame. `launch()` needs it: a release that starts travel is standing
   * demand, and unlike a sample there is no compute pass to notice it.
   */
  readonly request?: () => void;
}

/** Keyframes signature shared by scalar and value tracks. */
export function keyframeSignature(
  policy: {
    readonly values: readonly (number | string)[];
    readonly times?: readonly number[];
    readonly durationMs?: number;
    readonly ease?: unknown;
  },
  revision: string | number | undefined,
): string {
  return (
    policy.values.join(",") +
    "|" +
    (policy.times ?? []).join(",") +
    "|" +
    String(policy.durationMs) +
    "|" +
    String(policy.ease) +
    "|" +
    String(revision)
  );
}

/** Creates a track from a spec. The stage registers it and samples it once per frame. */
export function createTrack(spec: TrackSpec, deps?: TrackDeps): Track {
  // Resolved once, at registration. Rejected alternative: parse the policy inside
  // sample(), which costs a switch per property per frame and makes the role default
  // depend on when the track was first sampled rather than on its declaration.
  let timing = deps?.timing;
  let policy: ResolvedPolicy = resolvePolicy(
    spec.policy ?? deps?.policies?.[spec.name] ?? deps?.policy,
    spec.role,
    timing,
  );
  let activePolicy: ResolvedPolicy = policy;
  const reducedMotion = deps?.reducedMotion;
  const onChange = deps?.onChange;
  const request = deps?.request;

  // Positional travel is what reduced motion removes: a translate or a scale that
  // travels reads as motion, while an opacity or a colour curve does not. Rejected
  // alternative: make every property instant under reduced motion, which deletes the
  // crossfade that is often the only cue left that something changed.
  const positional =
    spec.role === "transform" ||
    spec.role === "scale" ||
    (spec.role === undefined && isTransformChannel(spec.name));

  const buildWith = (chosen: ResolvedPolicy, input: SegmentInput): Segment =>
    positional && reducedMotion?.() === true ? instantSegment(input) : chosen.build(input);

  const build = (input: SegmentInput): Segment => buildWith(policy, input);

  /**
   * A number from the host, or the fallback.
   *
   * A pointer stream can hand a handler a NaN velocity — a coalesced event whose previous
   * sample was dropped, a zero-length interval — and a NaN velocity poisons every later
   * sample of the segment, so the element simply disappears. Ignoring the field is the
   * choice that keeps the gesture's end from being a crash or a vanishing element.
   */
  const finiteOr = (candidate: number | undefined, fallback: number): number =>
    candidate !== undefined && Number.isFinite(candidate) ? candidate : fallback;

  // Start where the intent is: mounting is not an animation. Rejected alternative:
  // start at 0 and segment to the intent, which is Motion's "initial" special case and
  // makes the first paint travel in from the top-left corner.
  let target = spec.intent();
  let value = target;
  let velocity = 0;
  let segment: Segment | undefined;
  let startedAt = 0;
  // A launch is armed now and started on the next frame, so the frame that starts it reports
  // the launch value rather than a value already advanced by however long the handler took.
  let armed:
    | {
        readonly from: number;
        readonly to: number;
        readonly velocity: number;
        readonly policy: ResolvedPolicy;
      }
    | undefined;
  // The intent value at the moment of a launch whose `to` differs from it. While the host's
  // intent still reads that value, the launch's target holds: otherwise the very next frame
  // would re-target to the intent and the throw would be cancelled by the state that started it.
  // A host that really re-targets changes the intent, which releases the lock through the
  // ordinary interruption path.
  let launchLock: number | undefined;
  const listeners = new Set<(value: number) => void>();

  const initialKeyframes = spec.settleKeyframes === true ? spec.keyframes?.() : undefined;
  let keyframesSignature =
    initialKeyframes === undefined ? undefined : keyframeSignature(initialKeyframes, spec.keyframeRevision?.());

  const track: Track = {
    name: spec.name,

    value(): number {
      return value;
    },

    velocity(): number {
      return velocity;
    },

    get settled(): boolean {
      // An armed launch is travel that has not started yet, so it is not settled: presence and
      // the stage's hint both read this, and calling a released throw "at rest" for one frame
      // is how a will-change hint gets cleared mid-flight.
      return segment === undefined && armed === undefined;
    },

    updatePolicy(next?: Policy | ResolvedPolicy, role?: PropertyRole, nextTiming?: TimingOverrides): void {
      timing = nextTiming;
      policy = resolvePolicy(next, role ?? spec.role, timing);
      if (segment === undefined) activePolicy = policy;
    },

    sample(now: number): boolean {
      if (armed !== undefined) {
        // The launch's own segment, started at elapsed 0 on this frame. It is built here rather
        // than in launch() because a segment needs a start time, and the only clock this track
        // trusts is the one the frame hands it.
        activePolicy = armed.policy;
        segment = buildWith(armed.policy, {
          from: armed.from,
          to: armed.to,
          velocity: armed.velocity,
        });
        startedAt = now;
        armed = undefined;
      }

      const intent = spec.intent();
      const heldByLaunch = launchLock !== undefined && intent === launchLock;
      // Keyframes are checked before the plain retarget: a sequence whose last
      // stop equals the current target changes nothing about `intent`, so the
      // signature — not the target — is what decides a replay. The segment
      // ignores `input` and plays the stops absolutely, landing on the last.
      const keyframes = spec.keyframes?.();
      const signature = keyframes === undefined ? undefined : keyframeSignature(keyframes, spec.keyframeRevision?.());
      if (signature !== undefined && signature !== keyframesSignature) {
        keyframesSignature = signature;
        target = intent;
        launchLock = undefined;
        activePolicy = resolvePolicy(keyframes, spec.role, timing);
        segment = buildWith(activePolicy, {
          from: value,
          to: target,
          velocity,
        });
        startedAt = now;
      } else if (intent !== target && !heldByLaunch) {
        target = intent;
        launchLock = undefined;
        keyframesSignature = undefined;
        activePolicy = policy;
        // The whole interruption story: a new segment starts from where the element is
        // and how fast it is already moving. Rejected alternative: restart from the
        // last landed value, which is what re-targeting without reading the velocity
        // does and produces the visible snap back to the previous stop.
        segment = build({ from: value, to: target, velocity });
        startedAt = now;
      }

      let running = false;
      if (segment !== undefined) {
        const elapsed = now - startedAt;
        if (segment.done(elapsed)) {
          // A reverse repetition may end at the start rather than the target. Read the
          // actual endpoint; only an ordinary spring's asymptotic landing is pinned to
          // its target so present() and the last frame still agree exactly.
          const finalValue = segment.at(segment.durationMs).value;
          const restDist = activePolicy.kind === "spring" ? Math.max(0.001, activePolicy.restDistance ?? 0) : 0.001;
          value = activePolicy.kind === "spring" && Math.abs(finalValue - target) <= restDist + 1e-9
            ? target
            : finalValue;
          velocity = 0;
          segment = undefined;
          launchLock = undefined;
        } else {
          const evaluated = segment.at(elapsed);
          value = evaluated.value;
          velocity = evaluated.velocity;
          running = true;
        }
      }

      onChange?.(track);
      if (listeners.size === 1) {
        for (const listener of listeners) listener(value);
      } else if (listeners.size > 1) {
        for (const listener of Array.from(listeners)) listener(value);
      }
      return running;
    },

    jump(to: number): void {
      // A gesture moving its own target: the value is where the pointer is and there is
      // no travel to interpolate. Velocity is zeroed because the next re-segment must
      // not inherit the speed of a gesture that has ended.
      value = to;
      target = to;
      velocity = 0;
      segment = undefined;
      // A gesture taking the value back disarms a launch it never let happen: left armed, the
      // next frame would start travel from a value the pointer has already moved past.
      armed = undefined;
      launchLock = undefined;
    },

    launch(input?: LaunchInput): void {
      const requested = input ?? {};
      const nextValue = finiteOr(requested.value, value);
      const nextVelocity = finiteOr(requested.velocity, 0);
      const nextTarget = finiteOr(requested.to, spec.intent());

      value = nextValue;
      velocity = nextVelocity;
      target = nextTarget;

      if (positional && reducedMotion?.() === true) {
        // Reduced motion lands the travel the same way the sample pass does when an intent
        // changes: the element appears at its destination with no travel, so the value becomes
        // the target rather than staying where the gesture released it. The velocity is
        // dropped with it, because a landed value has none and reporting one would make the
        // next launch inherit a motion that never happened.
        value = nextTarget;
        velocity = 0;
        armed = undefined;
        segment = undefined;
        onChange?.(track);
        request?.();
        return;
      }

      // Armed, not started: the segment needs the frame's clock, and starting it here would
      // measure elapsed time from however long the release handler took.
      armed = {
        from: nextValue,
        to: nextTarget,
        velocity: nextVelocity,
        // Resolved at launch, not at registration: this is the one place a track's curve is a
        // property of the gesture rather than of the element.
        policy:
          requested.policy === undefined ? policy : resolvePolicy(requested.policy, spec.role),
      };
      // Only a launch that names its own destination needs the lock: when `to` is the intent
      // they already agree, and holding a lock on an agreed value would hide a real re-target.
      launchLock = nextTarget === spec.intent() ? undefined : spec.intent();
      request?.();
    },

    subscribe(listener: (value: number) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  return track;
}

export type { Policy, ResolvedPolicy, Track, TrackSpec };
