// The draft mechanism: one answer to "live value while gesturing, committed on
// release, cancel restores, controlled-value lag doesn't flicker".
//
// Every gesture behavior needs the same four moves — begin from a base, move
// to a live value, end by committing, cancel by dropping — and the same one
// hazard: a controlled host that writes its committed value mid-gesture (an
// async round-trip, another control) must not make the draft flicker back.
// `settle` is that rule, provided once here instead of once per behavior.
//
// The draft never touches the DOM. `current` is a signal the caller renders
// or subscribes to; `commit` is the caller's one write path, so committed
// state keeps flowing through view() exactly as it does without a gesture.
//
// @stable — follows semver.

import { atom, effect, untrack } from "./signal";
import type { Atom, Cleanup, ReadonlySignal } from "./signal";

export interface Draft<T> {
  /**
   * The live gesture value; `null` when no gesture is in flight. Read it in a
   * view or an effect — writes stay inside the draft.
   */
  readonly current: ReadonlySignal<T | null>;
  /** Starts a gesture from `base`. Idempotent-safe: beginning twice restarts
   * from the new base rather than corrupting the old one. */
  begin(base: T): void;
  /** Moves the live value. A no-op outside a gesture — a stray pointermove
   * after cancel is normal, not an error. */
  move(next: T): void;
  /**
   * Ends the gesture: clears `current`, then calls `commit` with the last
   * live value — but only when the gesture actually moved. A press released
   * where it landed is a tap, not an edit, and firing commit for it would
   * report a change that never happened.
   */
  end(): void;
  /** Drops the gesture. The committed value is untouched. Idempotent. */
  cancel(): void;
  /** Releases the committed-value watcher. Idempotent. */
  dispose(): void;
}

export function createDraft<T>(options: {
  /** The one write path for a finished gesture. */
  commit: (value: T) => void;
  /**
   * The host's committed value, as a signal read. When given, the draft
   * watches it: a change while a gesture is in flight asks `settle` whether
   * the draft survives. Omit for uncontrolled use — nothing to lag behind.
   */
  committed?: () => T;
  /**
   * The controlled-component rule. Called with `(committed, base)` when the
   * committed source changed mid-gesture; return `true` to keep drafting
   * (the host's write was the draft's own echo or agrees with it), `false`
   * to yield — the host moved on and the draft drops like a cancel.
   */
  settle?: (committed: T, base: T) => boolean;
}): Draft<T> {
  const current = atom<T | null>(null);
  let drafting = false;
  let moved = false;
  let base: T;

  const stopWatching =
    options.committed === undefined
      ? undefined
      : effect(() => {
          const committed = options.committed!();
          // Not drafting, or no settle rule: the write is none of the draft's
          // business. Our own commit() lands here too — drafting is already
          // false by then, which is why end() clears before it commits.
          if (!drafting || options.settle === undefined) {
            return;
          }
          const keep = untrack(() => options.settle!(committed, base));
          if (!keep) {
            drafting = false;
            moved = false;
            current.set(null);
          }
        });

  return {
    current,
    begin(next) {
      base = next;
      moved = false;
      drafting = true;
      current.set(next);
    },
    move(next) {
      if (!drafting) {
        return;
      }
      moved = true;
      current.set(next);
    },
    end() {
      if (!drafting) {
        return;
      }
      // An unmoved gesture is a tap, not an edit: clear without committing.
      const value = moved ? current.peek() : null;
      drafting = false;
      moved = false;
      current.set(null);
      if (value !== null) {
        options.commit(value);
      }
    },
    cancel() {
      if (!drafting) {
        return;
      }
      drafting = false;
      moved = false;
      current.set(null);
    },
    dispose() {
      stopWatching?.();
    },
  };
}
