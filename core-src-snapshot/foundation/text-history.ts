// Recall through the values a field has held: ArrowUp walks back through what was
// sent, ArrowDown walks forward, and one step past the newest is the draft that was
// being typed. The reference kit wires this into a keydown listener with a caret
// probe; here it is the state machine alone, so the field's own component decides
// when the key is a recall (not while a menu is open, not mid-composition, not when
// the arrow can still move the caret) and this module decides what recall means.
//
// The two rules that make it feel right rather than merely work are here. A draft is
// captured the first time recall starts and restored on the way back, so the reader
// never loses what they were typing. An edit to a recalled entry is remembered
// against that entry, so walking up and back down returns the edited text instead of
// silently throwing the edit away — the reference's rule, and the one a terminal
// history gets wrong.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/**
 * What `createInputHistory` takes.
 */
export interface InputHistoryOptions<T> {
  /**
   * How many values to keep, newest kept, oldest dropped. 100 when absent.
   *
   * A cap is not optional in practice: a chat box that keeps every prompt ever sent
   * holds a reference to every string it has ever seen. The reference kit reads the
   * list from the host and caps nothing, which is the same leak with the decision
   * pushed onto every caller.
   */
  readonly limit?: number;
  /**
   * Whether two values are the same for the consecutive-repeat rule. `Object.is`
   * when absent, which is right for the strings a field holds; a host that records
   * richer values passes a comparison over the part that matters, so sending the
   * same prompt with a different attachment is still one entry.
   */
  readonly equal?: (a: T, b: T) => boolean;
}

/** What one step of recall did: the value to show, and whether the caret moved. */
export interface HistoryStep<T> {
  /** The value the field should show. */
  readonly value: T;
  /** Whether a step happened; false at the oldest entry, at the newest, and in an
   * empty history — the caller then leaves the key to the field. */
  readonly moved: boolean;
}

/**
 * The history of one field.
 *
 * All state is behind these methods, including the saved draft and the per-entry
 * edits, because a host that could write them would be able to represent a position
 * the state machine cannot get back from. The two getters are for rendering a
 * position counter, not for editing.
 */
export interface InputHistory<T> {
  /** Walks towards older values. */
  older(current: T): HistoryStep<T>;
  /** Walks towards newer values, then to the draft. */
  newer(current: T): HistoryStep<T>;
  /** Records a value the reader sent: dedupes a consecutive repeat, caps the list,
   * and returns the position to the draft. */
  record(value: T): void;
  /** Replaces the whole history, for a host that owns it; normalised the same way. */
  replace(entries: readonly T[]): void;
  /** Forgets where recall was and every edit made to a recalled value, keeping the
   * entries. A field calls this on blur, and after a send the host also calls it. */
  reset(): void;
  /** The recorded values, oldest first. */
  readonly entries: readonly T[];
  /** Which entry is shown, or null while the draft is. */
  readonly index: number | null;
}

/**
 * A history over values of one type.
 *
 * The values are compared, never measured: a history of objects works, a history of
 * strings works, and nothing here reads a length, a clock or an element.
 */
export function createInputHistory<T>(options: InputHistoryOptions<T> = {}): InputHistory<T> {
  const limit =
    options.limit === undefined || !Number.isFinite(options.limit)
      ? 100
      : Math.max(1, Math.floor(options.limit));
  const equal = options.equal ?? ((a: T, b: T): boolean => Object.is(a, b));
  let entries: T[] = [];
  // The position shown: an entry index, or the draft, which lives at entries.length.
  // A separate boolean would be one more thing a caller could get out of step with
  // the list when the host replaces it.
  let at: number | null = null;
  // What the reader has changed while recalling, by position. A box rather than the
  // value itself so a history of undefined is still distinguishable from "no edit",
  // which is the kind of bug a generic container invites and never documents.
  const saved = new Map<number, { readonly value: T }>();

  /** Collapses a consecutive repeat and keeps the newest `limit` values. */
  function normalise(values: readonly T[]): T[] {
    const kept: T[] = [];
    for (const value of values) {
      const last = kept[kept.length - 1];
      if (last !== undefined && equal(last, value)) {
        continue;
      }
      kept.push(value);
    }
    return kept.length > limit ? kept.slice(kept.length - limit) : kept;
  }

  /** Where recall is, treating the draft as the position after the newest entry. */
  function position(): number {
    return at ?? entries.length;
  }

  /** The value at a position: an edit if the reader made one, else the entry, else
   * the draft the reader was typing when recall began. */
  function valueAt(index: number, fallback: T): T {
    const edited = saved.get(index);
    if (edited !== undefined) {
      return edited.value;
    }
    if (index < entries.length) {
      const entry = entries[index];
      if (entry !== undefined) {
        return entry;
      }
    }
    return fallback;
  }

  function step(direction: -1 | 1, current: T): HistoryStep<T> {
    const from = position();
    const next = from + direction;
    if (next < 0 || next > entries.length) {
      return { value: current, moved: false };
    }
    // Remember what the field held before leaving: the draft on the way out of the
    // draft, and an edited recalled value on the way out of it. This one line is the
    // whole "editing a recalled entry then pressing up" rule.
    saved.set(from, { value: current });
    at = next === entries.length ? null : next;
    return { value: valueAt(next, current), moved: true };
  }

  return {
    older(current: T): HistoryStep<T> {
      return step(-1, current);
    },
    newer(current: T): HistoryStep<T> {
      return step(1, current);
    },
    record(value: T): void {
      entries = normalise([...entries, value]);
      at = null;
      saved.clear();
    },
    replace(values: readonly T[]): void {
      entries = normalise(values);
      at = null;
      saved.clear();
    },
    reset(): void {
      at = null;
      saved.clear();
    },
    get entries(): readonly T[] {
      return entries;
    },
    get index(): number | null {
      return at;
    },
  };
}
