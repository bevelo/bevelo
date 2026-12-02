/**
 * @stable — follows semver.
 */
import { normalizeCount } from "./sizes";

/** Options for {@link createWindow}. */
export interface WindowOptions {
  /** Logical index of the first item already loaded (chat: the oldest loaded message). */
  readonly initialStart: number;
  /** Logical index one past the last loaded item. */
  readonly initialEnd: number;
  /**
   * Size in pixels of an item that is being inserted. Defaults to 0, where the
   * caller measures the inserted items itself and corrects the scroll from the
   * measurement; providing it makes the first `prepend` return the correction
   * directly.
   */
  readonly estimate?: (index: number) => number;
}

/** The loaded window, with no side effects. */
export interface WindowSnapshot {
  readonly start: number;
  /** Exclusive. */
  readonly end: number;
  /** Number of loaded items: `end - start`. */
  readonly total: number;
}

/** A mutation result: the new window plus how far the viewport must move. */
export interface WindowChange extends WindowSnapshot {
  /**
   * Pixels to add to the scroller's `scrollTop` before the next paint. Positive
   * for `prepend` (content was inserted above the viewport and must not push the
   * visible rows down); 0 for `append`.
   */
  readonly scrollDelta: number;
}

/**
 * The loaded window of a list that grows in both directions — a chat transcript,
 * a log tail. It is pure bookkeeping: no DOM, no measurement, no scroll.
 */
export interface BidirectionalWindow {
  /** Logical index of the first loaded item. */
  readonly start: number;
  /** Exclusive logical index of the last loaded item. */
  readonly end: number;
  /** Number of loaded items. */
  total(): number;
  /** The current window without mutating it. */
  snapshot(): WindowSnapshot;
  /** Grows the window upward, returning the correction that keeps the viewport still. */
  prepend(count: number): WindowChange;
  /** Grows the window downward; content above is untouched, so the correction is 0. */
  append(count: number): WindowChange;
}

/**
 * Creates the window bookkeeping.
 *
 * The correction is computed from the injected `estimate` (default: zero)
 * instead of returning an item count, because a caller that already had to
 * insert the items would otherwise re-derive their heights. Exact heights are
 * still reconciled after measurement by `reconcileAnchor`; this is the
 * first-frame correction, which is what the browser needs before it paints the
 * new rows.
 */
export function createWindow(options: WindowOptions): BidirectionalWindow {
  const estimate = options.estimate ?? (() => 0);
  const initialStart = Number.isFinite(options.initialStart) ? Math.floor(options.initialStart) : 0;
  const initialEndRaw = Number.isFinite(options.initialEnd)
    ? Math.floor(options.initialEnd)
    : initialStart;

  let start = initialStart;
  // An end below the start is data corruption, not a use case: clamp instead of
  // producing a negative total that every later correction would inherit.
  let end = Math.max(initialStart, initialEndRaw);

  const snapshot = (): WindowSnapshot => ({ start, end, total: end - start });

  const change = (scrollDelta: number): WindowChange => ({ ...snapshot(), scrollDelta });

  return {
    get start(): number {
      return start;
    },
    get end(): number {
      return end;
    },

    total(): number {
      return end - start;
    },

    snapshot,

    prepend(count: number): WindowChange {
      const inserted = normalizeCount(count);
      if (inserted === 0) return change(0);

      const previousStart = start;
      start -= inserted;
      let delta = 0;
      for (let index = start; index < previousStart; index += 1) {
        const size = estimate(index);
        if (Number.isFinite(size) && size > 0) delta += size;
      }
      return change(delta);
    },

    append(count: number): WindowChange {
      const inserted = normalizeCount(count);
      if (inserted === 0) return change(0);
      end += inserted;
      return change(0);
    },
  };
}
