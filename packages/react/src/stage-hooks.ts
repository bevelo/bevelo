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
import { composeOrigin, composeTransform, createStage } from "@ui-kit/motion";
import type { Policy, PropertyRole, Stage, StageOptions, Track, TrackSpec } from "@ui-kit/motion";
import { createEnvironment } from "@ui-kit/runtime";
import type { Environment, FrameLoop } from "@ui-kit/runtime";
import { useIsClient, useIsomorphicLayoutEffect } from "./use-component";

/** What a host animates: a property name to its target value. */
export type StageIntent = Readonly<Record<string, number>>;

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
  /** The policy every track inherits unless the property's role says otherwise. */
  readonly policy?: Policy;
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
function roleOf(property: string): PropertyRole {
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
    style[property] = cssText(value);
  }
  const transform = composeTransform(intent);
  if (transform.length > 0) style["transform"] = transform;
  const origin = composeOrigin(intent);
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
    role: roleOf(name),
    intent: (): number => {
      const next = intent()[name];
      if (next !== undefined) held = next;
      return held;
    },
  };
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
    ...(options.reducedMotion === undefined ? {} : { reducedMotion: options.reducedMotion }),
    ...(options.name === undefined ? {} : { name: options.name }),
  };
}

/** Whether two intents say the same thing: the same properties at the same values. */
function sameIntent(a: StageIntent, b: StageIntent): boolean {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  for (const name of names) {
    if (a[name] !== b[name]) return false;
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
 * The loop, the policy and the reduced-motion answer are read when the stage is
 * created and belong to it: changing one later is a remount, not a prop update.
 * That is deliberate — a host writes the policy inline, so a policy that re-created
 * the engine would restart every segment on every render.
 */
export function useStage(intent: StageIntent, options: StageEngineOptions = {}): StageHandle {
  const isClient = useIsClient();
  const node = useRef<Element | null>(null);
  const entry = useRef<EngineEntry | null>(null);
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
        stage: createStage(element, engineOptions(options)),
        registered: new Set<string>(),
        mounted: false,
        disposed: false,
      };
      entry.current = live;
    }
    live.mounted = true;
    // Registering happens before the first paint and is flushed immediately, so the
    // element starts exactly where the server markup left it instead of waiting for
    // a frame the host never asked for.
    for (const [name, value] of Object.entries(intentRef.current)) {
      if (live.registered.has(name)) continue;
      live.stage.track(bindTrack(name, value, () => intentRef.current));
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
let sharedEnvironment: Environment | null = null;

function environment(): Environment {
  return sharedEnvironment ?? (sharedEnvironment = createEnvironment());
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
