// A stage: one element's visual state.
//
// It owns the tracks, evaluates them in the compute pass, writes them in the write
// pass, and can present the current intent with no animation at all — which is what a
// server render, reduced motion and a test all need.
//
// A property can be claimed, which takes it out of both passes for as long as the claim
// lasts. That is the one case where the stage is deliberately not the writer: an
// accelerated segment belongs to the browser, and a stage that kept writing the same
// transform would be the fight the writer exists to prevent. The claim is released with
// an adoption, so the value on screen — not the value the track last sampled — is what
// the next state change travels from.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { createEnvironment, getClientRect } from "@ui-kit/runtime";
import type { Environment, Rect } from "@ui-kit/runtime";
import { processFrameLoop } from "./frame";
import { createLanes } from "./lane";
import { createTrack, type TrackDeps } from "./track";
import { createValueTrack } from "./bundle";
import type { ValueTrack, ValueTrackDeps, ValueTrackSpec } from "./bundle";
import { formatDOMValue, resolveDOMValuePair } from "./dom-values";
import type { DerivedTrack, Stage, StageOptions, Track, TrackSpec } from "./types";
import {
  composeOrigin,
  composeTransform,
  createStyleWriter,
  formatCssValue,
  isOriginChannel,
  isTransformChannel,
} from "./writer";

/** A registered track: the spec stays around because present() reads the intent, not the value. */
interface TrackEntry {
  readonly spec: TrackSpec;
  readonly track: Track;
}

/** A registered value track: same shape, CSS text instead of a number. */
interface ValueTrackEntry {
  readonly spec: ValueTrackSpec;
  readonly track: ValueTrack;
}

/** A registered derived value, with the last value the compute pass produced. */
interface DerivedEntry {
  readonly name: string;
  readonly inputs: readonly string[];
  readonly compute: (values: Readonly<Record<string, number>>) => number | string;
  value: number | string;
}

/**
 * The environment a stage uses when it is given none.
 *
 * Created on first use, not at import: importing this module on a server must not install a
 * matchMedia listener that nothing will read. One per module graph is the point — a media
 * query per stage would be a media query per component.
 */
let environment: Environment | null = null;

function inheritedReducedMotion(): boolean {
  return (environment ?? (environment = createEnvironment())).reducedMotion();
}

/**
 * The loop a stage uses when it is given none.
 *
 * One per module graph, through ./frame: a second copy here is a second
 * requestAnimationFrame chain, and two chains mean the read-before-write guarantee stops
 * being one guarantee. Lazily, so importing the engine on a server builds nothing.
 */
/** Creates a stage for an element. One stage per element; the caller owns disposal. */
export function createStage(element: Element, options: StageOptions = {}): Stage {
  const frame = options.frame ?? processFrameLoop();
  const label = options.name === undefined ? "stage" : "stage:" + options.name;
  const writer = createStyleWriter(element);
  // One resolver per stage, shared by every track: a stage that asked the environment
  // per sample would allocate a closure per track per frame.
  const reducedMotion = options.reducedMotion ?? inheritedReducedMotion;
  const tracks: TrackEntry[] = [];
  const valueTracks: ValueTrackEntry[] = [];
  const derived: DerivedEntry[] = [];
  const trackByName = new Map<string, TrackEntry>();
  const valueTrackByName = new Map<string, ValueTrackEntry>();
  const derivedByName = new Map<string, DerivedEntry>();
  let animating = false;
  let disposed = false;

  const assertLive = (operation: string): void => {
    if (disposed) throw new Error(label + ": cannot " + operation + " after dispose");
  };

  // The claim bookkeeping shared with the SVG stage, so "is this lane ours to write" has one
  // answer in both sinks. Its own request goes through the same live check as everything else.
  const lanes = createLanes({
    request: () => {
      if (!disposed) frame.request();
    },
    trackOf: (name) => trackByName.get(name)?.track,
  });

  /** The values its inputs have right now; the compute pass reads these. */
  const trackValues = (names: readonly string[]): Record<string, number> => {
    const values: Record<string, number> = {};
    for (const name of names) {
      const entry = trackByName.get(name);
      // Unreachable: input names are validated at registration and nothing is ever
      // removed from the registry. Thrown rather than defaulted so a future removal bug
      // is loud instead of silent.
      if (entry === undefined) throw new Error(label + ': input "' + name + '" is not a track on this stage');
      values[name] = entry.track.value();
    }
    return values;
  };

  /** The values its inputs are heading to; present() reads these. */
  const intentValues = (names: readonly string[]): Record<string, number> => {
    const values: Record<string, number> = {};
    for (const name of names) {
      const entry = trackByName.get(name);
      if (entry === undefined) throw new Error(label + ': input "' + name + '" is not a track on this stage');
      values[name] = entry.spec.intent();
    }
    return values;
  };

  /**
   * Evaluates the tracks into the writer and flushes once. Returns whether anything was
   * written, which is the stage's only signal that a frame still owes a successor: the
   * frame after the last write is the quiet one that retires will-change.
   */
  const flushNow = (): boolean => {
    if (disposed) return false;
    // Values first, one flush after them: that is what makes "one write per property per
    // frame" a property of the stage rather than a hope about its callers. A claimed lane is
    // skipped rather than written and re-written: the browser is the writer of that property
    // until the claim is released, and the writer keeps its last value for the channel so the
    // composed transform is not rewritten without it on the demotion frame. Rejected
    // alternative: clearing the channel on claim, which composes a transform that drops the
    // claimed translate — a visible jump on an element the compositor is not painting yet.
    for (const entry of tracks) {
      if (entry.spec.write === false || lanes.claimed(entry.spec.name)) continue;
      writer.set(entry.spec.name, entry.track.value());
    }
    for (const entry of valueTracks) {
      if (lanes.claimed(entry.spec.name)) continue;
      writer.set(entry.spec.name, entry.track.value());
    }
    for (const entry of derived) {
      if (lanes.claimed(entry.name)) continue;
      writer.set(entry.name, entry.value);
    }
    const wrote = writer.dirty;
    writer.flush();
    return wrote;
  };

  const computeJob = frame.job({
    kind: "compute",
    beat: "sample",
    name: label + ":sample",
    run: (now: number): void => {
      let running = false;
      // Registration order, not dependency order: a track is independent by
      // construction, and a derived value can only name tracks, so registration order is
      // already a valid evaluation order. A claimed track does not sample at all: its value
      // is not the truth while the browser owns the lane, and sampling it would build
      // segments nobody writes and keep the loop awake for a motion that is not on screen.
      for (const entry of tracks) {
        if (lanes.claimed(entry.spec.name)) continue;
        if (entry.track.sample(now)) running = true;
      }
      for (const entry of valueTracks) {
        if (lanes.claimed(entry.spec.name)) continue;
        if (entry.track.sample(now)) running = true;
      }
      for (const entry of derived) entry.value = entry.compute(trackValues(entry.inputs));

      if (running) {
        animating = true;
        frame.request();
        return;
      }
      if (animating) {
        // The same quiet frame the write job asks for, kept as a second trigger because a
        // segment can land on a value that was already written: there would be no write to
        // notice, and the hint would outlive the animation. Rejected alternative: one
        // trigger only, and a compositor layer left behind for the rest of the session.
        animating = false;
        frame.request();
      }
    },
  });

  const writeJob = frame.job({
    kind: "write",
    beat: "write",
    name: label + ":write",
    run: (): void => {
      // A frame that wrote something owes one more. The frame after the last write is the
      // quiet one whose empty flush retires will-change — the writer has no other way to
      // learn that the element stopped changing — and this trigger is what covers a
      // gesture moving a track with jump(), where nothing animates but the element still
      // changes every frame. Rejected alternative: request only while a segment runs,
      // which leaves the hint on every element a drag just released.
      if (flushNow()) frame.request();
    },
  });

  // One frame at creation. A registered job is not standing demand, so without this the
  // first sample would wait for a host request that a static element never makes.
  // Rejected alternative: leave the first frame to the host, which makes "did anything
  // render?" depend on whether the caller remembered to ask.
  frame.request();

  const stage: Stage = {
    element,

    track(spec: TrackSpec): Track {
      assertLive("register a track");
      if (trackByName.has(spec.name) || valueTrackByName.has(spec.name) || derivedByName.has(spec.name)) {
        throw new Error(
          label + ': "' + spec.name + '" is already registered; track and derived names share one namespace',
        );
      }
      // exactOptionalPropertyTypes: an absent policy means "inherit", a present policy
      // holding undefined does not, so the key is only added when there is something to
      // inherit.
      const deps: TrackDeps = {
        reducedMotion,
        // Handed to every track so a launch can ask for its own frame: a release is standing
        // demand, and the compute pass never runs to notice one.
        request: () => {
          if (!disposed) frame.request();
        },
        ...(options.policy === undefined ? {} : { policy: options.policy }),
        ...(options.policies === undefined ? {} : { policies: options.policies }),
        ...(options.timing === undefined ? {} : { timing: options.timing }),
      };
      const track = createTrack(spec, deps);
      const entry: TrackEntry = { spec, track };
      tracks.push(entry);
      trackByName.set(spec.name, entry);
      return track;
    },

    valueTrack(spec: ValueTrackSpec): ValueTrack {
      assertLive("register a value track");
      if (trackByName.has(spec.name) || valueTrackByName.has(spec.name) || derivedByName.has(spec.name)) {
        throw new Error(
          label + ': "' + spec.name + '" is already registered; track and derived names share one namespace',
        );
      }
      const deps: ValueTrackDeps = {
        reducedMotion,
        request: () => {
          if (!disposed) frame.request();
        },
        resolve: (from, to) => resolveDOMValuePair(element, spec.name, from, to),
        ...(options.policy === undefined ? {} : { policy: options.policy }),
        ...(options.policies === undefined ? {} : { policies: options.policies }),
        ...(options.timing === undefined ? {} : { timing: options.timing }),
      };
      const track = createValueTrack(spec, deps);
      const entry: ValueTrackEntry = { spec, track };
      valueTracks.push(entry);
      valueTrackByName.set(spec.name, entry);
      return track;
    },

    derived(
      name: string,
      inputs: readonly string[],
      compute: (values: Readonly<Record<string, number>>) => number | string,
    ): DerivedTrack {
      assertLive("register a derived value");
      if (trackByName.has(name) || derivedByName.has(name)) {
        throw new Error(
          label + ': "' + name + '" is already registered; track and derived names share one namespace',
        );
      }
      for (const input of inputs) {
        // Phase 1: a derived value reads tracks. Chaining derived values needs the compute
        // pass to be a sorted graph, and a wrong sort produces a frame of stale values
        // that is hard to see; rejecting it now is a one-line error instead.
        if (derivedByName.has(input)) {
          throw new Error(
            label +
              ': derived "' +
              name +
              '" reads derived "' +
              input +
              '"; a derived value may only read tracks in phase 1',
          );
        }
        if (!trackByName.has(input)) {
          throw new Error(
            label + ': derived "' + name + '" reads "' + input + '", which is not a track registered before it',
          );
        }
      }
      // Registration order is what makes a cycle impossible: an input must already exist,
      // and the new value is the only node that could close a loop. Rejected alternative:
      // a topological sort at first flush, which turns a declaration mistake into a wrong
      // first frame instead of an error at the line that made it.
      const entry: DerivedEntry = {
        name,
        inputs: [...inputs],
        compute,
        value: compute(trackValues(inputs)),
      };
      derived.push(entry);
      derivedByName.set(name, entry);
      return {
        name,
        inputs: entry.inputs,
        value: () => entry.value,
      };
    },

    claim(name: string): () => void {
      // Inert after dispose, never a throw: a claim is an attachment (a driver taking the
      // lane during teardown), and a teardown race must not turn into an exception in a
      // pointer handler. The stage's registration calls throw after dispose because those
      // are the host's own declarations and a use-after-free there is a real bug.
      return lanes.claim(name);
    },

    adopt(name: string, value: number): void {
      lanes.adopt(name, value);
    },

    jump(name: string, value: number | string): void {
      const names = name === "x" ? [name, "translateX"] : name === "y" ? [name, "translateY"] : [name];
      const numeric = Number.parseFloat(String(value));
      for (const channel of names) {
        if (Number.isFinite(numeric)) trackByName.get(channel)?.track.jump(numeric);
        valueTrackByName.get(channel)?.track.jump(formatDOMValue(channel, value));
      }
      flushNow();
    },

    value(name: string): number | string | undefined {
      return trackByName.get(name)?.track.value() ?? valueTrackByName.get(name)?.track.value() ?? derivedByName.get(name)?.value;
    },

    flush(): void {
      // The caller does not need to know whether this frame actually changed anything;
      // the write job reads the same helper for that.
      flushNow();
    },

    update(options: Pick<StageOptions, "policy" | "policies" | "timing">): void {
      if (disposed) return;
      for (const entry of tracks) {
        entry.track.updatePolicy(
          entry.spec.policy ?? options.policies?.[entry.spec.name] ?? options.policy,
          entry.spec.role,
          options.timing,
        );
      }
      for (const entry of valueTracks) {
        entry.track.updatePolicy(
          entry.spec.policy ?? options.policies?.[entry.spec.name] ?? options.policy,
          entry.spec.role,
          options.timing,
        );
      }
    },

    request(): void {
      // The host's signal that something an intent reads changed: the stage cannot
      // observe host state, so without this a new intent would wait for a frame that never
      // comes. While a track animates the compute pass asks for its own successors, which
      // is why one call per host change is enough. Rejected alternative: poll the intent
      // every frame, i.e. a permanently awake loop.
      if (disposed) return;
      frame.request();
    },

    present(): Readonly<Record<string, string>> {
      // The second output of the same intent: values, not the animated state, so a server
      // render and a reduced-motion first paint show the element where it is going to end
      // up rather than where an animation has got to.
      const channels: Record<string, number | string> = {};
      const origins: Record<string, number | string> = {};
      const style: Record<string, string> = {};
      const add = (name: string, value: number | string): void => {
        if (isTransformChannel(name)) channels[name] = value;
        else if (isOriginChannel(name)) origins[name] = value;
        else style[name] = formatCssValue(value);
      };
      for (const entry of tracks) {
        if (entry.spec.write !== false) add(entry.spec.name, entry.spec.intent());
      }
      for (const entry of valueTracks) add(entry.spec.name, entry.spec.intent());
      for (const entry of derived) add(entry.name, entry.compute(intentValues(entry.inputs)));
      const transform = composeTransform(channels);
      if (transform.length > 0) style["transform"] = transform;
      const origin = composeOrigin(origins);
      if (origin.length > 0) style["transform-origin"] = origin;
      return style;
    },

    rect: (): Rect => getClientRect(element, { ignoreTransform: true }),

    get settled(): boolean {
      return tracks.every((entry) => entry.track.settled) && valueTracks.every((entry) => entry.track.settled);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      computeJob();
      writeJob();
      writer.destroy();
      // Sampling stops here, so a subscription on a track can never fire again; clearing
      // the listeners themselves would need a dispose on Track, which the contract does
      // not expose — reported as a contract gap rather than papered over.
      tracks.length = 0;
      valueTracks.length = 0;
      derived.length = 0;
      trackByName.clear();
      valueTrackByName.clear();
      derivedByName.clear();
      // Every outstanding claim is written off, not left dangling: the release closures a
      // driver still holds become no-ops (handing a disposed stage a lane back is not an
      // error, it is a teardown order), and a later re-claim of the same name starts fresh.
      lanes.dispose();
    },
  };

  return stage;
}

export type { Stage, StageOptions };
