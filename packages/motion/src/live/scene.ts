// A scene: the elements that share one layout space, and the one pass that turns a DOM
// change into layout animation.
//
// commit() is First/Last/Invert/Play in one synchronous sequence, with the engine's
// additions where the recipe is not enough:
//
//   cancel in-flight projections -> measure -> run() -> measure -> invert
//   -> animate every channel to identity -> resolve on landing
//
// Four decisions shape the file.
//
// 1. The inverting transform is written synchronously, inside the host's commit call.
//    Deferring it to the next frame is exactly the one frame of jump FLIP exists to hide.
//
// 2. A projection in flight is a transform, not a second source of truth. The next commit
//    measures the *painted* box of an element that is mid-projection (ignoreTransform:
//    false) and the layout box of everything else, so the new motion starts where the last
//    one had got to and lands on a box it can trust. Rejected alternative: a projection
//    node tree, which a library needs when it cannot know which elements will move; a
//    scene is declared, so its members are known.
//
// 3. Modes are declared per element, never inferred. "position" (the default) translates
//    only, so text is never stretched; "size" translates and scales, and a position child
//    counter-scales its nearest sized ancestor about the ancestor's origin, so its size
//    and its place both stay put; "shared" matches two elements across one commit, so the
//    arriving one starts on the leaving one's box and crossfades in.
//
// 4. Measurement is the runtime cache's job, always. Invalidating before each pass is the
//    point, not an optimisation: the cache is stale by design, and a scene that read a
//    rect from before its own run() would invert the wrong distance. An element whose
//    layout box cannot be derived (a rotated, skewed or zero-scaled one) is skipped and
//    counted as settled: the runtime says so through canMeasureLayout, and a documented
//    limit beats a plausible wrong box.
//
// 5. "At rest" is `!projecting && !frozen`, not `!projecting`. A cancel({ land: false })
//    stops the flight and deliberately leaves the offset on the element, so the scene is
//    idle — no projection, settled() answered, the loop asleep — while a transform is
//    still being held. `frozen` is that state made queryable: a caller that reads "not
//    projecting" as "on its layout box" loses the held offset silently, and the flag is
//    the one-word fix. The alternative was making a freeze impossible, which deletes a
//    real thing a host asks for (hold the picture while something else drives the
//    transition); the other alternative was a mode flag the caller must remember, which is
//    the same flag with worse ergonomics.
//
// @experimental — may change in any minor release.

import { canMeasureLayout, createRectCache, environmentOf } from "@bevelo/runtime";
import type { FrameLoop, Rect, RectCache } from "@bevelo/runtime";
import { linear } from "../easing";
import type { Easing } from "../easing";
import { resolvePolicy } from "../pure/policy";
import { keyframesSegment } from "../pure/segment";
import type { Policy, ResolvedPolicy, Segment } from "../pure/types";
import type { StyleWriter } from "./types";
import { createStyleWriter } from "./writer";

/** How a registered element takes part in a commit. */
export type SceneMode = "position" | "size" | "shared";

/** What one registration declares. */
export interface SceneRegisterOptions {
  /**
   * How the element moves. Defaults to "position": a translate is exact in any containing
   * block, while a scale needs a correction for everything inside it — so it is opt-in.
   */
  readonly mode?: SceneMode;
  /**
   * The name two elements are matched by across one commit, required by "shared".
   *
   * The leaving element has to actually leave during the commit — removed from the
   * document or unregistered inside run() — because that is what makes it the one whose
   * box the arrival takes, without the scene guessing from geometry.
   */
  readonly sharedId?: string;
}

/** What a scene needs. */
export interface SceneOptions {
  /** The loop projections are sampled on. Required, like a group's: a scene has no element to inherit one from. */
  readonly frame: FrameLoop;
  /** The policy every projection inherits. Defaults to the house policy for the role. */
  readonly policy?: Policy;
  /** Whether the user asked for reduced motion. Defaults to the runtime environment. */
  readonly reducedMotion?: () => boolean;
  /** How long the shared crossfade takes. Defaults to 300 ms; the morph itself follows the policy. */
  readonly crossfadeMs?: number;
  /**
   * The cache projections are measured through. Defaults to one of the scene's own; a host
   * that already measured this layout (a sortable space, a drop target) shares its cache
   * rather than measuring the same elements twice.
   */
  readonly cache?: RectCache;
  /** A label for diagnostics and test failures. */
  readonly name?: string;
}

/**
 * What a public cancel does with the elements it stops.
 *
 * The default lands, because "stop animating this projection" almost always means "and let
 * the element be where it really is". Holding the picture is the exception, so it is the
 * opt-in: a host that pauses a transition needs the written offset to survive, and writing
 * identity there would be the jump the pause existed to avoid.
 */
export interface SceneCancelOptions {
  /**
   * true (the default): every channel lands on its identity value, so the element sits at its real
   * layout position and the next commit measures a clean box.
   * false: the projection freezes where it is, leaving the written offset in place — the caller is
   * saying "hold this picture", the way a paused transition should.
   */
  readonly land?: boolean;
}

/**
 * A layout space: the elements registered in it, and the one pass that animates a change.
 *
 * The scene owns every registered element's transform (and the transform-origin a scale
 * needs), because one writer per element is the rule the whole live layer exists to keep.
 */
export interface Scene {
  /**
   * Adds an element under `id`. The scene does not own the element: the host unregisters
   * it (or unmounts it) and the scene never removes anything from the document itself.
   */
  register(id: string, element: Element, options?: SceneRegisterOptions): void;
  /**
   * Drops an element. An element the host keeps is left at its layout position rather than
   * on the last written offset, so reusing it elsewhere is safe. Unknown ids are ignored:
   * teardown paths call this twice and a throw there is a crash during unmount.
   */
  unregister(id: string): void;
  /**
   * The whole pass: measure, run the host's synchronous DOM change, measure, invert, and
   * animate every channel to identity. Resolves when every projection has landed; a commit
   * that starts nothing resolves at once.
   *
   * A commit issued while another is in flight supersedes it (the elements start from their
   * painted boxes), and both promises resolve when the scene as a whole lands. A run() that
   * throws propagates synchronously and leaves the scene idle.
   */
  commit(run: () => void): Promise<void>;
  /** True while at least one projection is travelling. */
  readonly projecting: boolean;
  /**
   * True while at least one element holds a frozen offset from `cancel({ land: false })`.
   *
   * The state this makes visible: after a freeze the scene is idle — `projecting` is false,
   * `settled()` has answered, the loop is asleep — and a transform is still on an element.
   * A host's "is anything moving?" guard must therefore read `!projecting && !frozen`;
   * `!projecting` alone is "nothing is travelling", which is a weaker claim. It is a scene
   * level answer rather than per-element because a freeze is always taken for a group of
   * elements at once (the cancel), and a host asking "may I take this picture down?" asks
   * about the picture.
   *
   * Derived from the registration flags rather than a counter beside them: a second copy of
   * "how many are frozen" is state that can drift, and this is one scan of a small map.
   * Rejected alternative: `frozenIds` — an array that would be allocated per read, for a
   * question no current host asks; the ids are the host's own, since it registered them.
   */
  readonly frozen: boolean;
  /**
   * Resolves when nothing is projecting, immediately when nothing is. This is presence's
   * question ("may I unmount this yet?") asked of a whole layout space instead of one
   * element's tracks.
   *
   * A frozen scene resolves at once: a held picture is not travelling, and a presence
   * machine waiting on this must not wait forever for a flight that was cancelled on
   * purpose. "At rest" is `!projecting && !frozen` — see `frozen`.
   */
  settled(): Promise<void>;
  /**
   * Stops every projection now. Resolves the `settled()`/commit promises that were waiting,
   * and leaves the scene idle. A cancel with nothing projecting does nothing.
   *
   * The next commit starts from the painted box either way: a landed element has no offset
   * left to measure, a frozen one does — and the scene remembers it froze rather than
   * assuming the element is at rest on its layout box.
   *
   * Rejected alternative: an `immediately` flag on commit(), which would thread "stop the
   * last motion" through the call that starts the next one, for every host that never
   * cancels anything.
   */
  cancel(options?: SceneCancelOptions): void;
  /** Stops writing and leaves the elements as they are. Nothing is cancelled into a jump. */
  dispose(): void;
}

/**
 * The scene an element belongs to, for the one-element-one-scene rule.
 *
 * A module-level WeakMap rather than a check inside one scene, because the bug it prevents
 * is two scenes writing one element's transform — visible as an element that teleports to
 * the top-left mid-gesture. Rejected alternative: documenting the rule, which still lets
 * one element be claimed by two scenes.
 */
const OWNERS = /* @__PURE__ */ new WeakMap<Element, string>();

/** The channels a projection can drive. A closed union, so a typo is a type error. */
type ChannelName = "x" | "y" | "scaleX" | "scaleY" | "opacity";

/** The value each channel has once its projection has landed. */
const IDENTITY: Readonly<Record<ChannelName, number>> = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
};

/** How long a shared crossfade takes when the scene is given none. */
const DEFAULT_CROSSFADE_MS = 300;

/**
 * The crossfade's first-half curve: fast out of the gate, then a slow tail. Not added to
 * `../easing` because nothing else in the package wants a circ curve, and an exported curve
 * is a compatibility promise.
 */
const circOut: Easing = (progress: number): number => Math.sqrt(1 - (1 - progress) ** 2);

/**
 * The arrival's opacity: circOut to the 0.95 knee at the halfway point, then linear to 1.
 *
 * Asymmetric on purpose — the arrival is disguised while the eye is still on where the old
 * element was, and the last five percent reads as already arrived. The design's "linear to
 * 0.95" is read as the knee here, because an opacity that landed at 0.95 and stopped would
 * leave a permanently translucent element. Rejected alternative: one symmetric fade over
 * the whole duration, which reads as a cross-dissolve rather than as a morph.
 */
function crossfadeSegment(durationMs: number): Segment {
  return keyframesSegment(
    {
      type: "keyframes",
      values: [0, 0.95, 1],
      times: [0, 0.5, 1],
      ease: [circOut, linear],
      durationMs,
    },
    { from: 0, to: 1, velocity: 0 },
  );
}

/**
 * The reduced-motion answer a scene uses when it is given none: one environment per
 * process, the same rule and the same reason as the stage's — a matchMedia per scene is the
 * five-copies problem the runtime package exists to delete.
 */
function inheritedReducedMotion(): boolean {
  return environmentOf().reducedMotion();
}

/** One channel of one projection: a segment from the inverting value to its identity. */
interface ChannelRun {
  readonly name: ChannelName;
  readonly from: number;
  readonly to: number;
  readonly segment: Segment;
}

/**
 * What it takes to make one element look like it is still where it was, while it is laid
 * out where the commit put it.
 *
 * A zero-sized axis cannot be scaled — any ratio would be infinite — so that axis reports
 * 1 and the element simply appears at its new size on that axis.
 */
interface Inversion {
  /** The layout box the commit produced; a counter-scale needs it relative to its ancestor. */
  readonly to: Rect;
  readonly dx: number;
  readonly dy: number;
  readonly scaleX: number;
  readonly scaleY: number;
  /** True for a shared arrival: it also fades in. */
  readonly crossfade: boolean;
}

/** One element's projection in flight. */
interface Projection {
  readonly registration: Registration;
  readonly channels: readonly ChannelRun[];
  readonly startedAt: number;
  /** The sized ancestor whose scale this element counter-scales, when it has one. */
  readonly counter: Registration | null;
  /**
   * What every channel is worth this frame. The counter's channels are derived from the
   * ancestor's live scale rather than segmented, which is why the write job reads this map
   * instead of recomputing the segments.
   */
  readonly values: Map<ChannelName, number>;
  /** True while this projection's own segments are still travelling. */
  travelling: boolean;
  /** True while anything is still moving: the segments, or the counter's ancestor. */
  running: boolean;
}

/** One registered element and the state the scene keeps for it. */
interface Registration {
  readonly id: string;
  readonly element: Element;
  readonly mode: SceneMode;
  readonly sharedId: string | undefined;
  readonly writer: StyleWriter;
  /** The projection in flight; null when the element is at rest. */
  projection: Projection | null;
  /** The channels the last projection drove, so a cancel can land them at identity. */
  channels: readonly ChannelName[];
  /** The velocities a running projection had when it was interrupted, by channel. */
  velocities: ReadonlyMap<ChannelName, number>;
  /** True when the scene wrote transform-origin so landing cleans it back up. */
  wroteOrigin: boolean;
  /**
   * True when a projection was stopped by cancel({ land: false }) and its offset is still on
   * the element. A frozen element is not projecting, but it is not at its layout position
   * either, so the next commit has to measure its painted box: this flag is why that
   * difference survives a frame in which nothing is animating.
   */
  frozen: boolean;
}

const NO_VELOCITIES: ReadonlyMap<ChannelName, number> = /* @__PURE__ */ new Map();

/** A sized ancestor a position child counter-scales, and the box its origin sits on. */
interface SizedAncestor {
  readonly registration: Registration;
  readonly to: Rect;
}

/** Creates a scene. One scene per layout space; the caller owns disposal. */
export function createScene(options: SceneOptions): Scene {
  const frame = options.frame;
  const label = options.name === undefined ? "scene" : "scene:" + options.name;
  const cache = options.cache ?? createRectCache();
  const ownsCache = options.cache === undefined;
  const reducedMotion = options.reducedMotion ?? inheritedReducedMotion;
  const crossfadeMs = requireWait("crossfadeMs", options.crossfadeMs ?? DEFAULT_CROSSFADE_MS);

  // Resolved once, per role: a translate and a scale want different default springs, and
  // resolving them per commit would turn a declaration into a per-frame decision.
  const translatePolicy = resolvePolicy(options.policy, "transform");
  const scalePolicy = resolvePolicy(options.policy, "scale");

  const registrations = new Map<string, Registration>();
  const byElement = new Map<Element, Registration>();
  /** Projections in flight, keyed by the element they belong to. */
  const projections = new Map<Registration, Projection>();
  /** Writers whose last write was their landing, so one quiet flush clears will-change. */
  const landedWriters = new Set<StyleWriter>();
  /** Resolvers for every commit (or settled()) promise that has not been answered yet. */
  let waiting: (() => void)[] = [];
  let committing = false;
  let disposed = false;

  const assertLive = (operation: string): void => {
    if (disposed) throw new Error(label + ": cannot " + operation + " after dispose");
  };

  function requireWait(name: string, value: number): number {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(label + ": " + name + " must be finite and >= 0, received " + String(value));
    }
    return value;
  }

  function requireMode(mode: SceneMode): SceneMode {
    if (mode !== "position" && mode !== "size" && mode !== "shared") {
      throw new TypeError(label + ': unknown mode "' + String(mode) + '"');
    }
    return mode;
  }

  /** Answers every promise handed out while the scene was not idle. */
  function finish(): void {
    if (waiting.length === 0) return;
    const pending = waiting;
    waiting = [];
    for (const resolve of pending) resolve();
  }

  /** The box the element is showing: the painted box mid-projection, the layout box otherwise. */
  function measureDisplayed(registration: Registration, projecting: boolean): Rect {
    return projecting
      ? cache.read(registration.element, { ignoreTransform: false })
      : cache.read(registration.element);
  }

  /**
   * Stops a projection without touching the style. The painted box it leaves behind is
   * exactly the "before" measurement the next projection needs, and clearing the transform
   * here would be the jump interruption exists to avoid. Rejected alternative: snapping to
   * identity first, which measures the layout box and produces a visible seam.
   */
  function cancelProjection(registration: Registration): void {
    const projection = registration.projection;
    if (projection === null) return;
    // The velocity each channel already had, so the next segment inherits it: an
    // interruption that restarts from zero velocity reads as a brake at the seam.
    const elapsed = frame.scheduler.now() - projection.startedAt;
    const velocities = new Map<ChannelName, number>();
    for (const channel of projection.channels) {
      velocities.set(channel.name, channel.segment.at(elapsed).velocity);
    }
    registration.velocities = velocities;
    registration.projection = null;
    projections.delete(registration);
  }

  function clearOrigin(registration: Registration): void {
    if (!registration.wroteOrigin) return;
    registration.wroteOrigin = false;
    (registration.element as HTMLElement).style?.removeProperty("transform-origin");
  }

  /**
   * Writes identity for the channels the last projection drove, so an element whose motion
   * was cancelled into "nothing to animate" is not left on the last offset. Channels the
   * scene never wrote are not touched: writing opacity 1 over a host's CSS opacity would be
   * exactly the kind of outside ownership this writer exists to prevent.
   */
  function land(registration: Registration): void {
    const channels = registration.channels;
    // Identity means the element is showing its layout box again, so a frozen offset, if
    // there was one, is over.
    registration.frozen = false;
    clearOrigin(registration);
    if (channels.length === 0) return;
    registration.channels = [];
    registration.velocities = NO_VELOCITIES;
    for (const name of channels) registration.writer.set(name, IDENTITY[name]);
    registration.writer.flush();
    landedWriters.add(registration.writer);
    frame.request();
  }

  /**
   * The counter channels, recomputed from the ancestor's live scale.
   *
   * Two effects, both from one idea: a child scaled by 1/s about the ancestor's origin is
   * unaffected by the ancestor's scale. Its own translate is divided by that scale because
   * the translate is applied inside the ancestor's scaled space — without the division the
   * child would travel further than its delta while the ancestor is scaled. Rejected
   * alternative: counter-scaling about the child's own top-left, which fixes text thickness
   * but lets the child drift by its offset from the ancestor's top-left for the whole flight.
   */
  function applyCounters(): void {
    for (const projection of projections.values()) {
      const counter = projection.counter;
      if (counter === null) continue;
      const ancestor = counter.projection;
      const rawX = ancestor === null ? 1 : ancestor.values.get("scaleX") ?? 1;
      const rawY = ancestor === null ? 1 : ancestor.values.get("scaleY") ?? 1;
      // A zero scale would divide the child into infinity; one is the honest stand-in, and
      // the scene never writes a zero scale of its own.
      const scaleX = rawX === 0 ? 1 : rawX;
      const scaleY = rawY === 0 ? 1 : rawY;
      projection.values.set("scaleX", 1 / scaleX);
      projection.values.set("scaleY", 1 / scaleY);
      const x = projection.values.get("x");
      if (x !== undefined) projection.values.set("x", x / scaleX);
      const y = projection.values.get("y");
      if (y !== undefined) projection.values.set("y", y / scaleY);
    }
  }

  /**
   * Samples every projection for this frame. Two passes: every own segment first, then the
   * counter channels, so a child never divides by a scale its ancestor has not sampled yet.
   */
  function sample(now: number): void {
    for (const projection of projections.values()) {
      const elapsed = now - projection.startedAt;
      let travelling = false;
      for (const channel of projection.channels) {
        if (channel.segment.done(elapsed)) {
          projection.values.set(channel.name, channel.to);
          continue;
        }
        projection.values.set(channel.name, channel.segment.at(elapsed).value);
        travelling = true;
      }
      projection.travelling = travelling;
    }
    applyCounters();
    const resolved = new Set<Projection>();
    const resolveRunning = (p: Projection): boolean => {
      if (resolved.has(p)) return p.running;
      resolved.add(p);
      const ancestor = p.counter === null ? null : p.counter.projection;
      // A counter child stays alive while its ancestor travels, even after its own channels
      // have landed: its scale is only identity once the ancestor's scale is.
      p.running = p.travelling || (ancestor !== null && resolveRunning(ancestor));
      return p.running;
    };
    let travelling = false;
    for (const projection of projections.values()) {
      if (resolveRunning(projection)) travelling = true;
    }
    if (travelling) frame.request();
  }

  /**
   * The compute half of a frame. Sampling is pure arithmetic (the segments are closed form
   * and the counter reads values the same pass produced), so it belongs in the compute
   * pass; the write pass is the only place that assigns style.
   */
  const sampleJob = frame.job({
    kind: "compute",
    beat: "sample",
    name: label + ":sample",
    run: (now: number): void => {
      if (disposed || projections.size === 0) return;
      sample(now);
    },
  });

  /**
   * The write half: every projection's values into its own writer, one flush each, then the
   * finished ones are dropped. A finished projection's last sampled values are already identity
   * (segments land on their target and counters land on 1), so landing needs no write.
   */
  const writeJob = frame.job({
    kind: "write",
    beat: "write",
    name: label + ":write",
    run: (): void => {
      if (landedWriters.size > 0) {
        for (const writer of landedWriters) writer.flush();
        landedWriters.clear();
      }
      if (disposed || projections.size === 0) return;
      let wrote = false;
      const landed: Registration[] = [];
      for (const [registration, projection] of projections) {
        for (const [name, value] of projection.values) registration.writer.set(name, value);
        if (registration.writer.dirty) wrote = true;
        registration.writer.flush();
        if (!projection.running) landed.push(registration);
      }
      for (const registration of landed) {
        projections.delete(registration);
        registration.projection = null;
        registration.channels = [];
        clearOrigin(registration);
        landedWriters.add(registration.writer);
      }
      // The landing frame wrote, so one more frame is owed: its empty flush is what clears
      // the compositor hint. Rejected alternative: clearing it here, which leaves the hint
      // of the frame that still moved.
      if (wrote || landed.length > 0) frame.request();
      if (projections.size === 0) finish();
    },
  });

  // Registering a job is itself one frame (frame.ts's rule), and it is the last frame a
  // scene spends until a commit or a projection asks for another.
  frame.request();

  /**
   * The nearest ancestor registered as "size", when that ancestor is scaling.
   *
   * The nearest one is the whole answer: a second sized ancestor further up would need a
   * composed correction, which scenes do not compute: nested sized subtrees are a documented
 * limit. A sized ancestor that
   * only moved has no scale to invert, so it disowns the child rather than passing the
   * question up the tree. The ancestor's own box comes back with it because the counter's
   * transform-origin is the child's offset from exactly that box.
   */
  function sizedAncestorOf(
    registration: Registration,
    inversions: ReadonlyMap<Registration, Inversion>,
  ): SizedAncestor | null {
    let element = registration.element.parentElement;
    while (element !== null) {
      const candidate = byElement.get(element);
      if (candidate !== undefined && candidate.mode === "size") {
        const inversion = inversions.get(candidate);
        if (inversion !== undefined && (inversion.scaleX !== 1 || inversion.scaleY !== 1)) {
          return { registration: candidate, to: inversion.to };
        }
      }
      element = element.parentElement;
    }
    return null;
  }

  /** Builds and starts one projection. The initial style is written by the commit, after
   *  every projection exists: a counter child's first value needs its ancestor's start scale. */
  function startProjection(registration: Registration, inversion: Inversion, counter: Registration | null): Projection {
    const velocities = registration.velocities;
    const channels: ChannelRun[] = [];
    const add = (name: ChannelName, from: number, to: number, policy: ResolvedPolicy): void => {
      channels.push({ name, from, to, segment: policy.build({ from, to, velocity: velocities.get(name) ?? 0 }) });
    };
    if (inversion.dx !== 0) add("x", inversion.dx, 0, translatePolicy);
    if (inversion.dy !== 0) add("y", inversion.dy, 0, translatePolicy);
    if (inversion.scaleX !== 1) add("scaleX", inversion.scaleX, 1, scalePolicy);
    if (inversion.scaleY !== 1) add("scaleY", inversion.scaleY, 1, scalePolicy);
    if (inversion.crossfade) channels.push({ name: "opacity", from: 0, to: 1, segment: crossfadeSegment(crossfadeMs) });

    const written: ChannelName[] = channels.map((channel) => channel.name);
    if (counter !== null) written.push("scaleX", "scaleY");
    registration.channels = written;

    const values = new Map<ChannelName, number>();
    for (const channel of channels) values.set(channel.name, channel.from);
    const projection: Projection = {
      registration,
      channels,
      startedAt: frame.scheduler.now(),
      counter,
      values,
      travelling: true,
      running: true,
    };
    registration.projection = projection;
    projections.set(registration, projection);
    return projection;
  }

  const scene: Scene = {
    register(id: string, element: Element, registerOptions: SceneRegisterOptions = {}): void {
      assertLive("register an element");
      if (registrations.has(id)) {
        throw new Error(label + ': "' + id + '" is already registered; ids are unique within a scene');
      }
      const existing = byElement.get(element);
      if (existing !== undefined) {
        throw new Error(label + ': that element is already registered as "' + existing.id + '"');
      }
      const owner = OWNERS.get(element);
      if (owner !== undefined) {
        throw new Error(label + ": that element already belongs to " + owner + "; an element belongs to one scene");
      }
      const mode = requireMode(registerOptions.mode ?? "position");
      const sharedId = registerOptions.sharedId;
      if (mode === "shared" && sharedId === undefined) {
        throw new Error(label + ': mode "shared" needs a sharedId, or there is nothing to match the arrival against');
      }
      if (mode !== "shared" && sharedId !== undefined) {
        throw new Error(label + ': sharedId belongs to mode "shared", not "' + mode + '"');
      }
      const registration: Registration = {
        id,
        element,
        mode,
        sharedId,
        writer: createStyleWriter(element),
        projection: null,
        channels: [],
        velocities: NO_VELOCITIES,
        wroteOrigin: false,
        frozen: false,
      };
      registrations.set(id, registration);
      byElement.set(element, registration);
      OWNERS.set(element, label);
    },

    unregister(id: string): void {
      const registration = registrations.get(id);
      if (registration === undefined) return;
      registrations.delete(id);
      byElement.delete(registration.element);
      OWNERS.delete(registration.element);
      cancelProjection(registration);
      // An element the host is taking back must not keep an inline offset: it may be reused
      // somewhere else in the same render. This is the one place the scene writes on its way
      // out, and it writes identity, which is the element's layout position.
      land(registration);
      landedWriters.delete(registration.writer);
      registration.writer.destroy();
      if (projections.size === 0) finish();
    },

    commit(run: () => void): Promise<void> {
      assertLive("commit");
      if (committing) {
        throw new Error(label + ": commit() is not re-entrant; a run() callback must not commit");
      }
      committing = true;
      try {
        // 1. Where everything is displayed right now, and then stop the projections. A
        //    projection still writing during the measurement would measure itself moving.
        const displayed = new Set<Registration>();
        for (const registration of registrations.values()) {
          // A frozen element is in the same position as one mid-flight: its painted box is
          // the "before" box, and reading it as a layout box would start the new motion
          // from where the element is not.
          if (registration.projection !== null || registration.frozen) displayed.add(registration);
        }
        for (const registration of displayed) cancelProjection(registration);
        cache.invalidate();
        const before = new Map<Registration, Rect>();
        const connectedBefore = new Set<Registration>();
        const ordered = [...registrations.values()];
        for (const registration of ordered) {
          // An element that was already out of the document has no box to leave from; a
          // zero box would put a shared arrival in the viewport's top-left corner.
          if (registration.element.isConnected) connectedBefore.add(registration);
          before.set(registration, measureDisplayed(registration, displayed.has(registration)));
          // The painted box has been read, so the freeze has done its job: from here the
          // element is projected from it or landed like any other. Keeping the flag would
          // make a later pass measure a box the new transform no longer matches.
          registration.frozen = false;
        }

        if (reducedMotion()) {
          // The layout change still happens; the travel does not. Anything already offset
          // is landed rather than left frozen, because reduced motion removes the motion,
          // not the arrival. Rejected alternative: writing nothing, which leaves a stale
          // transform on an element whose preference changed mid-flight.
          for (const registration of ordered) {
            if (registration.element.isConnected) land(registration);
          }
          run();
          finish();
          return Promise.resolve();
        }

        // 2. The host's synchronous DOM change.
        run();

        // 3. Where the change put everything. A rotated, skewed or zero-scaled element has
        //    no box to invert: the runtime says so, the projection is skipped and the
        //    element counts as settled — a documented limit, not an exception.
        cache.invalidate();
        const current = [...registrations.values()];
        const boxes = new Map<Registration, Rect>();
        for (const registration of current) {
          if (!registration.element.isConnected) continue;
          if (!canMeasureLayout(registration.element)) continue;
          boxes.set(registration, cache.read(registration.element));
        }

        // 4. The other half of a shared pair: an element that left during the commit. Gone
        //    means the host removed it or unregistered it in run(); both answer the same
        //    question, and an element that is still connected is not leaving by this rule.
        const leaving = new Map<string, Rect>();
        for (const registration of ordered) {
          const sharedId = registration.sharedId;
          if (sharedId === undefined) continue;
          if (!connectedBefore.has(registration)) continue;
          const stillHere = registrations.get(registration.id) === registration && registration.element.isConnected;
          if (stillHere) continue;
          const box = before.get(registration);
          if (box !== undefined) leaving.set(sharedId, box);
        }

        // 5. The inversions, then the counter-scales, then every projection is built before
        //    any initial style is written (a counter child divides by its ancestor's start).
        const inversions = new Map<Registration, Inversion>();
        for (const registration of current) {
          const to = boxes.get(registration);
          if (to === undefined) continue;
          let from = before.get(registration);
          let crossfade = false;
          const sharedId = registration.sharedId;
          if (registration.mode === "shared" && sharedId !== undefined) {
            const partner = leaving.get(sharedId);
            if (partner !== undefined) {
              from = partner;
              crossfade = true;
              leaving.delete(sharedId);
            }
          }
          // No before box and no partner: an element that simply appeared. There is nothing
          // to invert, and inventing a box would animate it in from nowhere.
          if (from === undefined) continue;
          // A box with no area at the origin is what a display:none (or not yet rendered)
          // element measures. Inverting it would fly the element in from the viewport's
          // top-left corner, which is worse than not animating it. Rejected alternative:
          // trusting every measurement, which turns a hidden tab into a diagonal animation.
          if (from.width === 0 && from.height === 0 && from.x === 0 && from.y === 0) continue;
          const sized = registration.mode !== "position";
          inversions.set(registration, {
            to,
            dx: from.x - to.x,
            dy: from.y - to.y,
            scaleX: sized && from.width !== 0 && to.width !== 0 ? from.width / to.width : 1,
            scaleY: sized && from.height !== 0 && to.height !== 0 ? from.height / to.height : 1,
            crossfade,
          });
        }

        // Compensate nested element translations: CSS transforms on an ancestor already shift
        // every descendant by the ancestor's viewport delta, so subtract the nearest registered
        // moving ancestor's raw delta from each child's delta before building segments.
        const rawDeltas = new Map<Registration, { readonly dx: number; readonly dy: number }>();
        for (const [reg, inv] of inversions) rawDeltas.set(reg, { dx: inv.dx, dy: inv.dy });
        for (const registration of current) {
          const inv = inversions.get(registration);
          if (inv === undefined) continue;
          let parent = registration.element.parentElement;
          while (parent !== null) {
            const ancestor = byElement.get(parent);
            const ancestorRaw = ancestor === undefined ? undefined : rawDeltas.get(ancestor);
            if (ancestorRaw !== undefined) {
              inversions.set(registration, {
                ...inv,
                dx: inv.dx - ancestorRaw.dx,
                dy: inv.dy - ancestorRaw.dy,
              });
              break;
            }
            parent = parent.parentElement;
          }
        }

        const counters = new Map<Registration, SizedAncestor>();
        for (const registration of current) {
          if (registration.mode !== "position") continue;
          if (!inversions.has(registration)) continue;
          const ancestor = sizedAncestorOf(registration, inversions);
          if (ancestor !== null) counters.set(registration, ancestor);
        }

        for (const registration of current) {
          // A leaving element is the host's to remove; the scene writes nothing to it.
          if (!registration.element.isConnected) continue;
          const inversion = inversions.get(registration);
          if (inversion === undefined) {
            // Nothing to invert — including an element whose projection was cancelled into
            // a state where its displayed box already is its layout box.
            land(registration);
            continue;
          }
          const counter = counters.get(registration) ?? null;
          const moving =
            inversion.dx !== 0 || inversion.dy !== 0 || inversion.scaleX !== 1 || inversion.scaleY !== 1 || inversion.crossfade;
          if (!moving && counter === null) {
            land(registration);
            continue;
          }
          startProjection(registration, inversion, counter === null ? null : counter.registration);
          if (counter === null) {
            if (inversion.scaleX !== 1 || inversion.scaleY !== 1 || inversion.crossfade) {
              // The FLIP assumption, in one place: scale about the element's top-left, so
              // the translate and the size ratio are the only two numbers involved. Rejected
              // alternative: respecting a host's transform-origin, which makes the translate
              // depend on the origin and the origin depend on the size being measured.
              registration.writer.set("originX", 0);
              registration.writer.set("originY", 0);
              registration.wroteOrigin = true;
            }
          } else {
            // Counter-scale about the ancestor's origin, expressed in the child's own
            // coordinates: the negative of the child's offset from its ancestor's top-left.
            registration.writer.set("originX", -(inversion.to.x - counter.to.x));
            registration.writer.set("originY", -(inversion.to.y - counter.to.y));
            registration.wroteOrigin = true;
          }
        }

        // 6. Invert: the first write, synchronously, so the browser never paints the jumped
        //    position. The counter pass runs first because every projection now exists.
        applyCounters();
        for (const [registration, projection] of projections) {
          for (const [name, value] of projection.values) registration.writer.set(name, value);
          registration.writer.flush();
        }

        const promise = new Promise<void>((resolve) => {
          waiting.push(resolve);
        });
        if (projections.size === 0) {
          finish();
          return promise;
        }
        frame.request();
        return promise;
      } finally {
        committing = false;
      }
    },

    get projecting(): boolean {
      return projections.size > 0;
    },

    get frozen(): boolean {
      // Read off the one flag that already drives the next measurement. A separate counter
      // would be a second source of truth for "is this element offset from its layout box",
      // and the two would eventually disagree on the frame a commit clears it.
      for (const registration of registrations.values()) {
        if (registration.frozen) return true;
      }
      return false;
    },

    settled(): Promise<void> {
      if (disposed || projections.size === 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
    },

    cancel(cancelOptions: SceneCancelOptions = {}): void {
      // After dispose this is a lifecycle bug, not a teardown path: commit() and register()
      // throw, and a cancel the host believes it made is exactly the silent nothing that
      // hides a use-after-free. Rejected alternative: answering like unregister(), which is
      // inert because teardown calls it twice on purpose.
      assertLive("cancel");
      // Nothing travelling means nothing to stop, and nothing waiting to be answered: a
      // second cancel (or one on a scene that never moved) is a no-op by definition.
      if (projections.size === 0) return;
      const landing = cancelOptions.land ?? true;
      const stopped = [...projections.keys()];
      for (const registration of stopped) cancelProjection(registration);
      for (const registration of stopped) {
        if (landing) {
          // Identity, in this synchronous call rather than on the next frame: the host's
          // next statement already sees the element at its layout position.
          land(registration);
          continue;
        }
        // Freeze: the last write pass already put the sampled value on the element, so the
        // hold costs no write and no frame — the scene goes quiet with the offset still
        // there. The velocity cancelProjection recorded is kept too: this is the same
        // interruption a commit makes, so the next projection resumes from it rather than
        // braking at the seam. Rejected alternative: clearing will-change through a quiet
        // flush, which unpromotes the layer the host is deliberately holding.
        registration.frozen = true;
      }
      finish();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      // No landing writes: dispose leaves the elements as they are, and the writer removes
      // only the hint it added. Rejected alternative: writing identity, which turns a
      // teardown into a visible jump for an element the host is about to unmount.
      for (const registration of registrations.values()) {
        registration.projection = null;
        OWNERS.delete(registration.element);
        registration.writer.destroy();
      }
      projections.clear();
      landedWriters.clear();
      registrations.clear();
      byElement.clear();
      sampleJob();
      writeJob();
      if (ownsCache) cache.dispose();
      finish();
    },
  };

  return scene;
}
