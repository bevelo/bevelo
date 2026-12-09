/**
 * @stable — follows semver.
 */
import type { RangeIndex } from "./range";
import { clampIndex, isSize, normalizeCount, sanitizeSize } from "./sizes";

/** What a size index is built from: a fixed item count and a fallback estimate. */
export interface SizeIndexOptions {
  readonly count: number;
  /** Size for an index that has not been measured. Called once per index, at creation. */
  readonly estimate: (index: number) => number;
}

/** The read-only geometry shared by a size index and a compressed uniform index. */
export interface SizeGeometry {
  /** Number of items; fixed for the lifetime of the index. */
  readonly count: number;
  /** Measured size when present, else the estimate. Out-of-range indices clamp to an item. */
  sizeOf(index: number): number;
  /** Sum of every size, in pixels. */
  total(): number;
  /**
   * Pixel offset of `index` from the start of the list. `offsetOf(0)` is 0 and
   * `offsetOf(count)` is {@link SizeGeometry.total}.
   */
  offsetOf(index: number): number;
  /**
   * Index of the item occupying `offset`; `-1` when the list is empty. An offset
   * on an item boundary belongs to the item that starts there, an offset at or
   * past the end belongs to the last item.
   */
  indexAt(offset: number): number;
  /**
   * Smallest index `i` in `[0, count]` whose `offsetOf(i) >= offset`, in O(log n).
   */
  lowerBound(offset: number): number;
}

/** Geometry that accepts measurements. */
export interface SizeWriter extends SizeGeometry {
  /** Records a measurement; out-of-range indices and invalid sizes are ignored. */
  set(index: number, size: number): void;
}

/**
 * A live size source for one list. Prefix sums answer "where does item i start"
 * and "which item is at offset x" in O(log n), so a list of unknown heights does
 * not turn every scroll frame into a scan.
 */
export interface SizeIndex extends SizeWriter {
  /** Resets a single measured index back to its initial estimate in O(log n). */
  reset(index: number): void;
  /** Forgets every measurement and returns to the estimates. */
  clear(): void;
  /** Whether `index` has a real measurement (as opposed to the estimate); out-of-range is false. */
  hasMeasured(index: number): boolean;
}

/**
 * Builds the prefix-sum index.
 *
 * A Fenwick tree is used instead of an array of prefix sums plus a dirty marker:
 * a measurement must not cost O(n), because measurements arrive one per item per
 * frame while the user is scrolling. `set` therefore touches only the O(log n)
 * tree nodes whose ranges cover the index — the smallest suffix information the
 * measurement can change. `offsetOf`, `total` and `indexAt` are O(log n);
 * `sizeOf` and `hasMeasured` are O(1). `clear` is O(n) because it must rebuild
 * every node; an epoch counter could make it O(1) but would leak the old array
 * until the index itself is dropped, and clearing is a data change, not a frame.
 *
 * Estimates are snapshotted at creation, so the prefix sums and `sizeOf` can
 * never disagree. Changing the estimate means a new index; the estimate is a
 * property of the data model, not of the scroll position. For the same reason a
 * list whose item count changes needs a new index: a kept index would answer for
 * the old count and silently miss the new items.
 */
export function createSizeIndex({ count, estimate }: SizeIndexOptions): SizeIndex {
  const sizeCount = normalizeCount(count);

  // base[i] is the estimate for i; measured[i] overrides it once set.
  const base: number[] = new Array<number>(sizeCount);
  const measured: Array<number | undefined> = new Array<number | undefined>(sizeCount);
  let baseTotal = 0;
  for (let index = 0; index < sizeCount; index += 1) {
    const size = sanitizeSize(estimate(index));
    base[index] = size;
    baseTotal += size;
  }

  // Fenwick tree, 1-based internally. Built in O(n) rather than n updates.
  const tree = new Float64Array(sizeCount + 1);
  for (let index = 1; index <= sizeCount; index += 1) {
    tree[index] = base[index - 1] ?? 0;
  }
  for (let index = 1; index <= sizeCount; index += 1) {
    const parent = index + (index & -index);
    if (parent <= sizeCount) {
      tree[parent] = (tree[parent] ?? 0) + (tree[index] ?? 0);
    }
  }
  let runningTotal = baseTotal;
  const maxBit = sizeCount > 0 ? 1 << (31 - Math.clz32(sizeCount)) : 0;

  function nodeAt(index: number): number {
    return tree[index] ?? 0;
  }

  /** Adds `delta` to the size at `index`; touches only nodes covering it. */
  function add(index: number, delta: number): void {
    for (let node = index + 1; node <= sizeCount; node += node & -node) {
      tree[node] = nodeAt(node) + delta;
    }
  }

  /** Sum of the first `length` items. */
  function prefix(length: number): number {
    let sum = 0;
    for (let node = length; node > 0; node -= node & -node) {
      sum += nodeAt(node);
    }
    return sum;
  }

  function inRange(index: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < sizeCount;
  }

  return {
    count: sizeCount,

    set(index: number, size: number): void {
      // A DOM observer can report -1 or NaN (an element detached mid-measure).
      // Recording that would poison every later prefix sum, so it is dropped and
      // the estimate stays in place.
      if (!inRange(index) || !isSize(size)) return;
      const previous = measured[index] ?? base[index] ?? 0;
      // Recorded even when it equals the estimate: the index is measured now.
      measured[index] = size;
      if (previous === size) return;
      const delta = size - previous;
      add(index, delta);
      runningTotal = Math.max(0, runningTotal + delta);
    },

    reset(index: number): void {
      if (!inRange(index)) return;
      const previous = measured[index];
      if (previous === undefined) return;
      measured[index] = undefined;
      const delta = (base[index] ?? 0) - previous;
      if (delta !== 0) {
        add(index, delta);
        runningTotal = Math.max(0, runningTotal + delta);
      }
    },

    sizeOf(index: number): number {
      if (sizeCount === 0) return 0;
      const safe = clampIndex(index, sizeCount);
      return measured[safe] ?? base[safe] ?? 0;
    },

    total(): number {
      return runningTotal > 0 ? runningTotal : 0;
    },

    clear(): void {
      measured.fill(undefined);
      for (let index = 1; index <= sizeCount; index += 1) {
        tree[index] = base[index - 1] ?? 0;
      }
      for (let index = 1; index <= sizeCount; index += 1) {
        const parent = index + (index & -index);
        if (parent <= sizeCount) {
          tree[parent] = (tree[parent] ?? 0) + (tree[index] ?? 0);
        }
      }
      runningTotal = baseTotal;
    },

    hasMeasured(index: number): boolean {
      return inRange(index) && measured[index] !== undefined;
    },

    offsetOf(index: number): number {
      if (sizeCount === 0) return 0;
      if (Number.isNaN(index) || index <= 0) return 0;
      if (index >= sizeCount) return runningTotal > 0 ? runningTotal : 0;
      const value = prefix(Math.floor(index));
      return value > 0 ? value : 0;
    },

    indexAt(offset: number): number {
      if (sizeCount === 0) return -1;
      if (Number.isNaN(offset) || offset <= 0 || offset === Number.NEGATIVE_INFINITY) return 0;
      // At or past the end belongs to the last item; this also covers an
      // all-zero-size list, where no boundary is ever strictly after 0.
      if (offset === Number.POSITIVE_INFINITY || offset >= runningTotal) return sizeCount - 1;

      // Fenwick binary lifting: the largest index whose prefix is <= offset is
      // the item starting there (or containing it when it starts before).
      let index = 0;
      let remaining = offset;
      for (let bit = maxBit; bit > 0; bit >>>= 1) {
        const next = index + bit;
        if (next <= sizeCount) {
          const value = tree[next]!;
          if (value <= remaining) {
            index = next;
            remaining -= value;
          }
        }
      }
      return Math.min(index, sizeCount - 1);
    },

    lowerBound(offset: number): number {
      if (sizeCount === 0 || Number.isNaN(offset) || offset <= 0 || offset === Number.NEGATIVE_INFINITY) {
        return 0;
      }
      const safeTotal = runningTotal > 0 ? runningTotal : 0;
      if (offset === Number.POSITIVE_INFINITY || offset > safeTotal) {
        return sizeCount;
      }

      // Fenwick binary lifting: largest index whose prefix is strictly < offset,
      // so index + 1 is the smallest index with prefix >= offset.
      let index = 0;
      let remaining = offset;
      for (let bit = maxBit; bit > 0; bit >>>= 1) {
        const next = index + bit;
        if (next <= sizeCount) {
          const value = tree[next]!;
          if (value < remaining) {
            index = next;
            remaining -= value;
          }
        }
      }
      return Math.min(index + 1, sizeCount);
    },
  };
}

/** A uniform index that stays compressed until a measurement makes it non-uniform. */
export function createUniformSizeIndex({ count, size }: { readonly count: number; readonly size: number }): SizeWriter {
  const sizeCount = normalizeCount(count);
  const uniform = sanitizeSize(size);
  const totalSize = uniform * sizeCount;
  const compressed: SizeWriter = {
    count: sizeCount,
    set(index: number, size: number): void {
      // Replacing the methods keeps one object identity without a delegation branch on every read.
      Object.assign(compressed, createSizeIndex({ count: sizeCount, estimate: () => uniform })).set(index, size);
    },
    sizeOf(): number {
      return sizeCount ? uniform : 0;
    },
    total(): number {
      return totalSize;
    },
    offsetOf(index: number): number {
      if (!(index > 0)) return 0;
      return Math.min(Math.floor(index), sizeCount) * uniform;
    },
    indexAt(offset: number): number {
      if (sizeCount === 0) return -1;
      if (!(offset > 0)) return 0;
      if (offset >= totalSize) return sizeCount - 1;
      return Math.min(Math.floor(offset / uniform), sizeCount - 1);
    },
    lowerBound(offset: number): number {
      if (!(offset > 0)) return 0;
      if (offset >= totalSize) return sizeCount;
      return Math.min(Math.ceil(offset / uniform), sizeCount);
    },
  };
  return compressed;
}

/**
 * Presents a {@link SizeIndex} as a {@link RangeIndex}.
 *
 * The two differ by one fact: `total()` is a method here and a property there, and that
 * is exactly the kind of difference that silently reads a function as a size: `index.total`
 * would be a function, the window's arithmetic would produce `NaN`, and every offset would
 * come back zero. One adapter, exported, so the grid and the DOM layer cannot each get it subtly wrong.
 */
export function toRangeIndex(index: SizeIndex | RangeIndex): RangeIndex {
  // Already a range index: `total` is a number rather than the method `SizeIndex` publishes.
  // Accepting both here means the grid, the column window and the DOM layer each hand over
  // whatever index they hold instead of all three spelling the adapter differently.
  const total: unknown = index.total;
  if (typeof total === "number") return index as RangeIndex;
  const sizes = index as SizeIndex;
  return {
    get count() {
      return sizes.count;
    },
    get total() {
      return sizes.total();
    },
    offsetOf: (position: number) => sizes.offsetOf(position),
    indexAt: (offset: number) => sizes.indexAt(offset),
    lowerBound: (offset: number) => sizes.lowerBound(offset),
  };
}
