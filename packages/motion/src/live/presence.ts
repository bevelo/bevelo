// Presence on real elements: the pure step decides the state, a runner plays each
// phase, and the end of a run is dispatched as a `settled` event naming its phase. A
// run is aborted the moment its phase is left, and its settle is dropped twice over:
// the abort signal says so, and the step ignores a settle for a phase it already left.
//
// @experimental — may change in any minor release.

import type { ReadableStore } from "@bevelo/runtime";
import { presenceGroupStep, presenceStep } from "../pure/presence";
import type { PresenceGroupState, PresenceMode, PresenceState } from "../pure/presence";

export { presenceGroupStep, presenceStep } from "../pure/presence";
export type {
  PresenceEvent,
  PresenceGroupEntry,
  PresenceGroupEvent,
  PresenceGroupState,
  PresenceMode,
  PresenceState,
} from "../pure/presence";

/** Runs one phase's visuals; resolves when done; stops when `signal` aborts. */
export type PresenceRunner = (el: Element, phase: "entering" | "exiting", signal: AbortSignal) => Promise<void>;

type Phase = "entering" | "exiting";

function isRunning(state: PresenceState): state is Phase {
  return state === "entering" || state === "exiting";
}

/** Each root's animations by element, every ancestor of a target included, for one frame. */
const frameIndex = /* @__PURE__ */ new WeakMap<Node, { readonly time: number; readonly byElement: Map<Element, Animation[]> }>();

/**
 * The animations of `el` and its subtree, as `el.getAnimations({ subtree: true })` returns them.
 * Element.getAnimations walks every animation in the document, so a group of n elements
 * settling in one frame would cost n x n; this reads the root's animations once per frame
 * `time` and indexes them by target and its ancestors.
 */
function animationsOf(el: Element, time: number): readonly Animation[] {
  const root = el.getRootNode() as Partial<DocumentOrShadowRoot> & Node;
  if (typeof root.getAnimations !== "function") return typeof el.getAnimations === "function" ? el.getAnimations({ subtree: true }) : [];
  let index = frameIndex.get(root);
  if (index === undefined || index.time !== time) {
    const byElement = new Map<Element, Animation[]>();
    for (const animation of root.getAnimations()) {
      for (let node = (animation.effect as KeyframeEffect | null)?.target ?? null; node !== null; node = node.parentElement) {
        const list = byElement.get(node);
        if (list === undefined) byElement.set(node, [animation]);
        else list.push(animation);
      }
    }
    index = { time, byElement };
    frameIndex.set(root, index);
  }
  return index.byElement.get(el) ?? [];
}

/** False for a loop that runs forever, like a spinner inside the element, and for a paused one: neither finishes. */
function ends(animation: Animation): boolean {
  return animation.playState !== "paused" && animation.effect?.getComputedTiming?.().endTime !== Infinity;
}

/**
 * Writes data-state, waits one animation frame so @starting-style and transitions exist, then
 * awaits every animation of the element and its subtree that ends (`getAnimations({ subtree: true })`).
 * An element with no running animation settles after that one frame. The wait uses the
 * element's window directly, so the entry carries no frame loop.
 */
export const cssRunner: PresenceRunner = (el, phase, signal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    el.setAttribute("data-state", phase);
    const view = el.ownerDocument.defaultView;
    const settle = (time: number): void => {
      if (signal.aborted) return;
      void Promise.allSettled(animationsOf(el, time).filter(ends).map((animation) => animation.finished)).then(() => resolve());
    };
    let cancel: () => void;
    if (view !== null && typeof view.requestAnimationFrame === "function") {
      const id = view.requestAnimationFrame(settle);
      cancel = () => view.cancelAnimationFrame(id);
    } else {
      const id = setTimeout(() => settle(Number.NaN), 16);
      cancel = () => clearTimeout(id);
    }
    signal.addEventListener(
      "abort",
      () => {
        cancel();
        resolve();
      },
      { once: true },
    );
  });

/** What a presence accepts at creation and on every `update`. */
export interface PresenceOptions {
  /** Plays each phase. Defaults to {@link cssRunner}. */
  readonly runner?: PresenceRunner;
  /** False: the first mount starts `open` instead of entering. Defaults to true. */
  readonly initial?: boolean;
  /** Called when an enter settles into `open`. */
  readonly onEnterComplete?: () => void;
  /** Called when an exit settles into `closed`. */
  readonly onExitComplete?: () => void;
}

/** What a host renders from: whether to keep the element mounted, and its state. */
export interface PresenceSnapshot {
  readonly mounted: boolean;
  readonly state: PresenceState;
}

/** One element's presence. */
export interface Presence extends ReadableStore<PresenceSnapshot> {
  /** Shows or hides. Idempotent. */
  setOpen(open: boolean): void;
  /**
   * Binds the element: writes `data-state` now and on each change, and plays phases on it.
   * Returns the detach, which aborts the running phase; attaching again restarts it.
   */
  attach(el: Element): () => void;
  /** Replaces the options; a new runner plays from the next phase. */
  update(options: PresenceOptions): void;
  /** Aborts the running phase and stops responding. */
  dispose(): void;
}

/** A small listener set shared by the two presence stores. */
function createEmitter(): { subscribe(listener: () => void): () => void; emit(): void } {
  const listeners = new Set<readonly [() => void]>();
  return {
    subscribe(listener) {
      const record: readonly [() => void] = [listener];
      listeners.add(record);
      return () => {
        listeners.delete(record);
      };
    },
    emit() {
      for (const record of Array.from(listeners)) if (listeners.has(record)) record[0]();
    },
  };
}

/** One element's run: the phase it plays and how to stop it. */
interface Run {
  readonly phase: Phase;
  readonly controller: AbortController;
}

/**
 * Starts `phase` on `el` and calls `settle` when it finishes, unless the run was aborted first.
 * A runner that rejects still settles: an element must not stay mounted because its visuals failed.
 */
function startRun(runner: PresenceRunner, el: Element, phase: Phase, settle: (phase: Phase) => void): Run {
  const controller = new AbortController();
  const finish = (): void => {
    if (!controller.signal.aborted) settle(phase);
  };
  void runner(el, phase, controller.signal).then(finish, finish);
  return { phase, controller };
}

/** Creates one element's presence, open or closed. */
export function createPresence(open: boolean, options: PresenceOptions = {}): Presence {
  let current = options;
  const emitter = createEmitter();
  let snapshot: PresenceSnapshot = {
    mounted: open,
    state: open ? (options.initial === false ? "open" : "entering") : "closed",
  };
  let el: Element | null = null;
  let run: Run | null = null;
  let disposed = false;

  function abort(): void {
    run?.controller.abort();
    run = null;
  }

  /** Makes the run match the state: abort a run for a phase that was left, start one for a new phase. */
  function reconcile(): void {
    const { state } = snapshot;
    if (run !== null && run.phase === state) return;
    abort();
    if (!isRunning(state)) return;
    // An exit with nothing on screen has nothing to wait for.
    if (el === null) {
      if (state === "exiting") dispatch("exiting");
      return;
    }
    run = startRun(current.runner ?? cssRunner, el, state, dispatch);
  }

  function apply(state: PresenceState): void {
    if (disposed || state === snapshot.state) return;
    const previous = snapshot.state;
    snapshot = { mounted: state !== "closed", state };
    el?.setAttribute("data-state", state);
    emitter.emit();
    if (previous === "entering" && state === "open") current.onEnterComplete?.();
    if (previous === "exiting" && state === "closed") current.onExitComplete?.();
    reconcile();
  }

  function dispatch(phase: Phase): void {
    apply(presenceStep(snapshot.state, { type: "settled", phase }));
  }

  return {
    get: () => snapshot,
    subscribe: emitter.subscribe,
    setOpen(next: boolean): void {
      apply(presenceStep(snapshot.state, { type: next ? "show" : "hide" }));
    },
    attach(next: Element): () => void {
      if (disposed) return () => {};
      if (el !== next) abort();
      el = next;
      next.setAttribute("data-state", snapshot.state);
      reconcile();
      // A detach stops the run but settles nothing: the host still renders a mounted state,
      // so the element comes back through `attach`, which starts the phase again.
      return () => {
        if (el !== next) return;
        el = null;
        abort();
      };
    },
    update(options: PresenceOptions): void {
      current = options;
    },
    dispose(): void {
      disposed = true;
      abort();
      el = null;
    },
  };
}

/** One member of a group as a host renders it. */
export interface PresenceEntry<T> {
  readonly key: string;
  /** The latest value for the key; an exiting entry keeps the last value it had. */
  readonly value: T;
  readonly state: PresenceState;
}

/** What a group accepts at creation and on every `update`. */
export type PresenceGroupOptions = PresenceOptions & {
  /** How exits are ordered against enters. Defaults to `sync`. */
  readonly mode?: PresenceMode;
};

/** A keyed list's presence. The store holds the mounted entries in render order. */
export interface PresenceGroup<T> extends ReadableStore<readonly PresenceEntry<T>[]> {
  /** Makes the entries follow `values`; exiting entries keep their last value. */
  sync(values: readonly T[], keyOf: (value: T) => string): void;
  /**
   * Binds a key's element. In `popLayout` mode an exiting element's offset box is read and it is
   * written `position: absolute` at that box, so its siblings reflow at once; the container needs
   * to be its offset parent. Returns the detach.
   */
  attach(key: string, el: HTMLElement): () => void;
  /** Replaces the options; a mode change applies from the next `sync`. */
  update(options: PresenceGroupOptions): void;
  /** Aborts every running phase and stops responding. */
  dispose(): void;
}

/** Inline styles a popped element had, restored when it comes back. */
interface Popped {
  readonly position: string;
  readonly top: string;
  readonly left: string;
  readonly width: string;
  readonly height: string;
}

/** What the group tracks per key beside its state. */
interface Member<T> {
  value: T;
  el: HTMLElement | null;
  run: Run | null;
  popped: Popped | null;
}

/** Creates a keyed presence group with no entries. Call `sync` with the first values. */
export function createPresenceGroup<T>(options: PresenceGroupOptions = {}): PresenceGroup<T> {
  let current = options;
  const emitter = createEmitter();
  let state: PresenceGroupState = { mode: options.mode ?? "sync", entries: [] };
  const members = new Map<string, Member<T>>();
  let states = new Map<string, PresenceState>();
  let snapshot: readonly PresenceEntry<T>[] = [];
  let synced = false;
  let disposed = false;

  interface PopMeasurement {
    readonly member: Member<T>;
    readonly top: number;
    readonly left: number;
    readonly width: number;
    readonly height: number;
  }

  function measurePop(member: Member<T>): PopMeasurement | null {
    const el = member.el;
    if (el === null || member.popped !== null) return null;
    const view = el.ownerDocument.defaultView;
    const computed = view?.getComputedStyle(el);
    return {
      member,
      top: el.offsetTop - (parseFloat(computed?.marginTop ?? "") || 0),
      left: el.offsetLeft - (parseFloat(computed?.marginLeft ?? "") || 0),
      width: el.offsetWidth,
      height: el.offsetHeight,
    };
  }

  function applyPop({ member, top, left, width, height }: PopMeasurement): void {
    const el = member.el;
    if (el === null || member.popped !== null) return;
    const { style } = el;
    member.popped = { position: style.position, top: style.top, left: style.left, width: style.width, height: style.height };
    style.position = "absolute";
    style.top = `${top}px`;
    style.left = `${left}px`;
    style.width = `${width}px`;
    style.height = `${height}px`;
  }

  function unpop(member: Member<T>): void {
    const { el, popped } = member;
    member.popped = null;
    if (el === null || popped === null) return;
    Object.assign(el.style, popped);
  }

  function settle(key: string, phase: Phase): void {
    commit(presenceGroupStep(state, { type: "settled", key, phase }));
  }

  /** Makes one member's run match its state. */
  function reconcile(key: string, member: Member<T>, entryState: PresenceState): void {
    if (member.run !== null && member.run.phase === entryState) return;
    member.run?.controller.abort();
    member.run = null;
    if (entryState !== "exiting") unpop(member);
    if (!isRunning(entryState)) return;
    if (member.el === null) {
      if (entryState === "exiting") settle(key, "exiting");
      return;
    }
    member.run = startRun(current.runner ?? cssRunner, member.el, entryState, (phase) => settle(key, phase));
  }

  function commit(next: PresenceGroupState): void {
    if (disposed || next === state) return;
    const previous = new Map(state.entries.map((entry) => [entry.key, entry.state]));
    state = next;
    const changed: [string, Member<T>, PresenceState][] = [];
    const pendingPops: PopMeasurement[] = [];
    states = new Map();
    for (const entry of next.entries) {
      states.set(entry.key, entry.state);
      const member = members.get(entry.key);
      if (member === undefined) continue;
      if (previous.get(entry.key) === entry.state) continue;
      if (entry.state === "exiting" && next.mode === "popLayout") {
        const measured = measurePop(member);
        if (measured !== null) pendingPops.push(measured);
      }
      member.el?.setAttribute("data-state", entry.state);
      changed.push([entry.key, member, entry.state]);
    }
    for (const measurement of pendingPops) {
      applyPop(measurement);
    }
    let exited = 0;
    for (const [key, member] of members) {
      if (states.has(key)) continue;
      member.run?.controller.abort();
      unpop(member);
      members.delete(key);
      if (previous.get(key) === "exiting") exited += 1;
    }
    publish();
    for (const [key, , entryState] of changed) {
      if (previous.get(key) === "entering" && entryState === "open") current.onEnterComplete?.();
    }
    for (let index = 0; index < exited; index += 1) current.onExitComplete?.();
    // A run can settle synchronously and commit again, so each member reads its state as of now.
    for (const [key, member] of changed) {
      const now = states.get(key);
      if (now !== undefined && members.get(key) === member) reconcile(key, member, now);
    }
  }

  /** Rebuilds the snapshot, keeping every unchanged entry object and the array when nothing moved. */
  function publish(): void {
    const byKey = new Map(snapshot.map((entry) => [entry.key, entry]));
    let moved = false;
    const next: PresenceEntry<T>[] = [];
    for (const entry of state.entries) {
      if (entry.state === "closed") continue;
      const member = members.get(entry.key)!;
      const prior = byKey.get(entry.key);
      const reuse = prior !== undefined && prior.state === entry.state && Object.is(prior.value, member.value);
      const item = reuse ? prior : { key: entry.key, value: member.value, state: entry.state };
      if (snapshot[next.length] !== item) moved = true;
      next.push(item);
    }
    if (!moved && next.length === snapshot.length) return;
    snapshot = next;
    emitter.emit();
  }

  return {
    get: () => snapshot,
    subscribe: emitter.subscribe,
    sync(values: readonly T[], keyOf: (value: T) => string): void {
      if (disposed) return;
      const keys: string[] = [];
      for (const value of values) {
        const key = keyOf(value);
        keys.push(key);
        const member = members.get(key);
        if (member === undefined) members.set(key, { value, el: null, run: null, popped: null });
        else member.value = value;
      }
      if (state.mode !== (current.mode ?? "sync")) state = { mode: current.mode ?? "sync", entries: state.entries };
      const first = !synced;
      synced = true;
      let next = presenceGroupStep(state, { type: "sync", keys });
      // A group created with `initial: false` shows its first keys already open.
      if (first && current.initial === false) {
        for (const entry of next.entries) {
          if (entry.state === "entering") next = presenceGroupStep(next, { type: "settled", key: entry.key, phase: "entering" });
        }
      }
      if (next === state) publish();
      else commit(next);
    },
    attach(key: string, el: HTMLElement): () => void {
      const member = members.get(key);
      if (disposed || member === undefined) return () => {};
      if (member.el !== el) {
        member.run?.controller.abort();
        member.run = null;
        // Saved inline styles belong to the element they were read from.
        member.popped = null;
      }
      member.el = el;
      const entryState = states.get(key) ?? "closed";
      el.setAttribute("data-state", entryState);
      if (entryState === "exiting" && state.mode === "popLayout") {
        const measured = measurePop(member);
        if (measured !== null) applyPop(measured);
      }
      reconcile(key, member, entryState);
      // A detach stops the run but settles nothing; the element comes back through `attach`.
      return () => {
        if (members.get(key) !== member || member.el !== el) return;
        member.run?.controller.abort();
        member.run = null;
        member.el = null;
      };
    },
    update(options: PresenceGroupOptions): void {
      current = options;
    },
    dispose(): void {
      disposed = true;
      for (const member of members.values()) {
        member.run?.controller.abort();
        member.run = null;
      }
    },
  };
}
