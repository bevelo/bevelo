// Presence over a keyed list: which children the host should render, and when a
// leaving child may be unmounted.
//
// This is a second machine, not a generalisation of `createPresence` next door. That one
// owns a single progress number and interpolates it; a list owns keys, and two children
// can be leaving on different schedules. The vocabulary is shared on purpose — "exiting"
// means the same thing in both, a mounted child the host may not drop yet — but the
// state is not: reusing the single-element machine here would need one progress number
// per key, which is a track, and a track per key already exists on the stage.
//
// The rule that makes this a machine rather than a timer: a key is removed only when
// its own stage reports `settled`. Rejected alternative: a fixed 200 ms timeout, which
// is what turns an interrupted exit into a ghost and a zero-duration exit into a
// 200 ms delay. A timeout is also a second source of truth next to the segment that
// already knows how long it runs.
//
// Two things are reported rather than polled. `subscribe` is told about every change the
// machine makes to `entries`, with the new array; `detach` is the verb a host with no exit
// to play (a route change, a parent unmounting its subtree) uses to drop a key now. Both
// exist because a host otherwise mirrors the phases after every `sync`, which is the same
// information computed twice — and because a phase that changes on a *frame* (entering to
// present, exiting to gone) is not a moment the host can see at all.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { FrameLoop } from "@bevelo/runtime";
import type { Stage } from "./types";

/** Where a keyed child is: arriving, listed, or leaving. */
export type PresenceEntryPhase = "entering" | "present" | "exiting";

/** How entering children are ordered against leaving ones. */
export type PresenceMode = "sync" | "wait" | "keep";

/** One key as the host should render it. */
export interface PresenceEntry<K> {
  readonly key: K;
  readonly phase: PresenceEntryPhase;
}

/**
 * How `attach` hands a stage over.
 *
 * A presence list never creates a stage: the host owns the element and the engine's stage is
 * built with it (a React adapter's layout effect, a component's mount). So by default the
 * list only *borrows* the stage to ask whether an exit is over, and the host disposes it —
 * disposing a stage the host is still using is the double-teardown that makes the next
 * write inert. A host that does build a stage per key for the list itself says so here, and
 * then the list disposes it wherever the entry goes: `detach`, a settled exit, or
 * `dispose`. Rejected alternative: inferring ownership from who created it, which the list
 * cannot see.
 */
export interface PresenceAttachOptions {
  /** True when the stage was created for this entry and the list should dispose it. Defaults to false. */
  readonly owned?: boolean;
}

/** What the machine needs to run. */
export interface PresenceListOptions {
  /**
   * The loop the settle is observed on. Required, not defaulted to a process loop: a
   * stage inherits one because it has an element to belong to, while presence has
   * neither an element nor a document, and a default here would hide the second clock a
   * browser test and a manual test must not have.
   */
  readonly frame: FrameLoop;
  /** The ordering policy. Defaults to "sync". */
  readonly mode?: PresenceMode;
  /** A label for diagnostics and error messages. */
  readonly name?: string;
}

/** Presence over a keyed list. The caller owns the stages and the disposal. */
export interface PresenceList<K> {
  /**
   * The keys to render, in render order, with their phase.
   *
   * The array is rebuilt only when the machine changed, so a host that reads it twice
   * in one render gets one array and a memoised child sees one dependency. Rejected
   * alternative: a fresh array per read, which makes every component that receives it
   * re-render for a change that did not happen.
   */
  readonly entries: readonly PresenceEntry<K>[];
  /** Change the ordering policy without losing mounted entries. */
  setMode(mode: PresenceMode): void;
  /**
   * The keys the host wants this render. Call it on every render, including the ones
   * where nothing changed: it is also what turns an "entering" child into "present".
   */
  sync(keys: readonly K[]): void;
  /**
   * The stage that decides when this key's exit is over. Call it when the child's
   * element exists. A key with no stage counts as settled, because there is nothing
   * animating, and waiting for a stage that may never be attached is the ghost a
   * timeout was trying to avoid.
   *
   * Re-attaching is how a child whose element changed (a tag swap) keeps the machine
   * pointed at the new stage; it replaces the old one and keeps the ownership flag.
   */
  attach(key: K, stage: Stage, options?: PresenceAttachOptions): void;
  /**
   * Fires with the new `entries` array whenever the machine changes it: membership, a
   * phase, or the render order. The argument is the same array the getter hands out, so a
   * host can store it and compare by identity — which is what makes the pair
   * `useSyncExternalStore(list.subscribe, () => list.entries)` work with no adapter state.
   *
   * Why the whole array rather than the one entry that changed: a removal has no entry to
   * hand over, and a reorder has no per-entry answer at all, so a per-entry callback could
   * not describe two of the three changes without inventing an entry or dropping the change.
   * Rejected alternative: a `revision` counter the host compares and pulls from, which
   * makes every consumer write the same "did it change?" check and turns a missed read into
   * a silently stale list.
   *
   * Called synchronously, including from `sync()` — the machine's contract is that `sync`
   * is called during render, so a listener must treat a notification as a store change
   * (schedule a render, do not mutate the list from it). A listener that changes the list
   * is not re-entered: it hears the next snapshot in a follow-up dispatch once the current
   * one has finished. Not called by `dispose()`, which is teardown, not a change.
   */
  subscribe(listener: (entries: readonly PresenceEntry<K>[]) => void): () => void;
  /**
   * Removes a key now, with no exit animation: the "the host already unmounted it" case — a
   * route change, a parent dropping a subtree, an element moved to another list. The entry
   * is gone before this call returns and the key is never reported through `onSettled`,
   * because there is no settle: the host is not waiting to unmount anything.
   *
   * A stage attached with `owned: true` is disposed here, since the entry it belonged to no
   * longer exists. In `wait` mode, dropping the last leaving key releases the held ones in
   * the same call. An unknown key, or a key whose stage was never attached, is a no-op:
   * teardown paths call this twice, and a throw there is a crash during unmount.
   */
  detach(key: K): void;
  /**
   * Marks an exiting key's stage as settled: the host's safeToRemove. The
   * observe pass removes the key on its next beat and fires `onSettled`, which
   * is the same path a natural settle takes — the exit just ends early. An
   * unknown key or one that is not exiting is a no-op: safeToRemove outside an
   * exit has nothing to complete.
   */
  forceSettle(key: K): void;
  /**
   * Called once per leaving key, in the frame after which its stage settled: the host
   * unmounts that key here. Returns the unsubscribe.
   */
  onSettled(listener: (key: K) => void): () => void;
  /** Stops observing and forgets every key. Fires no settle callbacks. */
  dispose(): void;
}

/** One listed key. `stage` stays undefined until the host attaches one. */
interface EntryRecord {
  phase: PresenceEntryPhase;
  /** safeToRemove's mark: the host says the exit is done regardless of the stage. */
  forcedSettle?: boolean;
  stage: Stage | undefined;
  /** True when the stage belongs to this entry, so every way out of the entry disposes it. */
  owned: boolean;
}

/** The two switches a mode sets. */
interface ModePolicy {
  /** Whether a new child may start while one is leaving. */
  readonly overlap: boolean;
  /** Whether a leaving entry keeps its slot in the render order. */
  readonly holdSlot: boolean;
}

/**
 * The three modes as one ordering policy, not three mechanisms.
 *
 * "sync" and "keep" differ only in *where* a leaving entry is listed, never in when it
 * is removed: both let a new child start while an old one leaves. "keep" holds the
 * entry in the slot it had so a host that renders `entries` in flow keeps the layout until
 * the exit is over; "sync" trails it after the live keys so a host that positions it
 * absolutely closes the gap immediately. "wait" sets the other switch: no child starts
 * until every leaving entry has settled. Rejected alternative: three code paths, which
 * is how "sync" and "keep" end up with different removal rules for the same question.
 */
const MODES: Readonly<Record<PresenceMode, ModePolicy>> = {
  sync: { overlap: true, holdSlot: false },
  wait: { overlap: false, holdSlot: false },
  keep: { overlap: true, holdSlot: true },
};

function resolveMode(mode: PresenceMode): ModePolicy {
  const policy = MODES[mode];
  // Reachable from JavaScript, where the union is not enforced; accepting an unknown
  // mode would silently pick the default and hide a typo in a host's config.
  if (policy === undefined) {
    throw new TypeError('presence has an unknown mode: "' + String(mode) + '"');
  }
  return policy;
}

function NOOP(): void {}

/** Creates presence over a keyed list. */
export function createPresenceList<K>(options: PresenceListOptions): PresenceList<K> {
  const { frame } = options;
  let mode = resolveMode(options.mode ?? "sync");
  const label = options.name === undefined ? "presence" : "presence:" + options.name;

  // Every listed key: present, entering or exiting. Keys the host asked for but wait
  // mode is holding back are deliberately not in here — they are the difference between
  // `desired` and this map.
  const records = new Map<K, EntryRecord>();
  /** Every listed key in render order, leaving ones included. */
  let order: K[] = [];
  /** The host's last key list, in its order. */
  let desired: K[] = [];
  /** Keys whose stage settled this frame, before their listeners hear about it. */
  const settledNow: K[] = [];
  const listeners = new Set<(key: K) => void>();
  /** Listeners of `subscribe`: told about the entry set, not about a settle. */
  const subscribers = new Set<(entries: readonly PresenceEntry<K>[]) => void>();
  /** True while a dispatch is running, so a listener that changes the list is not re-entered. */
  let notifying = false;
  /** Set when a change lands during a dispatch: the listeners hear it after this one. */
  let notifyAgain = false;
  let snapshot: readonly PresenceEntry<K>[] = [];
  let disposed = false;

  function phaseOf(key: K): PresenceEntryPhase {
    const record = records.get(key);
    // Unreachable: `order` is only ever built from keys that have a record, and a
    // record is only deleted together with its key. Thrown rather than defaulted so a
    // future removal bug is loud instead of rendering a child twice.
    if (record === undefined) {
      throw new Error(label + ": the render order names a key with no entry");
    }
    return record.phase;
  }

  function hasExiting(): boolean {
    for (const record of records.values()) if (record.phase === "exiting") return true;
    return false;
  }

  /** A key is over when its stage says so; no stage means nothing is animating. */
  function isSettled(record: EntryRecord): boolean {
    return record.stage === undefined || record.stage.settled || record.forcedSettle === true;
  }

  /** The render order: live keys in the host's order, leaving keys per the mode. */
  function computeOrder(): K[] {
    const listed: K[] = [];
    for (const key of desired) {
      const record = records.get(key);
      if (record === undefined || record.phase === "exiting") continue;
      listed.push(key);
    }
    if (!mode.holdSlot) {
      // Leaving keys trail the live ones: a host can place them over the gap that just
      // closed, and the live part of the list is exactly the order a flow layout reads.
      for (const key of order) {
        const record = records.get(key);
        if (record !== undefined && record.phase === "exiting") listed.push(key);
      }
      return listed;
    }
    // Keep mode: a leaving key stays next to the neighbours it had. Its anchor is the
    // first key after its old position that is still listed; a key whose whole tail has
    // gone is appended, which is the only slot left.
    for (const [position, key] of order.entries()) {
      const record = records.get(key);
      if (record === undefined || record.phase !== "exiting") continue;
      let insertAt = listed.length;
      for (let next = position + 1; next < order.length; next += 1) {
        const candidate = order[next];
        if (candidate === undefined) continue;
        const anchor = listed.indexOf(candidate);
        if (anchor >= 0) {
          insertAt = anchor;
          break;
        }
      }
      listed.splice(insertAt, 0, key);
    }
    return listed;
  }

  /**
   * Forgets an entry's record, and with it the stage the list may own.
   *
   * The one place an entry's stage is disposed, whichever way the entry goes: `detach`,
   * a settled exit, or the list's own teardown. A stage attached without ownership is left
   * alone — the host built it and the host tears it down, and a list that disposed a stage
   * a component is still writing to would turn the host's next frame into a no-op.
   */
  function releaseRecord(record: EntryRecord): void {
    const stage = record.stage;
    record.stage = undefined;
    if (record.owned) stage?.dispose();
  }

  /**
   * Tells `subscribe` listeners that `entries` changed.
   *
   * A copy is iterated, for the rule the settle dispatch follows: a listener that
   * unsubscribes during the dispatch must not make the next listener skip the change it was
   * told about. A listener that changes the list (a re-render calling `sync`) is not
   * re-entered mid-call: the change is folded into one follow-up dispatch after the current
   * one, so no listener sees a half-applied list.
   */
  function notify(): void {
    if (subscribers.size === 0) return;
    if (notifying) {
      notifyAgain = true;
      return;
    }
    notifying = true;
    try {
      do {
        notifyAgain = false;
        for (const listener of [...subscribers]) listener(snapshot);
      } while (notifyAgain);
    } finally {
      notifying = false;
    }
  }

  /**
   * Rebuilds the snapshot the host reads, keeping its identity when nothing changed.
   *
   * The comparison walks keys and phases instead of building a candidate array first:
   * this runs on every sync and on every frame that promotes or retires a key, and a
   * 200-row list would otherwise allocate 200 short-lived objects per render.
   */
  function render(): boolean {
    const nextOrder = computeOrder();
    let same = nextOrder.length === snapshot.length;
    if (same) {
      for (let index = 0; index < nextOrder.length; index += 1) {
        const key = nextOrder[index];
        const entry = snapshot[index];
        if (entry === undefined || key === undefined || entry.key !== key) {
          same = false;
          break;
        }
        if (entry.phase !== phaseOf(key)) {
          same = false;
          break;
        }
      }
    }
    order = nextOrder;
    if (same) return false;
    snapshot = nextOrder.map((key) => ({ key, phase: phaseOf(key) }));
    // Inside render, so every caller gets the notification exactly when the snapshot is
    // replaced: a sync, a frame that promoted a key, a frame that retired one, a detach.
    notify();
    return true;
  }

  /**
   * Starts the keys wait mode is holding, once nothing is leaving. Returns whether any
   * started, which is the frame request the newly listed children need in order to be
   * observed at all.
   */
  function startHeld(): boolean {
    // Every mode that overlaps starts its children in sync(), so there is never a held
    // key to drain.
    if (mode.overlap) return false;
    if (hasExiting()) return false;
    let started = false;
    // Host order, not arrival order: a held key keeps the position the host asked for,
    // so two syncs during one exit cannot reorder the list.
    for (const key of desired) {
      if (records.has(key)) continue;
      records.set(key, { phase: "entering", stage: undefined, owned: false });
      started = true;
    }
    return started;
  }

  /**
   * The frame's only presence work: read every unfinished key's stage, then either
   * promote it (entering -> present) or retire it (exiting -> gone).
   *
   * It runs in the write pass at the commit beat, after the stages have sampled and
   * written: a settle is only true once the last segment stopped, and the callback this
   * job fires unmounts an element, which is a DOM mutation and therefore write-pass
   * work. Rejected alternative: detect in the compute pass and dispatch in a second
   * write job, which needs two jobs and leaves a frame in which `entries` lists a key the
   * machine has already decided to remove.
   */
  const unobserve = frame.job({
    kind: "write",
    beat: "commit",
    name: label + ":observe",
    run: (): void => {
      if (disposed) return;
      let changed = false;
      for (const key of order) {
        const record = records.get(key);
        if (record === undefined || record.phase === "present" || !isSettled(record)) continue;
        if (record.phase === "entering") {
          record.phase = "present";
          changed = true;
          continue;
        }
        records.delete(key);
        // The exit is over, so an owned stage has done its job: dispose it here rather than
        // leaving the host to remember, which is what "the list owns it" has to mean.
        releaseRecord(record);
        settledNow.push(key);
        changed = true;
      }
      // A promoted held key is a new child for the host and a new stage to watch, so the
      // frame that lists it owes it one observation of its own.
      const started = startHeld();
      if (changed || started) render();
      if (started) frame.request();
      if (settledNow.length === 0) return;
      // Every state change is finished before a listener runs: a listener re-renders and
      // calls sync(), which mutates the same records, so dispatching from inside the loop
      // above would walk a list being rewritten underneath it.
      const batch = settledNow.splice(0);
      for (const key of batch) {
        // A copy, so a listener that subscribes (or unsubscribes) during the dispatch
        // cannot change who hears about the key it is being told about.
        for (const listener of [...listeners]) listener(key);
      }
    },
  });

  // Registering a job is itself a request, so creating the machine pays one frame the
  // same way creating a stage does. Rejected alternative: register on the first exit,
  // which makes the first observation depend on which code path requested it.
  const presence: PresenceList<K> = {
    get entries(): readonly PresenceEntry<K>[] {
      return snapshot;
    },

    sync(keys: readonly K[]): void {
      if (disposed) throw new Error(label + ": cannot sync after dispose");
      const wanted = new Set<K>();
      for (const key of keys) {
        // Two children cannot share one entry; this is the duplicate-key bug, and
        // presence does not survive it. Thrown rather than deduped, because a silent
        // dedupe renders one child and hides the other.
        if (wanted.has(key)) {
          throw new Error(label + ": sync names " + String(key) + " twice; keys must be unique");
        }
        wanted.add(key);
      }

      // A listed key the host stopped asking for starts leaving. It keeps its entry and
      // its stage: that is what lets the element animate out at all.
      for (const [key, record] of records) {
        if (wanted.has(key) || record.phase === "exiting") continue;
        delete record.forcedSettle;
        record.phase = "exiting";
      }

      // Read once, before the revival loop can turn the last leaver back into a member:
      // whether a new child may start is a question about the list as the host left it
      // on the previous render, not about the one being built now.
      const leaving = hasExiting();
      for (const key of keys) {
        const record = records.get(key);
        if (record === undefined) {
          if (!mode.overlap && leaving) continue; // wait mode: held, not listed
          records.set(key, { phase: "entering", stage: undefined, owned: false });
          continue;
        }
        // A key that comes back while leaving is revived, not re-created: same entry,
        // same stage, and the exit reverses from where it is. Rejected alternative:
        // treating the reappearance as a fresh child, which remounts the element and
        // restarts the enter from its first pixel.
        if (record.phase === "exiting") {
          record.phase = "present";
          delete record.forcedSettle;
        }
      }

      desired = [...keys];
      // A key that disappeared while held was never mounted, so it needs no exit and no
      // callback: onSettled means "a mounted child may now be unmounted". That is the
      // whole reason a held key is the difference between `desired` and the records.
      // Drained here as well as on a frame, because reviving the last leaver in this very
      // sync is what lets a wait-mode queue start without waiting for a settle that will
      // never come.
      if (startHeld()) {
        render();
        frame.request();
        return;
      }
      // The render also covers a pure reorder, where no phase changed but the order did.
      if (render()) frame.request();
    },

    setMode(next: PresenceMode): void {
      const resolved = resolveMode(next);
      if (mode === resolved || disposed) return;
      mode = resolved;
      const started = startHeld();
      if (render() || started) frame.request();
    },

    attach(key: K, stage: Stage, attachOptions: PresenceAttachOptions = {}): void {
      if (disposed) return;
      const record = records.get(key);
      // Ignored rather than thrown: a child's cleanup can run after its entry was
      // removed (the unmount lands a frame after the settle), and a teardown race must
      // not throw inside a renderer's commit. Rejected alternative: throwing, which
      // turns "the exit finished first" into a crash.
      if (record === undefined) return;
      const previous = record.stage;
      // A re-attach with a different stage is an element swap. If the old stage was ours it
      // is now unreachable, so it goes with the same rule every other way out follows.
      if (record.owned && previous !== undefined && previous !== stage) previous.dispose();
      record.stage = stage;
      // Omitted keeps the flag a previous attach set: a React child re-attaches on every
      // commit without options, and resetting ownership there would leak the stage it owns.
      record.owned = attachOptions.owned ?? record.owned;
    },

    subscribe(listener: (entries: readonly PresenceEntry<K>[]) => void): () => void {
      if (disposed) return NOOP;
      subscribers.add(listener);
      return () => {
        subscribers.delete(listener);
      };
    },

    detach(key: K): void {
      // Inert after dispose, like attach: a route cleanup can run after the tree is gone.
      if (disposed) return;
      const record = records.get(key);
      // Unknown key, already-removed key, or a key wait mode is still holding (it has no
      // record): nothing to detach, and teardown paths call this twice.
      if (record === undefined) return;
      records.delete(key);
      releaseRecord(record);
      // The key stays in `desired`: that is the host's last list, and a later sync that names
      // the key again is the child coming back (a route change and back), which starts a
      // fresh entering entry rather than reviving a detach.
      const started = startHeld();
      if (render() || started) frame.request();
    },

    forceSettle(key: K): void {
      if (disposed) return;
      const record = records.get(key);
      // Only an exiting key has a settle to force: entering/present keys are not
      // leaving, and safeToRemove on them has nothing to complete.
      if (record === undefined || record.phase !== "exiting") return;
      record.forcedSettle = true;
      // The observe job only runs on requested frames; without this the mark
      // would sit until something else happened to ask for one.
      frame.request();
    },

    onSettled(listener: (key: K) => void): () => void {
      if (disposed) return NOOP;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      unobserve();
      // No callback is fired for a key that was still leaving: the machine is gone, so
      // the host is unmounting everything anyway, and a settle after teardown would be a
      // frame job calling into a torn-down tree.
      for (const record of records.values()) releaseRecord(record);
      records.clear();
      listeners.clear();
      subscribers.clear();
      desired = [];
      order = [];
      settledNow.length = 0;
      snapshot = [];
    },
  };

  return presence;
}
