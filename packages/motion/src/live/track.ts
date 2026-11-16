// A track: one animatable lane with continuity.
//
// It remembers the three things host state cannot: the value on screen, the velocity
// behind it, and the segment in flight. Every frame it asks its intent what the value
// should be; a change re-segments from (value, velocity), which is what makes an
// interruption continuous instead of a restart.

import { resolvePolicy } from "../pure/policy";
import { instantSegment } from "../pure/segment";
import type { Policy, ResolvedPolicy, Segment, SegmentInput } from "../pure/types";
import type { Track, TrackSpec } from "./types";
import { isTransformChannel } from "./writer";

/** What a track needs from its stage. */
export interface TrackDeps {
  /** The stage's policy, inherited when the spec has none. */
  readonly policy?: Policy;
  /** Whether the user asked for reduced motion; positional travel lands instead. */
  readonly reducedMotion?: () => boolean;
  /** Called after each sample, with the track, so the stage can write and schedule. */
  readonly onChange?: (track: Track) => void;
}

/** Creates a track from a spec. The stage registers it and samples it once per frame. */
export function createTrack(spec: TrackSpec, deps?: TrackDeps): Track {
  // Resolved once, at registration. Rejected alternative: parse the policy inside
  // sample(), which costs a switch per property per frame and makes the role default
  // depend on when the track was first sampled rather than on its declaration.
  const policy: ResolvedPolicy = resolvePolicy(spec.policy ?? deps?.policy, spec.role);
  const reducedMotion = deps?.reducedMotion;
  const onChange = deps?.onChange;

  // Positional travel is what reduced motion removes: a translate or a scale that
  // travels reads as motion, while an opacity or a colour curve does not. Rejected
  // alternative: make every property instant under reduced motion, which deletes the
  // crossfade that is often the only cue left that something changed.
  const positional =
    spec.role === "transform" ||
    spec.role === "scale" ||
    (spec.role === undefined && isTransformChannel(spec.name));

  const build = (input: SegmentInput): Segment =>
    positional && reducedMotion?.() === true ? instantSegment(input) : policy.build(input);

  // Start where the intent is: mounting is not an animation. Rejected alternative:
  // start at 0 and segment to the intent, which is Motion's "initial" special case and
  // makes the first paint travel in from the top-left corner.
  let target = spec.intent();
  let value = target;
  let velocity = 0;
  let segment: Segment | undefined;
  let startedAt = 0;
  const listeners = new Set<(value: number) => void>();

  const track: Track = {
    name: spec.name,

    value(): number {
      return value;
    },

    velocity(): number {
      return velocity;
    },

    get settled(): boolean {
      return segment === undefined;
    },

    sample(now: number): boolean {
      const intent = spec.intent();
      if (intent !== target) {
        target = intent;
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
          // Land exactly on the target. A spring's last sample is asymptotically close
          // but not equal, so the landing is assigned rather than sampled: a value with
          // a 1e-9 shortfall makes present() and the last frame disagree, and every
          // later equality check fails for no visible reason.
          value = target;
          velocity = 0;
          segment = undefined;
        } else {
          const evaluated = segment.at(elapsed);
          value = evaluated.value;
          velocity = evaluated.velocity;
          running = true;
        }
      }

      onChange?.(track);
      for (const listener of listeners) listener(value);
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
