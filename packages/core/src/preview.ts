// The candidate: what a scrub is showing before it commits.
//
// Every "drag to preview, release to keep" surface — a slider thumb, a
// colour pad, a crop frame — needs the same three states: the committed
// value the host owns, the candidate the pointer is proposing, and the
// moment the candidate becomes committed. Hand-rolling it per component
// is how "release outside cancels" and "cancel restores exactly" get
// subtly wrong in one of them.
//
// The split is deliberately small: `candidate` is `undefined` while idle
// (render `committed`), `begin`/`move`/`commit`/`cancel` are the whole
// API, and `commit` returns the value rather than writing it — the host
// decides whether the candidate merges, clamps or rejects. Scrub
// gestures compose this with `createMove`/`createArea`: the gesture
// calls `move`, release calls `commit`.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

import { atom } from "./signal";
import type { ReadonlySignal } from "./signal";

/** Options for {@link createPreview}. */
export interface PreviewOptions<T> {
  /**
   * Called with the candidate when `commit` settles it. Absent means the
   * caller reads the return value instead — pick one, not both.
   */
  readonly change?: (value: T) => void;
}

/** The behaviour object {@link createPreview} returns. */
export interface Preview<T> {
  /**
   * The proposed value while a gesture runs; `undefined` at rest, which
   * is the render's cue to show the committed value instead.
   */
  readonly candidate: ReadonlySignal<T | undefined>;
  /** Whether a gesture is proposing a candidate. */
  readonly previewing: ReadonlySignal<boolean>;
  /** Starts a proposal; the candidate stays undefined until the first move. */
  begin(): void;
  /** Updates the candidate. Ignored while idle. */
  move(value: T): void;
  /**
   * Settles the proposal: fires `change` with the candidate and returns
   * it. With no candidate the gesture is a no-op commit — returns
   * undefined, fires nothing.
   */
  commit(): T | undefined;
  /** Discards the proposal; the committed value was never touched. */
  cancel(): void;
}

/**
 * Creates the preview state. DOM-free — safe inside `setup()` during
 * `describe()` (SSR) and inside `create()` before mount.
 */
export function createPreview<T>(options: PreviewOptions<T> = {}): Preview<T> {
  const candidate = atom<T | undefined>(undefined);
  const previewing = atom(false);

  return {
    candidate,
    previewing,
    begin() {
      previewing.set(true);
      candidate.set(undefined);
    },
    move(value) {
      if (!previewing()) {
        return;
      }
      candidate.set(value);
    },
    commit() {
      if (!previewing()) {
        return undefined;
      }
      const value = candidate();
      previewing.set(false);
      candidate.set(undefined);
      if (value !== undefined) {
        options.change?.(value);
      }
      return value;
    },
    cancel() {
      if (!previewing()) {
        return;
      }
      previewing.set(false);
      candidate.set(undefined);
    },
  };
}
