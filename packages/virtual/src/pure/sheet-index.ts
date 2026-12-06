// Mutable prefix-sum size index supporting O(1) structural row/column insert, remove, and move.
// @experimental — may change in any minor release.

import type { SizeIndex } from "./measure";
import { clampIndex, isSize, normalizeCount, sanitizeSize } from "./sizes";

/** Options for {@link createSheetSizeIndex}. */
export interface SheetSizeIndexOptions {
  readonly count: number;
  readonly defaultSize: number;
  readonly sizes?: ((index: number) => number | undefined) | undefined;
}

/** Dynamic prefix-sum size index for spreadsheets with structural row/column edits. */
export interface SheetSizeIndex extends SizeIndex {
  readonly defaultSize: number;
  insert(at: number, count: number, sizes?: readonly (number | undefined)[]): void;
  remove(at: number, count: number): void;
  move(from: number, to: number, count?: number): void;
}

/** Creates a mutable prefix-sum index with incremental structural updates. */
export function createSheetSizeIndex(options: SheetSizeIndexOptions): SheetSizeIndex {
  let sizeCount = normalizeCount(options.count);
  const defaultSz = sanitizeSize(options.defaultSize);
  let cap = Math.max(16, sizeCount);
  let sizes = new Float64Array(cap);
  let measured = new Uint8Array(cap);
  let tree = new Float64Array(cap + 1);
  let runningTotal = 0;
  let maxBit = 0;

  if (options.sizes === undefined) {
    sizes.fill(defaultSz, 0, sizeCount);
  } else {
    for (let i = 0; i < sizeCount; i += 1) {
      const s = options.sizes(i);
      if (isSize(s)) {
        sizes[i] = s;
        measured[i] = 1;
      } else {
        sizes[i] = defaultSz;
      }
    }
  }

  const rebuildTree = (): void => {
    let total = 0;
    for (let i = 1; i <= sizeCount; i += 1) {
      const v = sizes[i - 1] ?? 0;
      tree[i] = v;
      total += v;
    }
    for (let i = 1; i <= sizeCount; i += 1) {
      const parent = i + (i & -i);
      if (parent <= sizeCount) tree[parent] = (tree[parent] ?? 0) + (tree[i] ?? 0);
    }
    runningTotal = total;
    maxBit = sizeCount > 0 ? 1 << (31 - Math.clz32(sizeCount)) : 0;
  };

  rebuildTree();

  const ensureCapacity = (needed: number): void => {
    if (needed <= cap) return;
    while (cap < needed) cap *= 2;
    const nextSizes = new Float64Array(cap);
    nextSizes.set(sizes.subarray(0, sizeCount));
    sizes = nextSizes;
    const nextMeasured = new Uint8Array(cap);
    nextMeasured.set(measured.subarray(0, sizeCount));
    measured = nextMeasured;
    tree = new Float64Array(cap + 1);
  };

  const add = (index: number, delta: number): void => {
    for (let node = index + 1; node <= sizeCount; node += node & -node) {
      tree[node] = (tree[node] ?? 0) + delta;
    }
  };

  const prefix = (length: number): number => {
    let sum = 0;
    for (let node = length; node > 0; node -= node & -node) sum += tree[node] ?? 0;
    return sum;
  };

  const inRange = (index: number): boolean => Number.isInteger(index) && index >= 0 && index < sizeCount;

  return {
    get count() {
      return sizeCount;
    },
    defaultSize: defaultSz,

    set(index: number, size: number): void {
      if (!inRange(index) || !isSize(size)) return;
      const previous = sizes[index] ?? 0;
      measured[index] = 1;
      if (previous === size) return;
      sizes[index] = size;
      const delta = size - previous;
      add(index, delta);
      runningTotal = Math.max(0, runningTotal + delta);
    },

    reset(index: number): void {
      if (!inRange(index) || measured[index] === 0) return;
      const previous = sizes[index] ?? 0;
      measured[index] = 0;
      sizes[index] = defaultSz;
      const delta = defaultSz - previous;
      if (delta !== 0) {
        add(index, delta);
        runningTotal = Math.max(0, runningTotal + delta);
      }
    },

    sizeOf(index: number): number {
      if (sizeCount === 0) return 0;
      return sizes[clampIndex(index, sizeCount)] ?? 0;
    },

    total(): number {
      return runningTotal > 0 ? runningTotal : 0;
    },

    clear(): void {
      measured.fill(0, 0, sizeCount);
      sizes.fill(defaultSz, 0, sizeCount);
      rebuildTree();
    },

    hasMeasured(index: number): boolean {
      return inRange(index) && measured[index] === 1;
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
      if (offset === Number.POSITIVE_INFINITY || offset >= runningTotal) return sizeCount - 1;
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
      if (sizeCount === 0 || Number.isNaN(offset) || offset <= 0 || offset === Number.NEGATIVE_INFINITY) return 0;
      const safeTotal = runningTotal > 0 ? runningTotal : 0;
      if (offset === Number.POSITIVE_INFINITY || offset > safeTotal) return sizeCount;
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

    insert(at: number, count: number, insertSizes?: readonly (number | undefined)[]): void {
      const n = normalizeCount(count);
      if (n === 0) return;
      const pos = Number.isNaN(at) || at <= 0 ? 0 : Math.min(sizeCount, Math.floor(at));
      ensureCapacity(sizeCount + n);
      if (pos < sizeCount) {
        sizes.copyWithin(pos + n, pos, sizeCount);
        measured.copyWithin(pos + n, pos, sizeCount);
      }
      for (let k = 0; k < n; k += 1) {
        const v = insertSizes?.[k];
        if (isSize(v)) {
          sizes[pos + k] = v;
          measured[pos + k] = 1;
        } else {
          sizes[pos + k] = defaultSz;
          measured[pos + k] = 0;
        }
      }
      sizeCount += n;
      rebuildTree();
    },

    remove(at: number, count: number): void {
      const n = normalizeCount(count);
      if (n === 0 || sizeCount === 0) return;
      const start = Number.isNaN(at) || at <= 0 ? 0 : Math.min(sizeCount, Math.floor(at));
      const end = Math.min(sizeCount, start + n);
      const removed = end - start;
      if (removed <= 0) return;
      if (end < sizeCount) {
        sizes.copyWithin(start, end, sizeCount);
        measured.copyWithin(start, end, sizeCount);
      }
      sizeCount -= removed;
      rebuildTree();
    },

    move(from: number, to: number, count = 1): void {
      const len = normalizeCount(count);
      if (len === 0 || sizeCount <= 1) return;
      const src = clampIndex(from, sizeCount);
      const actualLen = Math.min(len, sizeCount - src);
      if (actualLen <= 0) return;
      const dst = Number.isNaN(to) || to <= 0 ? 0 : Math.min(sizeCount - actualLen, Math.floor(to));
      if (dst === src) return;
      const savedSizes = sizes.slice(src, src + actualLen);
      const savedMeasured = measured.slice(src, src + actualLen);
      if (dst < src) {
        sizes.copyWithin(dst + actualLen, dst, src);
        measured.copyWithin(dst + actualLen, dst, src);
      } else {
        sizes.copyWithin(src, src + actualLen, dst + actualLen);
        measured.copyWithin(src, src + actualLen, dst + actualLen);
      }
      sizes.set(savedSizes, dst);
      measured.set(savedMeasured, dst);
      rebuildTree();
    },
  };
}
