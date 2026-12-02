// The hooks half of the React motion surface: a stage bound to one element's
// lifetime, the two escape hatches (a track's value, the reduced-motion answer),
// and the static presentation the server render needs.
//
// Three rules this file keeps, because each one is a bug it prevents:
//
// 1. **No per-frame React state.** The engine writes the element's style inside
//    the frame and React is never told. A host re-renders when its own state
//    changes, never because an animation advanced — that is the difference
//    between a 60fps page and a page that renders 60 times a second.
// 2. **A server render is present(), not a first frame.** A server has no DOM, so
//    there is no stage to create: the markup carries the intent's style, and the
//    client's first frame starts exactly where that style already is (a track
//    starts at its intent, so the flush after creation writes the same values
//    back). "Is this a client render" is asked of React through useIsClient(),
//    not of `typeof document`: a jsdom prerender has a document and no commit.
// 3. **StrictMode's cleanup is not an unmount.** Disposal is deferred one
//    microtask and cancelled by the next setup, the pattern use-component.ts
//    established. Two mounts therefore leave one stage, not a live one and a
//    dead one fighting over the same element.
//
// Rejected alternative for the whole file: a context provider owning one stage
// per tree. A stage owns one element's writer, so a provider would only be a
// registry with a lookup per render and no invariant to enforce; the element's
// own lifetime is already the right scope.
//
// @stable — follows semver.

import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import { composeOrigin, composeTransform, createStage, createSvgStage, formatCssValue, formatDOMValue, processFrameLoop, readDOMValue } from "@bevelo/motion";
import type { Ease, Policy, PropertyRole, ResolvedPolicy, Stage, StageOptions, TimingOverrides, Track, TrackSpec, ValueTrackSpec } from "@bevelo/motion";
import { getDocumentRuntime } from "@bevelo/runtime";
import type { Environment, FrameLoop } from "@bevelo/runtime";
import { useIsClient, useIsomorphicLayoutEffect } from "./primitive";
/**
 * The name of the hidden track that drives a `path` option from 0 to 1. A host
 * times the path by keying a policy with it in `policies`.
 */
export const MOTION_PATH_PROGRESS = "__motion_path";

/** A curve between two points, sampled by progress; rotate is the tangent angle in degrees. */
export interface StagePath {
  readonly getSample: (
    from: { readonly x: number; readonly y: number },
    to: { readonly x: number; readonly y: number },
  ) => (progress: number) => { readonly x: number; readonly y: number; readonly rotate?: number };
}

export interface StagePathDefinition {
  readonly path?: StagePath;
  readonly to: { readonly x: number; readonly y: number };
}

/**
 * What a host animates: a property name to its target value.
 *
 * A number is the ordinary case; a string is CSS text ("50%", "#fff",
 * "0px 4px") and registers a value track, which decomposes it into numeric
 * lanes underneath. Arrays are keyframe sequences; CSS text and null stops use
 * the value-track timeline, with null resolved to the element's current value.
 * With cssValueTracks, CSS and transform properties accept numeric and text targets
 * throughout the component's lifetime; otherwise a numeric track keeps its contract.
 */
export type StageIntent = Readonly<Record<string, number | string | readonly (number | string | null)[]>>;

/**
 * What a stage needs besides its element.
 *
 * The engine's own options minus its diagnostics name, plus the same defaults:
 * with nothing given, the stage uses the process frame loop, the process
 * environment's motion preference, and the house policy for each property's
 * role.
 */
export interface StageEngineOptions {
  /** The loop decisions are taken on. Only a test or a custom scheduler names one. */
  readonly frame?: FrameLoop;
  readonly path?: () => StagePathDefinition | undefined;
  readonly sequenceKey?: () => string | number;
  readonly settleInitialKeyframes?: boolean;
  /** The policy every track inherits unless the property's role says otherwise. */
  readonly policy?: Policy;
  /** Per-property policies, keyed by the intent's property names. */
  readonly policies?: Readonly<Record<string, Policy | ResolvedPolicy>>;
  /** Compat CSS properties accept number and text targets throughout their lifetime. */
  readonly cssValueTracks?: boolean;
  /**
   * Timing every track inherits on top of its resolved policy: delay before the
   * first play, repeats after it. This is the orchestration channel — a staggered
   * variant fans children out through it without touching their curves.
   */
  readonly timing?: TimingOverrides;
  /** The motion preference. Defaults to the runtime environment. */
  readonly reducedMotion?: () => boolean;
  /** A label for diagnostics and test failures. */
  readonly name?: string;
}

/** What useStage returns: the element's ref, the static style, and the live stage. */
export interface StageHandle {
  /** Attach to the element the engine should own. Stable across renders. */
  readonly ref: (node: Element | null) => void;
  /**
   * The style the current intent means, with no animation: the server render's
   * inline style, and what a host that renders its own markup paints before the
   * first frame.
   *
   * Apply it only where no stage exists — a server render and hydration's first
   * pass. On the client the engine owns the properties named in the intent, so a
   * host that spreads this on every render would overwrite a running frame with the
   * target; <Stage> makes that choice internally with useIsClient.
   */
  readonly present: CSSProperties;
  /**
   * The live stage, or undefined before the effect has created it (a server
   * render, hydration's first pass). A getter, so reading it never costs a
   * render and a host that reads it from an effect always sees the current one.
   */
  readonly stage: Stage | undefined;
}

/**
 * Which family a property name belongs to.
 *
 * The writer owns the channel table (x, scale, rotate, originX, ...) and does not
 * export it, so the family is asked of the composers instead of copied:
 * composeTransform and composeOrigin consume exactly the names they know how to
 * write, so a non-empty answer *is* the classification. Rejected alternative: a
 * second table here, which drifts the first time a channel is added and shows up as
 * a property the server renders and the client never animates.
 */
const CHANNEL_KINDS = new Map<string, "transform" | "origin" | "property">();

function channelKind(property: string): "transform" | "origin" | "property" {
  const known = CHANNEL_KINDS.get(property);
  if (known !== undefined) return known;
  const kind: "transform" | "origin" | "property" =
    composeTransform({ [property]: 0 }).length > 0
      ? "transform"
      : composeOrigin({ [property]: 0 }).length > 0
        ? "origin"
        : "property";
  CHANNEL_KINDS.set(property, kind);
  return kind;
}

/**
 * The role a property gets, which decides its default policy: a translate is a
 * spring, a scale a slightly stiffer one, everything else the house tween.
 *
 * Inferred from the name because the point of an intent is that a host writes
 * { y: 240, opacity: 0 } and gets the kit's feel. Rejected alternative: leave the
 * role unset, which makes every property inherit "other" — a 240px travel on a
 * 300ms tween reads as a slide show next to the rest of the kit.
 */
export function stagePropertyRole(property: string): PropertyRole {
  if (property === "scale" || property === "scaleX" || property === "scaleY") return "scale";
  if (property === "opacity") return "opacity";
  return channelKind(property) === "property" ? "other" : "transform";
}

/**
 * A number as CSS text: the writer's rule, repeated because the writer does not
 * export its formatter (a one-line export would delete this). The rounding is what
 * keeps float noise out of the markup, and the finite check keeps a host bug from
 * freezing the element on NaN.
 */
function cssText(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded === 0 ? 0 : rounded);
}

function neutralStageValue(property: string): number {
  return property === "opacity" || property === "scale" || property === "scaleX" || property === "scaleY" ? 1 : 0;
}

/**
 * The intent with every keyframe sequence collapsed to its resting stop:
 * what composeTransform and composeOrigin read, since they take numbers.
 */
function restingIntent(intent: StageIntent): Record<string, number | string> {
  const resting: Record<string, number | string> = {};
  for (const [name, value] of Object.entries(intent)) {
    resting[name] = (Array.isArray(value) ? value[value.length - 1] : value) ?? 0;
  }
  return resting;
}

/**
 * The style a property map means, with no animation.
 *
 * Keys are React's, not CSS's: transformOrigin rather than "transform-origin",
 * because React applies a hyphenated key as style["transform-origin"], which is an
 * expando — the origin would vanish from every client render while the server
 * markup still carried it. Rejected alternative: CSS text, which a host would have
 * to parse back for React.
 */
export function presentStyle(intent: StageIntent): CSSProperties {
  const style: Record<string, string> = {};
  for (const [property, value] of Object.entries(intent)) {
    if (channelKind(property) !== "property") continue;
    // A keyframe sequence presents its resting value: the last stop is where
    // the element lands, so the server markup and the client's first frame
    // agree on it.
    const resting = Array.isArray(value) ? value[value.length - 1] : value;
    style[property] = typeof resting === "string" ? resting : cssText(resting ?? 0);
  }
  // Transform/origin channels take their resting value too: composeTransform
  // reads numbers, so a sequence contributes its last stop.
  const transform = composeTransform(restingIntent(intent));
  if (transform.length > 0) style["transform"] = transform;
  const origin = composeOrigin(restingIntent(intent));
  if (origin.length > 0) style["transformOrigin"] = origin;
  // One cast: the engine's values are CSS text, React's style type also admits
  // numbers, and this is the boundary between the two.
  return style as CSSProperties;
}

/**
 * One intent key bound to a track.
 *
 * The track reads the latest intent on every sample, so a prop change never needs
 * a track re-registered; the stage's own target comparison is what decides that an
 * unchanged value must not re-segment.
 *
 * The fallback matters: a key the host stops naming is not zero. Dropping a
 * property from the intent drops a statement, not the element, and snapping to 0
 * would teleport it. The stage also cannot unregister a track (there is no such
 * operation), so the last value is the only honest answer.
 */
function bindTrack(name: string, initial: number, intent: () => StageIntent): TrackSpec {
  let held = initial;
  return {
    name,
    role: stagePropertyRole(name),
    intent: (): number => {
      const next = intent()[name];
      // A string arriving on a numeric track is ignored rather than cast: the
      // lane cannot carry it, and the last number is the only honest answer —
      // the same rule a dropped key follows.
      if (typeof next === "number") held = next;
      return held;
    },
  };
}

/**
 * One intent key bound to a value track: the CSS-text counterpart of
 * bindTrack. Numbers stringify on the way in ("12" parses back to a number
 * lane), strings pass through as the value they name.
 */
function bindValueTrack(name: string, initial: number | string, intent: () => StageIntent, options: () => StageEngineOptions, unitless = false): ValueTrackSpec {
  const cssText = (value: number | string): string => {
    if (typeof value !== "number") return value;
    return unitless ? formatCssValue(value) : formatDOMValue(name, value);
  };
  let held = cssText(initial);
  return {
    name,
    role: stagePropertyRole(name),
    intent: (): string => {
      const next = intent()[name];
      if (typeof next === "number" || typeof next === "string") held = cssText(next);
      else if (Array.isArray(next)) {
        const last = next[next.length - 1];
        if (last !== null && last !== undefined) held = cssText(last);
      }
      return held;
    },
    keyframes: () => {
      const next = intent()[name];
      if (!Array.isArray(next)) return undefined;
      return {
        type: "keyframes",
        values: next.map((value) => value === null ? held : cssText(value)),
        ...stageKeyframeTiming(options().policies?.[name] ?? options().policy),
      };
    },
    keyframeRevision: () => options().sequenceKey?.() ?? "",
    settleKeyframes: options().settleInitialKeyframes === true,
  };
}

/**
 * The duration/easing a keyframes sequence inherits from the property's
 * resolved policy source. Tween and keyframes policies carry both; a spring
 * has neither (it is a curve, not a timetable), so a spring-animated
 * property falls back to the engine's default keyframes duration — the same
 * answer the reference gives a spring transition on a keyframe target.
 */
export function stageKeyframeTiming(
  policy: Policy | ResolvedPolicy | undefined,
): {
  readonly durationMs?: number;
  readonly ease?: Ease;
  readonly times?: readonly number[];
  readonly delayMs?: number;
  readonly repeat?: number;
  readonly repeatType?: "loop" | "reverse" | "mirror";
  readonly repeatDelayMs?: number;
} {
  if (policy === undefined || typeof policy !== "object" || !("type" in policy)) return {};
  const candidate = policy as {
    readonly durationMs?: number;
    readonly ease?: Ease;
    readonly keyframeEase?: Ease;
    readonly times?: readonly number[];
    readonly delayMs?: number;
    readonly repeat?: number;
    readonly repeatType?: "loop" | "reverse" | "mirror";
    readonly repeatDelayMs?: number;
  };
  // keyframeEase is the per-segment list a tween policy cannot carry on its
  // own ease field; it wins over the single ease when both are present.
  const ease = candidate.keyframeEase ?? candidate.ease;
  return {
    ...(typeof candidate.durationMs === "number" ? { durationMs: candidate.durationMs } : {}),
    ...(ease === undefined ? {} : { ease }),
    ...(candidate.times === undefined ? {} : { times: candidate.times }),
    ...(candidate.delayMs === undefined ? {} : { delayMs: candidate.delayMs }),
    ...(candidate.repeat === undefined ? {} : { repeat: candidate.repeat }),
    ...(candidate.repeatType === undefined ? {} : { repeatType: candidate.repeatType }),
    ...(candidate.repeatDelayMs === undefined ? {} : { repeatDelayMs: candidate.repeatDelayMs }),
  };
}

/**
 * One intent key bound to a keyframes track: the sequence is the path, the
 * last stop is the target the track settles on. `intent()` reports that last
 * stop so the ordinary retarget check still works; `keyframes()` reports the
 * whole policy so a replay can be detected by signature even when the last
 * stop did not move.
 */
function bindKeyframesTrack(
  name: string,
  intent: () => StageIntent,
  timing: () => { readonly durationMs?: number; readonly ease?: Ease; readonly times?: readonly number[] },
  options: () => StageEngineOptions,
): TrackSpec {
  let held = 0;
  const stopsOf = (): readonly number[] | undefined => {
    const next = intent()[name];
    if (!Array.isArray(next) || !next.every((stop) => typeof stop === "number")) return undefined;
    return next as readonly number[];
  };
  return {
    name,
    role: stagePropertyRole(name),
    intent: (): number => {
      const stops = stopsOf();
      if (stops !== undefined && stops.length > 0) {
        held = stops[stops.length - 1] as number;
        return held;
      }
      const scalar = intent()[name];
      if (typeof scalar === "number") held = scalar;
      return held;
    },
    keyframes: () => {
      const stops = stopsOf();
      if (stops === undefined || stops.length === 0) return undefined;
      return {
        type: "keyframes",
        values: stops,
        ...timing(),
      } as const;
    },
    keyframeRevision: () => options().sequenceKey?.() ?? "",
    settleKeyframes: options().settleInitialKeyframes === true,
  };
}

function registerMotionPath(stage: Stage, read: () => StagePathDefinition | undefined): void {
  let previous: { readonly x: number; readonly y: number } | undefined;
  let sample: ReturnType<StagePath["getSample"]> = () => ({ x: 0, y: 0 });
  let startedAt = 0;
  let goal = 0;

  const plan = (): ReturnType<StagePath["getSample"]> => {
    const next = read();
    if (next === undefined) return sample;
    const interpolate = next.path?.getSample ?? ((from: { x: number; y: number }, to: { x: number; y: number }) => (progress: number) => ({
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
    }));
    if (previous === undefined) {
      previous = next.to;
      sample = interpolate(next.to, next.to);
    } else if (previous.x !== next.to.x || previous.y !== next.to.y) {
      const progress = Number(stage.value(MOTION_PATH_PROGRESS) ?? goal);
      startedAt = progress;
      goal = progress + 1;
      sample = interpolate({
        x: Number(stage.value("x") ?? previous.x),
        y: Number(stage.value("y") ?? previous.y),
      }, next.to);
      previous = next.to;
    }
    return sample;
  };

  stage.track({
    name: MOTION_PATH_PROGRESS,
    role: "transform",
    write: false,
    intent: () => {
      plan();
      return goal;
    },
  });
  for (const channel of ["x", "y", "pathRotation"] as const) {
    stage.derived(channel, [MOTION_PATH_PROGRESS], (values) => {
      const progress = (values[MOTION_PATH_PROGRESS] ?? 0) - startedAt;
      return plan()(progress)[channel === "pathRotation" ? "rotate" : channel] ?? 0;
    });
  }
}

/** One element's engine, plus the two facts its lifetime needs. */
interface EngineEntry {
  readonly element: Element;
  readonly stage: Stage;
  /** The intent keys that already have a track; a new key gets one on the commit it appears. */
  readonly registered: Set<string>;
  /**
   * Set by the effect setup, cleared by its cleanup: a deferred dispose only runs
   * when nothing re-armed it in between.
   */
  mounted: boolean;
  disposed: boolean;
}

function release(entry: EngineEntry): void {
  if (entry.disposed) return;
  entry.disposed = true;
  entry.stage.dispose();
}

/** The engine options, built without explicit undefined (exactOptionalPropertyTypes). */
function engineOptions(options: StageEngineOptions): StageOptions {
  return {
    ...(options.frame === undefined ? {} : { frame: options.frame }),
    ...(options.policy === undefined ? {} : { policy: options.policy }),
    ...(options.policies === undefined ? {} : { policies: options.policies }),
    ...(options.timing === undefined ? {} : { timing: options.timing }),
    ...(options.reducedMotion === undefined ? {} : { reducedMotion: options.reducedMotion }),
    ...(options.name === undefined ? {} : { name: options.name }),
  };
}

/** Whether two intents say the same thing: the same properties at the same values. */
function sameIntent(a: StageIntent, b: StageIntent): boolean {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  for (const name of names) {
    const left = a[name];
    const right = b[name];
    if (Array.isArray(left) || Array.isArray(right)) {
      // Sequences compare element-wise: a fresh array literal each render
      // must not read as a change when its stops are the same.
      if (!Array.isArray(left) || !Array.isArray(right)) return false;
      if (left.length !== right.length) return false;
      for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) return false;
      }
      continue;
    }
    if (left !== right) return false;
  }
  return true;
}

interface PresentCache {
  readonly intent: StageIntent;
  readonly style: CSSProperties;
}

/**
 * presentStyle, with its identity kept across renders that did not change the
 * intent: a host's unrelated state change must not hand it a new style object, or
 * every style={present} becomes a DOM write and every dependency array around the
 * handle re-runs.
 *
 * The ref write during render follows the adapter's own precedent
 * (primitive.tsx caches the native listeners the same way). It is safe because the
 * cache is keyed by the values, not by the object: a render React discards cannot
 * poison the next one, since equal values mean the cached style is still right.
 */
function usePresent(intent: StageIntent): CSSProperties {
  const cache = useRef<PresentCache | null>(null);
  const cached = cache.current;
  if (cached !== null && sameIntent(cached.intent, intent)) {
    return cached.style;
  }
  const style = presentStyle(intent);
  cache.current = { intent, style };
  return style;
}

/**
 * One engine stage against the element the returned ref is attached to.
 *
 * The stage is created in a layout effect, after the DOM node exists and before
 * the browser paints, so the first paint already shows the intent and nothing
 * flashes at the element's origin. It is disposed when the node goes away; a
 * StrictMode remount reuses it instead of creating a second one.
 *
 * The loop and reduced-motion answer belong to the stage. Policies and timing
 * update on every commit without recreating the element or interrupting the
 * current segment; only the next retarget sees the new curve.
 */
export function useStage(intent: StageIntent, options: StageEngineOptions = {}): StageHandle {
  const isClient = useIsClient();
  const node = useRef<Element | null>(null);
  const entry = useRef<EngineEntry | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const intentRef = useRef<StageIntent>(intent);
  // Read by the track closures at sample time: the ref is how a new intent reaches
  // a track that was registered before it, without re-registering anything.
  intentRef.current = intent;
  const present = usePresent(intent);

  const ref = useCallback((value: Element | null): void => {
    node.current = value;
  }, []);

  // No dependency list, on purpose: the effect must run after every commit for two
  // reasons — a key that appeared needs a track, and the loop needs one request per
  // host change (registering a job is not standing demand, so a stage would
  // otherwise sleep through a prop change). Rejected alternative: key the effect on
  // the intent object, which is a fresh object on every render of a host that
  // writes it inline, so the dependency would fire every time anyway.
  useIsomorphicLayoutEffect(() => {
    if (!isClient) return;
    const element = node.current;
    if (element === null) return;
    let live = entry.current;
    if (live !== null && live.element !== element) {
      // The tag changed (a different `as`), so React replaced the node and the old
      // stage owns an element that is already gone. Disposed now rather than on the
      // microtask: StrictMode never changes the node, so there is nothing to cancel.
      release(live);
      live = null;
    }
    let added = false;
    if (live === null) {
      live = {
        element,
        // The element's own namespace picks the sink: an SVG element gets the
        // svg stage (attributes and path drawing), everything else the HTML
        // one. The tag name is never consulted — a host can mount <motion.circle>
        // or a custom component that renders one, and the DOM node is the truth.
        stage:
          element.namespaceURI === "http://www.w3.org/2000/svg"
            ? createSvgStage(element, { ...engineOptions(options), frame: options.frame ?? processFrameLoop() })
            : createStage(element, engineOptions(options)),
        registered: new Set<string>(),
        mounted: false,
        disposed: false,
      };
      entry.current = live;
      if (options.path !== undefined) registerMotionPath(live.stage, () => optionsRef.current.path?.());
    }
    live.mounted = true;
    live.stage.update(engineOptions(options));
    // Registering happens before the first paint and is flushed immediately, so the
    // element starts exactly where the server markup left it instead of waiting for
    // a frame the host never asked for.
    for (const [name, value] of Object.entries(intentRef.current)) {
      if (live.registered.has(name)) continue;
      if (options.path !== undefined && (name === "x" || name === "y" || name === "pathRotation")) continue;
      // Text always goes to a value track. Compat also routes numeric values
      // through it so a later percentage/calc target can take over; the ordinary
      // Stage keeps the numeric path unless cssValueTracks is enabled.
      const pathDrawing = live.stage.element.namespaceURI === "http://www.w3.org/2000/svg" && (name === "pathLength" || name === "pathSpacing" || name === "pathOffset");
      const textSequence = Array.isArray(value) && value.some((stop) => typeof stop === "string" || stop === null);
      if (typeof value === "string" || textSequence || (options.cssValueTracks === true && typeof value === "number" && !pathDrawing)) {
        const first = Array.isArray(value) ? value[0] : value;
        const initial = first === null || first === undefined
          ? readDOMValue(element, name, formatDOMValue(name, neutralStageValue(name)))
          : first;
        live.stage.valueTrack(bindValueTrack(name, initial, () => intentRef.current, () => optionsRef.current, element.namespaceURI === "http://www.w3.org/2000/svg"));
      } else if (typeof value === "number") {
        live.stage.track(bindTrack(name, value, () => intentRef.current));
      } else {
        // A keyframe sequence: the stops are the path, the last stop the
        // resting target. Timing comes from the property's policy source —
        // the same place a scalar target's duration and easing live.
        const timing = () => stageKeyframeTiming(optionsRef.current.policies?.[name] ?? optionsRef.current.policy);
        live.stage.track(bindKeyframesTrack(name, () => intentRef.current, timing, () => optionsRef.current));
      }
      live.registered.add(name);
      added = true;
    }
    if (added) live.stage.flush();
    live.stage.request();
    const current = live;
    return () => {
      current.mounted = false;
      // Deferred one microtask, the adapter's rule: StrictMode's cleanup is followed
      // by the same effect's setup on the same node, which re-arms mounted before
      // this runs. A real unmount has nothing to cancel it.
      queueMicrotask(() => {
        if (current.mounted || current.disposed) return;
        release(current);
        if (entry.current === current) entry.current = null;
      });
    };
  });

  const handle = useMemo<StageHandle>(
    () => ({
      ref,
      present,
      // A getter, not a value: the stage is created in the effect above, after the
      // render that needed it, and a host reading it during that render must get
      // undefined rather than a stale handle. Held in state instead, every host
      // would pay an extra render on mount for a value it reads from an effect.
      get stage(): Stage | undefined {
        const live = entry.current;
        return live === null || live.disposed ? undefined : live.stage;
      },
    }),
    [ref, present],
  );

  return handle;
}

/**
 * The current value of a track, re-rendering only when it changes.
 *
 * This is the explicit escape hatch, not the default: a host that needs the value
 * as React state has asked for a per-frame render and this gives it one. The
 * subscription fires once per sampled frame; useSyncExternalStore compares the
 * number and re-renders only when it moved, so a settled track costs nothing.
 * Rejected alternative: setState in the listener, which re-renders once per sample
 * even when the value is identical — the writer already deduplicates the DOM
 * write, but React would still burn a render for it.
 */
export function useTrack(track: Track): number {
  const subscribe = useCallback(
    (notify: () => void): (() => void) => track.subscribe(() => notify()),
    [track],
  );
  const read = useCallback((): number => track.value(), [track]);
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * The reduced-motion preference, read from the runtime's one environment.
 *
 * The environment is created lazily on the first client render and shared by the
 * process, the rule the engine's stage follows too: one matchMedia listener for
 * the tree instead of one per component. Rejected alternative: createEnvironment()
 * per hook call, which is the five-listeners problem the runtime package exists to
 * delete. Created lazily rather than at import because importing this module on a
 * server must not open a media query.
 */
function environment(): Environment {
  return getDocumentRuntime().env;
}

const subscribeNothing = (): (() => void) => (): void => {};
const readServerReducedMotion = (): boolean => false;

function subscribeReducedMotion(notify: () => void): () => void {
  return environment().onReducedMotionChange(() => notify());
}

function readReducedMotion(): boolean {
  return environment().reducedMotion();
}

/**
 * Whether the user asked for reduced motion. SSR-safe: a server render reports
 * false (there is no preference to read), and the client subscribes to the
 * environment's change listener.
 */
export function useReducedMotion(): boolean {
  const isClient = useIsClient();
  return useSyncExternalStore(
    isClient ? subscribeReducedMotion : subscribeNothing,
    isClient ? readReducedMotion : readServerReducedMotion,
    readServerReducedMotion,
  );
}
