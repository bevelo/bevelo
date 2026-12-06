// Undo for component state: a bounded history of committed values with
// grouped edits.
//
// This is not the agent's `createHistory` — that journals *actions* a
// caller took on the page; this remembers *states* a component produced,
// for the canvas document, the form draft and the settings panel that
// want Cmd+Z without knowing what an action is. The caller records every
// committed state (including the initial one — undo can only go back to
// what was recorded), and the stack answers `undo`/`redo` with the value
// to restore.
//
// Two decisions live here because they are the ones every hand-rolled
// undo gets wrong. Records sharing a `group` inside `groupWindow`
// milliseconds merge into one step — typing "hello" is five records and
// one undo. And `limit` drops the oldest frames, because a history that
// keeps every state ever committed is a leak with a nice API.
//
// States are stored by reference; a caller whose values are mutable
// records copies. The clock is injected so a test pins the grouping
// window without sleeping.
//
// Internal module: not a public subpath.

/** What {@link createUndoStack} takes. */
export interface UndoStackOptions {
  /**
   * How many frames to keep, oldest dropped first. 100 when absent.
   */
  readonly limit?: number;
  /**
   * Milliseconds two same-group records may span and still merge into one
   * undo step; each record inside the window extends it, so continuous
   * typing stays one group however long it runs. 500 when absent.
   */
  readonly groupWindow?: number;
  /** The clock the grouping window reads. `Date.now` when absent. */
  readonly now?: () => number;
}

/** The history of one value. */
export interface UndoStack<T> {
  /**
   * Remembers a committed state. Recording while the stack sits mid-history
   * (after an undo) discards the redo tail first — a new edit is a new
   * branch, not a continuation.
   *
   * `group` merges consecutive records: while the newest frame shares the
   * group and sits inside the window, the record replaces its state and
   * extends its timestamp instead of pushing a frame.
   */
  record(state: T, group?: string): void;
  /** Steps back one frame; the state to restore, or undefined at the start. */
  undo(): T | undefined;
  /** Steps forward one frame; the state to restore, or undefined at the end. */
  redo(): T | undefined;
  /** Whether `undo` would return a state. */
  canUndo(): boolean;
  /** Whether `redo` would return a state. */
  canRedo(): boolean;
  /** Empties the history. */
  clear(): void;
  /** Ends the open group, so the next record starts a frame of its own. */
  seal(): void;
  /** Rewrites every frame's state in place, without adding or moving a step. */
  map(update: (state: T) => T): void;
}

interface Frame<T> {
  state: T;
  group: string | undefined;
  time: number;
}

/**
 * Creates the history. DOM-free and clock-injected — safe in `setup()`
 * during `describe()` (SSR) and in pure logic on either side of a render.
 */
export function createUndoStack<T>(options: UndoStackOptions = {}): UndoStack<T> {
  const limit = Math.max(1, options.limit ?? 100);
  const groupWindow = Math.max(0, options.groupWindow ?? 500);
  const now = options.now ?? Date.now;

  const frames: Frame<T>[] = [];
  // The position of the state the caller currently shows; -1 before the
  // first record, and frames[index + 1 ..] is the redo tail.
  let index = -1;

  return {
    record(state, group) {
      const at = now();
      if (index < frames.length - 1) {
        frames.length = index + 1;
      }
      const top = frames[index];
      if (
        group !== undefined &&
        top !== undefined &&
        top.group === group &&
        at - top.time <= groupWindow
      ) {
        top.state = state;
        top.time = at;
        return;
      }
      frames.push({ state, group, time: at });
      index = frames.length - 1;
      while (frames.length > limit) {
        frames.shift();
        index -= 1;
      }
    },
    undo() {
      if (index <= 0) {
        return undefined;
      }
      index -= 1;
      return frames[index]?.state;
    },
    redo() {
      if (index >= frames.length - 1) {
        return undefined;
      }
      index += 1;
      return frames[index]?.state;
    },
    canUndo() {
      return index > 0;
    },
    canRedo() {
      return index < frames.length - 1;
    },
    clear() {
      frames.length = 0;
      index = -1;
    },
    seal() {
      const top = frames[index];
      if (top !== undefined) top.group = undefined;
    },
    map(update) {
      for (const frame of frames) frame.state = update(frame.state);
    },
  };
}
