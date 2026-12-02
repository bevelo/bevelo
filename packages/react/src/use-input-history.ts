// Recall through the values a field has held, as a hook.
//
// The state machine is `createInputHistory` in @bevelo/core; this file is the part a React
// field needs and the foundation deliberately does not own: a stable instance across renders,
// and a re-render when the position changes so a counter or an edited recalled value is drawn.
//
// Why this exists at all. The reference kit's `history` module is a keydown listener with a
// caret probe welded to the field; its docs here said "missing: nothing in the kit records
// undo/redo history". That was wrong in one direction and right in the other: the engine has
// the recall state machine, and what was missing was this binding — the same shape as the
// virtualizer, where the maths existed and the hook did not.
//
// What it deliberately does NOT do: decide when a key is a recall. That is the field's
// question — not while a menu is open, not mid-composition, not when the arrow can still move
// the caret — and a hook that listened to keys would be making a decision it cannot see the
// context for. A host calls `older`/`newer` from its own keydown and writes the returned value
// into its own state, which is the one line that makes the behaviour testable without a DOM.
//
// @experimental — the foundation it wraps is @experimental; both become @stable together.

import { useCallback, useRef, useState } from "react";
import { createInputHistory } from "@bevelo/core";
import type { HistoryStep, InputHistory } from "@bevelo/core";

/** What {@link useInputHistory} takes. */
export interface UseInputHistoryOptions<T> {
  /**
   * The entries the host already holds, oldest first.
   *
   * Read once, on mount: a host that owns the list calls `replace` when it changes, which is
   * what keeps the hook from resetting the cursor on every render. Passing the same array on
   * every render is the normal case and costs nothing.
   */
  readonly entries?: readonly T[];
  /** How many values to keep, newest kept. Defaults to the foundation's 100. */
  readonly limit?: number;
  /** Whether two values are the same for the consecutive-repeat rule. */
  readonly equal?: (a: T, b: T) => boolean;
}

/** What {@link useInputHistory} returns. */
export interface InputHistoryHandle<T> extends InputHistory<T> {
  /**
   * The position as React should render it: `index` is null while the draft is shown, so a
   * counter can say "draft" without asking a second question.
   *
   * The foundation's own `index` getter is the truth; this one exists because a hook that
   * returned the instance alone would change under the host without re-rendering it.
   */
  readonly position: number | null;
}

/**
 * A recall history for one field.
 *
 * `older`/`newer` return the value to show and whether the key was consumed; the host decides
 * what to do with it. `record` is what a send calls. Both re-render, because both can change
 * which entry is current.
 */
export function useInputHistory<T>(options: UseInputHistoryOptions<T> = {}): InputHistoryHandle<T> {
  const { limit, equal } = options;
  // Created once. The foundation snapshots its cap and comparison at construction for the same
  // reason a size index does: a live option would make every later call mean something
  // different from the one before it.
  const history = useRef<InputHistory<T> | null>(null);
  if (history.current === null) {
    history.current = createInputHistory<T>({
      ...(limit === undefined ? {} : { limit }),
      ...(equal === undefined ? {} : { equal }),
    });
    if (options.entries !== undefined) {
      history.current.replace(options.entries);
    }
  }
  const store = history.current;
  const [, bump] = useState(0);

  const older = useCallback(
    (current: T): HistoryStep<T> => {
      const step = store.older(current);
      // A step that did not move leaves the field's own key handling in charge, and nothing
      // React draws depends on it, so it does not re-render.
      if (step.moved) bump((value) => value + 1);
      return step;
    },
    [store],
  );

  const newer = useCallback(
    (current: T): HistoryStep<T> => {
      const step = store.newer(current);
      if (step.moved) bump((value) => value + 1);
      return step;
    },
    [store],
  );

  const record = useCallback(
    (value: T): void => {
      store.record(value);
      // A record always moves the cursor back to the draft, so the position changed even
      // though the entries may not have grown (a consecutive repeat is not appended).
      bump((count) => count + 1);
    },
    [store],
  );

  const replace = useCallback(
    (entries: readonly T[]): void => {
      store.replace(entries);
      bump((count) => count + 1);
    },
    [store],
  );

  const reset = useCallback((): void => {
    store.reset();
    bump((count) => count + 1);
  }, [store]);

  // The handle is stable, and its getters read the store live.
  //
  // A fresh object per render would make every capture stale — a keydown handler bound once
  // would read the position from the render it was bound in — and the virtualizer next door
  // has the same rule for the same reason. The getters are what makes stability possible
  // without copying: `position` asks the machine each time it is read, so the value React
  // renders is the current one and the object never has to change.
  const handle = useRef<InputHistoryHandle<T> | null>(null);
  if (handle.current === null) {
    handle.current = {
      older,
      newer,
      record,
      replace,
      reset,
      get entries(): readonly T[] {
        return store.entries;
      },
      get index(): number | null {
        return store.index;
      },
      get position(): number | null {
        return store.index;
      },
    };
  }
  return handle.current;
}
