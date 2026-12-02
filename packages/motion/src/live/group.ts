// A group: a set of stage-owned animations that start together, in an order.
//
// The group is a schedule, not a second animation system. Every child keeps its own
// stage, its own tracks and its own policy; the group owns the one thing a track cannot
// know — *when* a child's target is allowed to change. It exposes that as a gate an
// intent reads: targetOf() answers with the value the current play is travelling to, or
// undefined while the child is still being held. A gate is data behind a function, so
// nothing here reaches into a track, and nothing in the engine had to widen for it:
// "intent is a function" was already the seam. Rejected alternative: a group that owns
// the tracks, which puts two owners on one property's policy and forces the group to be
// told every property name before anything can move.
//
// Time is frames, never timers. play() records the frame loop's clock reading, the
// schedule is a compute job on that same loop, and a release happens on the first frame
// at or after its offset — so a test advances a manual loop and asserts the order, and
// the browser runs the code the test ran.
//
// Two jobs, and the beats are the design:
// - "intent" (before every stage samples) opens gates, so a released child starts its
//   segment in the frame it was scheduled for rather than one frame later.
// - "commit" (after every stage sampled) reads stage.settled, so "landed" cannot be
//   confused with "has not noticed the new target yet": the frame a parent is told to
//   move is never the frame it counts as done.
// Rejected alternative: one job on the default "sample" beat, which is either a frame
// late on every release or starts the children before the parent moves, depending on
// job registration order.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { FrameLoop } from "@bevelo/runtime";
import type { Stage } from "./types";

/** Where a stagger starts: the first child, the last, or the middle and outwards. */
export type GroupDirection = "forward" | "reverse" | "center";

/**
 * How the group's own stage relates to its children: it travels before them, after
 * them, or alongside the first child.
 */
export type GroupWhen = "beforeChildren" | "afterChildren" | "together";

/** The values a play travels every child to, keyed by track name. */
export type GroupTarget = Readonly<Record<string, number>>;

/** What one play does: how the children are spread out, and when the group itself moves. */
export interface GroupPlayOptions {
  /** Milliseconds between consecutive child starts. Defaults to 0: every child together. */
  readonly stagger?: number;
  /** Milliseconds before the first child starts. Defaults to 0. */
  readonly delay?: number;
  /** Which child starts first. Defaults to `"forward"`. */
  readonly direction?: GroupDirection;
  /** Where the group's own stage travels relative to the children. Defaults to `"together"`. */
  readonly when?: GroupWhen;
}

/** What a group needs. */
export interface GroupOptions {
  /** The loop decisions are taken on. The group schedules on it and never on requestAnimationFrame. */
  readonly frame: FrameLoop;
  /**
   * The group's own stage, when the group itself travels (a panel that opens before its
   * rows). Its tracks read {@link Group.selfTarget}; without it, `when` has nothing to
   * order and the children are the whole schedule.
   */
  readonly stage?: Stage;
  /** A label for diagnostics and test failures. */
  readonly name?: string;
}

/**
 * A schedule over child stages.
 *
 * The group never builds a segment: it decides when each child's intent is allowed to
 * change, and the child's stage — its policy, its tracks — does the rest.
 */
export interface Group {
  /**
   * Registers a child under `key`. Returns the remove, so a host can unmount one row
   * without tearing the schedule down. The stage is never disposed by the group.
   */
  add(key: string, stage: Stage): () => void;
  /**
   * The target the group currently holds for one of a child's tracks, or undefined while
   * that child is still being held. Read from a track's intent:
   * `intent: () => group.targetOf("row-a", "y") ?? 240` — the fallback is the child's
   * rest value, which is what keeps a held child still.
   */
  targetOf(key: string, property: string): number | undefined;
  /** The same gate for the group's own stage, keyed by nothing because there is one. */
  selfTarget(property: string): number | undefined;
  /**
   * Travels every child to `target`, releasing them in the order the options select.
   * Resolves once every child (and the group's own stage, when it travels) has landed;
   * it never rejects.
   *
   * A play while one is in flight retargets: children already travelling keep their
   * continuity and re-segment, children still held take the new schedule. Rejected
   * alternative: queue it, which makes a fast open/close/open feel a whole animation
   * behind the pointer.
   */
  play(target: GroupTarget, options?: GroupPlayOptions): Promise<void>;
  /** True while the play in flight replaced one that had not finished. */
  readonly interrupted: boolean;
  /** True when no play is in flight: every released child has landed. */
  readonly settled: boolean;
  /** Removes the schedule's jobs. The children's stages keep their values and finish their travel. */
  dispose(): void;
}

/** One registered child: its stage, the bag the gate answers with, and its slot. */
interface ChildEntry {
  readonly key: string;
  readonly stage: Stage;
  /** What targetOf answers. Empty until the child's gate opens for the first time. */
  targets: GroupTarget;
  /** True once the gate opened; a child that has travelled is never held again. */
  open: boolean;
  /** Milliseconds after the run's origin at which the gate opens. */
  offset: number;
}

/** One play in flight. Replaced, never mutated into a new schedule, so a retarget is total. */
interface Run {
  readonly target: GroupTarget;
  readonly stagger: number;
  readonly delay: number;
  readonly direction: GroupDirection;
  readonly when: GroupWhen;
  /**
   * The frame time the children's clock starts. Null only for `beforeChildren`: the
   * children's clock cannot start until the group's own stage has landed.
   */
  origin: number | null;
  /** True once the group's own stage has been pointed at the target. */
  groupReleased: boolean;
  /** How many slots the schedule was laid out for; a child added later appends one. */
  slots: number;
  /** True when this run replaced one that had not settled. */
  readonly retargeted: boolean;
}

/**
 * Distance from where the stagger starts, in slots. Mirrors the delay table of
 * orchestration's stagger — "center" measures from the middle, so a four-child ripple
 * starts 20 ms from the centre and reaches both ends together. Rejected alternative: a
 * different formula here, which would make the same word mean two timings in one package.
 */
function slotRank(index: number, count: number, direction: GroupDirection): number {
  if (direction === "reverse") return count - 1 - index;
  if (direction === "center") return Math.abs(index - (count - 1) / 2);
  return index;
}

/** Creates a group: a schedule over child stages, measured in frames on `options.frame`. */
export function createGroup(options: GroupOptions): Group {
  const frame = options.frame;
  const panel = options.stage;
  const label = options.name === undefined ? "group" : "group:" + options.name;
  const children = new Map<string, ChildEntry>();
  /**
   * The gate's last answer for a child that has been removed. A remove is usually the first
   * half of an unmount, so the stage may still sample one more frame; answering from here
   * keeps that frame from turning teardown into an exception, while a key that was never
   * added still throws. Rejected alternative: forgetting the child outright, which makes
   * the order of remove() and stage.dispose() matter.
   */
  const retired = new Map<string, GroupTarget>();
  /** Resolvers for every promise handed out that has not settled yet. */
  const waiting: (() => void)[] = [];
  /** What selfTarget answers. Empty until the group's own stage is pointed somewhere. */
  let self: GroupTarget = {};
  let run: Run | null = null;
  let disposed = false;

  const assertLive = (operation: string): void => {
    if (disposed) throw new Error(label + ": cannot " + operation + " after dispose");
  };

  const requireWait = (name: string, value: number): number => {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(label + ": " + name + " must be finite and >= 0, received " + String(value));
    }
    return value;
  };

  const requireDirection = (value: GroupDirection): GroupDirection => {
    if (value !== "forward" && value !== "reverse" && value !== "center") {
      throw new RangeError(
        label + ': direction must be "forward", "reverse" or "center", received ' + String(value),
      );
    }
    return value;
  };

  const requireWhen = (value: GroupWhen): GroupWhen => {
    if (value !== "beforeChildren" && value !== "afterChildren" && value !== "together") {
      throw new RangeError(
        label +
          ': when must be "beforeChildren", "afterChildren" or "together", received ' +
          String(value),
      );
    }
    return value;
  };

  /** Points the group's own stage at the run's target. Idempotent per run. */
  const pointSelf = (active: Run): void => {
    self = active.target;
    active.groupReleased = true;
  };

  /**
   * True when every child's gate is open and its stage has landed. A stage with no tracks
   * is settled by definition, so a child that was never given one cannot hold the group
   * open forever.
   */
  const childrenLanded = (): boolean => {
    for (const child of children.values()) {
      if (!child.open || !child.stage.settled) return false;
    }
    return true;
  };

  /** Ends the run and releases every promise waiting on it. */
  const finish = (): void => {
    run = null;
    for (const resolve of waiting.splice(0)) resolve();
  };

  const releaseJob = frame.job({
    kind: "compute",
    beat: "intent",
    name: label + ":release",
    run: (now: number): void => {
      const active = run;
      if (active === null) return;

      // The group's own stage leads, or moves with its children. "afterChildren" is the
      // one arrangement that waits, and it waits below, once the children have landed.
      if (panel !== undefined && !active.groupReleased && active.when !== "afterChildren") {
        pointSelf(active);
      }

      if (active.origin !== null) {
        for (const child of children.values()) {
          if (child.open) continue;
          if (now < active.origin + child.offset) continue;
          // Opening the gate is the whole release: the stage's own sample, later in this
          // same frame, sees the new intent and starts its segment from continuity.
          child.open = true;
          child.targets = active.target;
        }
      }

      if (
        panel !== undefined &&
        !active.groupReleased &&
        active.when === "afterChildren" &&
        childrenLanded()
      ) {
        pointSelf(active);
      }

      // Explicit demand, the same rule every stage follows: a schedule in flight is awake,
      // and a settled group spends no frames. Without it the loop sleeps between two
      // stagger offsets and the schedule stalls until something else asks for a frame.
      frame.request();
    },
  });

  const settleJob = frame.job({
    kind: "compute",
    beat: "commit",
    name: label + ":settle",
    run: (now: number): void => {
      const active = run;
      if (active === null) return;

      // Every stage has sampled by this beat, so `settled` here means "the value is the
      // target", not "the new target has not been read yet" — which is what lets
      // beforeChildren wait for a frame that actually moved the parent.
      if (active.origin === null && panel !== undefined && active.groupReleased && panel.settled) {
        active.origin = now;
      }
      if (panel !== undefined && !(active.groupReleased && panel.settled)) return;
      if (!childrenLanded()) return;
      finish();
    },
  });

  return {
    add(key: string, stage: Stage): () => void {
      assertLive("add a child");
      if (children.has(key)) {
        throw new Error(label + ': child "' + key + '" is already in the group; add() returns the remove');
      }
      // A key added again starts from scratch rather than inheriting a previous gate.
      retired.delete(key);
      const entry: ChildEntry = { key, stage, targets: {}, open: false, offset: 0 };
      // A child added while a play runs appends one slot after the last one that play laid
      // out. Rejected alternative: hold it until the next play, which leaves a mounted
      // element frozen at its rest value for a reason the caller cannot see.
      const active = run;
      if (active !== null) {
        entry.offset = active.delay + active.stagger * active.slots;
        active.slots += 1;
      }
      children.set(key, entry);
      return () => {
        const removed = children.get(key);
        if (removed === undefined) return;
        retired.set(key, removed.targets);
        children.delete(key);
      };
    },

    targetOf(key: string, property: string): number | undefined {
      const child = children.get(key);
      if (child === undefined) {
        const held = retired.get(key);
        if (held !== undefined) return held[property];
        // A track reading a key nobody added is a wiring bug, and a silent undefined would
        // hide it behind an element that simply never moves.
        throw new Error(
          label + ': no child "' + key + '"; an intent may only read a key add() was given',
        );
      }
      // Deliberately live after dispose(): a child's track keeps sampling until its own
      // stage is disposed, and the gate holds its last answer rather than throwing mid-frame.
      return child.targets[property];
    },

    selfTarget(property: string): number | undefined {
      return self[property];
    },

    play(target: GroupTarget, playOptions: GroupPlayOptions = {}): Promise<void> {
      assertLive("play");
      // Drop retired gates from previous plays so removed children do not accumulate forever.
      retired.clear();
      const stagger = requireWait("stagger", playOptions.stagger ?? 0);
      const delay = requireWait("delay", playOptions.delay ?? 0);
      const direction = requireDirection(playOptions.direction ?? "forward");
      const when = requireWhen(playOptions.when ?? "together");
      // Copied and frozen: a host that keeps mutating the object it passed must not move a
      // schedule that is already running. Rejected alternative: keeping the reference,
      // which makes a retarget depend on whether the caller reuses its bag.
      const bag: GroupTarget = Object.freeze({ ...target });
      for (const [property, value] of Object.entries(bag)) {
        if (!Number.isFinite(value)) {
          throw new RangeError(
            label + ': target "' + property + '" must be a finite number, received ' + String(value),
          );
        }
      }

      const now = frame.scheduler.now();
      const active: Run = {
        target: bag,
        stagger,
        delay,
        direction,
        when,
        origin: when === "beforeChildren" && panel !== undefined ? null : now,
        groupReleased: false,
        slots: children.size,
        retargeted: run !== null,
      };
      run = active;

      // A child already travelling is retargeted now, not re-queued: its track re-segments
      // from (value, velocity) on its next sample, which is the continuity the engine
      // exists for. A child still held keeps its held value and takes the *new* target when
      // its slot on the new schedule comes up.
      for (const child of children.values()) {
        if (child.open) child.targets = bag;
      }

      let index = 0;
      const count = children.size;
      for (const child of children.values()) {
        if (!child.open) child.offset = delay + slotRank(index, count, direction) * stagger;
        index += 1;
      }

      if (panel !== undefined && when !== "afterChildren") pointSelf(active);

      const promise = new Promise<void>((resolve) => {
        waiting.push(resolve);
      });

      if (children.size === 0 && panel === undefined) {
        // Nothing to schedule: no children and no stage of its own means the play is
        // already done. Resolving here rather than waiting for a frame keeps an empty group
        // from spending one to say so.
        finish();
        return promise;
      }

      frame.request();
      return promise;
    },

    get interrupted(): boolean {
      return run !== null && run.retargeted;
    },

    get settled(): boolean {
      return run === null;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      releaseJob();
      settleJob();
      // The gate stays exactly as it is, so a released child finishes travelling to the
      // target it was given and a held child stays at its rest value. Rejected
      // alternative: clearing the targets, which snaps animating children back mid-flight
      // — the teardown the writer goes out of its way to leave alone. A promise handed out
      // before the dispose resolves rather than hanging: the schedule it waited on is gone.
      finish();
    },
  };
}
