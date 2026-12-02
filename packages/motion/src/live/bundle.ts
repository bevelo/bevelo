// A value track: one logical property whose value is not a number.
//
// A colour, a unit pair or a complex string is several numeric lanes riding one
// template (pure/decompose.ts decides the shape). This module puts one ordinary
// createTrack on each lane, so interruption continuity, launch semantics and
// settle detection are exactly what a number track already does — the bundle
// only owns the decomposition, the re-plan on intent change, and the formatter.
//
// It is deliberately not a Track: Track.value() is a number, and widening that
// contract would push string unions through every consumer that only ever
// animates positions. The stage registers a ValueTrack beside Tracks under the
// same name; the writer already accepts number | string.
//
// @experimental — the shape may change in any minor release.

import { decomposePair } from "../pure/decompose";
import { mixValue, parseValue } from "../pure/values";
import type { KeyframesPolicy, ParsedValue, Policy, PropertyRole, ResolvedPolicy, TimingOverrides } from "../pure/types";
import { createTrack } from "./track";
import type { TrackDeps } from "./track";
import type { Track, TrackSpec } from "./types";
import { isTransformChannel } from "./writer";

/** What a value track needs from its stage — TrackDeps minus the numeric intent. */
export interface ValueTrackDeps extends TrackDeps {
  /** Resolves a pair the pure decomposer cannot share, such as % and calc(). */
  readonly resolve?: (from: string, to: string) => { readonly from: string; readonly to: string } | undefined;
}

export interface ValueKeyframesPolicy extends Omit<KeyframesPolicy, "values"> {
  readonly values: readonly (number | string)[];
}

export interface ValueTrackSpec extends Omit<TrackSpec, "intent" | "keyframes"> {
  /** The host's target as text: "#fff", "10px 4px", "20%". */
  readonly intent: () => string;
  readonly keyframes?: () => ValueKeyframesPolicy | undefined;
}

export interface ValueLaunchInput {
  /** Where the lanes start. Defaults to the current formatted value. */
  readonly value?: string | number;
  /** Where to travel. Defaults to the intent. */
  readonly to?: string | number;
  /** Retimes every lane's travel. Per-lane velocity is not carried (see launch). */
  readonly policy?: Policy;
}

/** A track whose value is CSS text. Same lifecycle as Track, string instead of number. */
export interface ValueTrack {
  readonly name: string;
  /** The formatted value the last sampled frame produced. */
  value(): string;
  /** True when no lane has a segment in flight and the value is the intent. */
  readonly settled: boolean;
  /** Advance one frame: re-plan if the intent changed, then sample every lane. */
  sample(now: number): boolean;
  /** Use this policy for every lane's next retarget. */
  updatePolicy(policy?: Policy | ResolvedPolicy, role?: PropertyRole, timing?: TimingOverrides): void;
  /** Write a value with no travel: parses it and lands every lane. */
  jump(to: string | number): void;
  /** Retarget with travel, per lane. Velocity is per-lane and not caller-set. */
  launch(input?: ValueLaunchInput): void;
  /** Notified once per frame with the formatted value. Returns the unsubscribe. */
  subscribe(listener: (value: string) => void): () => void;
}

interface LanePlan {
  readonly count: number;
  readonly format: (lanes: readonly number[]) => string;
  readonly to: readonly number[];
}

interface TextSequence {
  readonly progress: Track;
  readonly pairs: readonly { readonly from: ParsedValue; readonly to: ParsedValue }[];
  value: string;
}

function sequenceSignature(policy: ValueKeyframesPolicy, revision: string | number | undefined): string {
  return policy.values.join(",") + "|" + (policy.times ?? []).join(",") + "|" + String(policy.durationMs) + "|" + String(policy.ease) + "|" + String(revision);
}

/**
 * Creates a value track. `spec.intent` is read as text; each sample compares it
 * with the last plan's source and, on change, decomposes (current → target)
 * into per-lane targets the lane tracks then chase with full continuity.
 */
export function createValueTrack(spec: ValueTrackSpec, deps?: ValueTrackDeps): ValueTrack {
  // The lane targets the lane tracks read through their intent closures. Mutable
  // on purpose: a re-plan writes it, and the next lane sample sees the new target.
  let laneTargets: readonly number[] = [];
  let plan: LanePlan | undefined;
  let jumpText: string | undefined;
  let finalText: string | undefined;
  let retargeting = false;

  const listeners = new Set<(value: string) => void>();

  // Lanes get policy, reducedMotion and request but never onChange: the stage
  // writes bundle.value() under spec.name, and a lane reporting itself would
  // write a name like "x.0" that is not a property. The bundle's own sample()
  // return value carries the running signal the frame loop needs.
  // Lanes are named "x.0" — a per-property map keyed by the bundle's own name
  // cannot reach them, so the parent's resolved policy is folded into `policy`
  // here, where spec.name is still the real property.
  let lanePolicy = spec.policy ?? deps?.policies?.[spec.name] ?? deps?.policy;
  let laneDeps: TrackDeps | undefined =
    deps === undefined
      ? undefined
      : {
          ...(lanePolicy === undefined ? {} : { policy: lanePolicy }),
          ...(deps.timing === undefined ? {} : { timing: deps.timing }),
          ...(deps.reducedMotion === undefined ? {} : { reducedMotion: deps.reducedMotion }),
          ...(deps.request === undefined ? {} : { request: deps.request }),
        };

  const inferredRole = spec.role ?? (isTransformChannel(spec.name) ? "transform" : undefined);

  /** (Re)creates lane tracks to match a plan's count, keeping existing lanes. */
  const syncLanes = (count: number): void => {
    while (lanes.length < count) {
      const i = lanes.length;
      lanes.push(
        createTrack(
          {
            name: `${spec.name}.${i}`,
            intent: () => laneTargets[i] ?? 0,
            ...(spec.policy === undefined ? {} : { policy: spec.policy }),
            ...(inferredRole === undefined ? {} : { role: inferredRole }),
          },
          laneDeps,
        ),
      );
    }
    if (lanes.length > count) lanes.length = count;
  };

  const lanes: ReturnType<typeof createTrack>[] = [];
  let sequence: TextSequence | undefined;
  const settledFrames = spec.settleKeyframes === true ? spec.keyframes?.() : undefined;
  let playedSequence = settledFrames === undefined ? undefined : sequenceSignature(settledFrames, spec.keyframeRevision?.());

  const startSequence = (policy: ValueKeyframesPolicy): void => {
    const values = policy.values.map(String);
    const pairs = values.slice(1).map((to, index) => {
      const from = values[index] ?? to;
      const pair = decomposePair(parseValue(from), parseValue(to));
      if (pair.kind === "lanes") return { from: parseValue(from), to: parseValue(to) };
      const resolved = deps?.resolve?.(from, to);
      return resolved === undefined
        ? { from: parseValue(from), to: parseValue(to) }
        : { from: parseValue(resolved.from), to: parseValue(resolved.to) };
    });
    const progressPolicy: KeyframesPolicy = {
      ...policy,
      values: values.map((_, index) => index),
    };
    sequence = {
      progress: createTrack({
        name: spec.name + ".keyframes",
        intent: () => Math.max(0, values.length - 1),
        keyframes: () => progressPolicy,
        ...(inferredRole === undefined ? {} : { role: inferredRole }),
      }, laneDeps),
      pairs,
      value: values[0] ?? spec.intent(),
    };
  };

  const sampleSequence = (now: number): boolean => {
    if (sequence === undefined) return false;
    const running = sequence.progress.sample(now);
    const position = Math.min(Math.max(sequence.progress.value(), 0), sequence.pairs.length);
    const index = Math.min(Math.floor(position), Math.max(0, sequence.pairs.length - 1));
    const pair = sequence.pairs[index];
    if (pair !== undefined) sequence.value = String(mixValue(pair.from, pair.to, position - index));
    return running;
  };

  let usedResolver = false;
  const decompose = (fromText: string, targetText: string): ReturnType<typeof decomposePair> => {
    usedResolver = false;
    const pair = decomposePair(parseValue(fromText), parseValue(targetText));
    if (pair.kind !== "jump" || deps?.resolve === undefined) return pair;
    const resolved = deps.resolve(fromText, targetText);
    if (resolved === undefined) return pair;
    const resolvedPair = decomposePair(parseValue(resolved.from), parseValue(resolved.to));
    usedResolver = resolvedPair.kind === "lanes";
    return resolvedPair;
  };

  /** Decompose current→target and push the per-lane targets. Returns the plan. */
  const replan = (targetText: string, overrideFrom?: string): LanePlan | undefined => {
    const hadJump = overrideFrom !== undefined || jumpText !== undefined || plan === undefined;
    const prevCount = plan?.count;
    const fromText = overrideFrom ?? jumpText ?? formatCurrent();
    const pair = decompose(fromText, targetText);
    if (pair.kind === "jump") {
      // No shared shape: the value becomes the target text and every lane freezes
      // where it is. The next re-plan re-syncs lanes through jump() below.
      jumpText = String(pair.value);
      finalText = undefined;
      retargeting = false;
      plan = undefined;
      syncLanes(0);
      return undefined;
    }
    jumpText = undefined;
    finalText = usedResolver ? targetText : undefined;
    retargeting = true;
    laneTargets = pair.to;
    syncLanes(pair.count);
    plan = { count: pair.count, format: pair.format, to: pair.to };
    // Re-sync lane starting values after jumps/shape switches or significant deviation,
    // without calling jump() for small color integer/alpha rounding noise so velocity stays intact.
    const shapeChanged = hadJump || prevCount !== pair.count;
    pair.from.forEach((from, index) => {
      const lane = lanes[index];
      if (lane === undefined) return;
      if (shapeChanged ? lane.value() !== from : Math.abs(lane.value() - from) > 0.5) {
        lane.jump(from);
      }
    });
    return plan;
  };

  const formatCurrent = (): string => {
    if (sequence !== undefined) return sequence.value;
    if (jumpText !== undefined) return jumpText;
    if (plan === undefined) return spec.intent();
    if (!retargeting && finalText !== undefined) return finalText;
    return plan.format(lanes.map((lane) => lane.value()));
  };

  const initialFrames = spec.keyframes?.();
  const initial = initialFrames === undefined || spec.settleKeyframes === true ? spec.intent() : String(initialFrames.values[0] ?? spec.intent());
  const initialPair = decomposePair(parseValue(initial), parseValue(initial));
  if (initialPair.kind === "lanes") {
    laneTargets = initialPair.to;
    plan = { count: initialPair.count, format: initialPair.format, to: initialPair.to };
    syncLanes(initialPair.count);
  } else {
    jumpText = String(initialPair.value);
  }

  let lastIntent = initial;

  const track: ValueTrack = {
    name: spec.name,

    value(): string {
      return formatCurrent();
    },

    get settled(): boolean {
      return sequence?.progress.settled !== false && !retargeting && (jumpText !== undefined || lanes.every((lane) => lane.settled));
    },

    updatePolicy(next?: Policy | ResolvedPolicy, role?: PropertyRole, timing?: TimingOverrides): void {
      lanePolicy = next ?? deps?.policies?.[spec.name] ?? deps?.policy;
      laneDeps = deps === undefined
        ? undefined
        : {
            ...(lanePolicy === undefined ? {} : { policy: lanePolicy }),
            ...(timing === undefined ? {} : { timing }),
            ...(deps.reducedMotion === undefined ? {} : { reducedMotion: deps.reducedMotion }),
            ...(deps.request === undefined ? {} : { request: deps.request }),
          };
      for (const lane of lanes) lane.updatePolicy(lanePolicy, role ?? spec.role, timing);
    },

    sample(now: number): boolean {
      const intent = spec.intent();
      const frames = spec.keyframes?.();
      const signature = frames === undefined ? undefined : sequenceSignature(frames, spec.keyframeRevision?.());
      if (frames !== undefined && signature !== playedSequence) {
        playedSequence = signature;
        lastIntent = intent;
        startSequence(frames);
      } else if (signature === undefined && intent !== lastIntent) {
        lastIntent = intent;
        const currentFrom = sequence !== undefined ? sequence.value : undefined;
        sequence = undefined;
        playedSequence = undefined;
        replan(intent, currentFrom);
      }
      if (sequence !== undefined) {
        const running = sampleSequence(now);
        for (const listener of [...listeners]) listener(sequence.value);
        return running;
      }
      if (jumpText !== undefined) {
        for (const listener of [...listeners]) listener(jumpText);
        return false;
      }
      let running = false;
      for (const lane of lanes) {
        if (lane.sample(now)) running = true;
      }
      if (!running) retargeting = false;
      const value = formatCurrent();
      for (const listener of [...listeners]) listener(value);
      return running;
    },

    jump(to: string | number): void {
      const text = String(to);
      const current = formatCurrent();
      sequence = undefined;
      finalText = undefined;
      retargeting = false;
      const pair = decomposePair(parseValue(current), parseValue(text));
      if (pair.kind === "jump") {
        jumpText = String(pair.value);
        plan = undefined;
        syncLanes(0);
      } else {
        jumpText = undefined;
        laneTargets = pair.to;
        syncLanes(pair.count);
        plan = { count: pair.count, format: pair.format, to: pair.to };
        pair.to.forEach((value, index) => lanes[index]?.jump(value));
      }
      lastIntent = spec.intent();
      const value = formatCurrent();
      for (const listener of [...listeners]) listener(value);
    },

    launch(input?: ValueLaunchInput): void {
      const toText = input?.to === undefined ? spec.intent() : String(input.to);
      const fromText = input?.value === undefined ? formatCurrent() : String(input.value);
      sequence = undefined;
      const pair = decompose(fromText, toText);
      if (pair.kind === "jump") {
        track.jump(pair.value);
        return;
      }
      jumpText = undefined;
      finalText = usedResolver ? toText : undefined;
      retargeting = true;
      laneTargets = pair.to;
      syncLanes(pair.count);
      plan = { count: pair.count, format: pair.format, to: pair.to };
      // Per-lane launch: each lane travels from its own current value+velocity to
      // its own target. A scalar caller velocity cannot be distributed meaningfully
      // across lanes of different units, so it is not accepted — retarget continuity
      // still comes from each lane's measured velocity.
      pair.from.forEach((from, index) => {
        const lane = lanes[index];
        if (lane === undefined) return;
        lane.launch({
          value: from,
          to: pair.to[index] ?? from,
          velocity: lane.velocity(),
          ...(input?.policy === undefined ? {} : { policy: input.policy }),
        });
      });
      deps?.request?.();
    },

    subscribe(listener: (value: string) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  return track;
}
