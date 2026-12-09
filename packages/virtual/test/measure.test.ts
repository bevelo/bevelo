import { describe, expect, it } from "vite-plus/test";
import { createSizeIndex } from "../src/live/index";
import { createUniformSizeIndex } from "../src/pure/measure";

/** Deterministic LCG: the comparison below must fail the same way on every run. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function bruteOffset(sizes: readonly number[], index: number): number {
  let sum = 0;
  for (let item = 0; item < index; item += 1) sum += sizes[item] ?? 0;
  return sum;
}

function bruteIndexAt(sizes: readonly number[], offset: number): number {
  if (sizes.length === 0) return -1;
  let total = 0;
  for (const size of sizes) total += size;
  if (!Number.isFinite(offset) || offset <= 0) return 0;
  if (offset >= total) return sizes.length - 1;
  const prefixes: number[] = [0];
  let running = 0;
  for (const size of sizes) {
    running += size;
    prefixes.push(running);
  }
  for (let index = sizes.length - 1; index >= 0; index -= 1) {
    if ((prefixes[index] ?? 0) <= offset) return index;
  }
  return 0;
}

describe("createSizeIndex", () => {
  it("is empty for a zero or invalid count", () => {
    const index = createSizeIndex({ count: 0, estimate: () => 10 });
    expect(index.count).toBe(0);
    expect(index.total()).toBe(0);
    expect(index.sizeOf(0)).toBe(0);
    expect(index.offsetOf(0)).toBe(0);
    expect(index.indexAt(0)).toBe(-1);
    expect(index.hasMeasured(0)).toBe(false);

    const invalid = createSizeIndex({ count: Number.NaN, estimate: () => 10 });
    expect(invalid.count).toBe(0);
    expect(invalid.total()).toBe(0);
  });

  it("builds prefix offsets from a non-uniform estimate", () => {
    const index = createSizeIndex({ count: 5, estimate: (item) => (item + 1) * 10 });
    expect(index.total()).toBe(150);
    expect(index.sizeOf(0)).toBe(10);
    expect(index.sizeOf(4)).toBe(50);
    expect(index.offsetOf(0)).toBe(0);
    expect(index.offsetOf(2)).toBe(30);
    expect(index.offsetOf(5)).toBe(150);
    expect(index.offsetOf(99)).toBe(150);
    expect(index.offsetOf(-3)).toBe(0);
  });

  it("finds the item at an offset, including exact boundaries", () => {
    const index = createSizeIndex({ count: 5, estimate: (item) => (item + 1) * 10 });
    expect(index.indexAt(0)).toBe(0);
    expect(index.indexAt(9)).toBe(0);
    expect(index.indexAt(10)).toBe(1);
    expect(index.indexAt(30)).toBe(2);
    expect(index.indexAt(149)).toBe(4);
    expect(index.indexAt(150)).toBe(4);
    expect(index.indexAt(10_000)).toBe(4);
    expect(index.indexAt(-5)).toBe(0);
    expect(index.indexAt(Number.NaN)).toBe(0);
    expect(index.indexAt(Number.POSITIVE_INFINITY)).toBe(4);
  });

  it("records a measurement without disturbing the other items", () => {
    const index = createSizeIndex({ count: 3, estimate: () => 10 });
    expect(index.total()).toBe(30);
    index.set(1, 100);
    expect(index.hasMeasured(1)).toBe(true);
    expect(index.sizeOf(1)).toBe(100);
    expect(index.sizeOf(0)).toBe(10);
    expect(index.sizeOf(2)).toBe(10);
    expect(index.total()).toBe(120);
    expect(index.offsetOf(2)).toBe(110);
    expect(index.offsetOf(1)).toBe(10);
    expect(index.indexAt(10)).toBe(1);
    expect(index.indexAt(109)).toBe(1);
    expect(index.indexAt(110)).toBe(2);
  });

  it("updates an existing measurement by the delta", () => {
    const index = createSizeIndex({ count: 4, estimate: () => 10 });
    index.set(2, 40);
    index.set(2, 10);
    expect(index.total()).toBe(40);
    expect(index.hasMeasured(2)).toBe(true);
    index.set(2, 0);
    expect(index.sizeOf(2)).toBe(0);
    expect(index.total()).toBe(30);
    expect(index.indexAt(20)).toBe(3);
  });

  it("ignores out-of-range indices and invalid sizes", () => {
    const index = createSizeIndex({ count: 3, estimate: () => 10 });
    index.set(-1, 50);
    index.set(3, 50);
    index.set(1.5, 50);
    index.set(1, Number.NaN);
    index.set(1, -20);
    index.set(1, Number.POSITIVE_INFINITY);
    expect(index.total()).toBe(30);
    expect(index.hasMeasured(1)).toBe(false);
    expect(index.sizeOf(1)).toBe(10);
  });

  it("clamps sizeOf and hasMeasured to the item range", () => {
    const index = createSizeIndex({ count: 3, estimate: () => 10 });
    expect(index.sizeOf(-4)).toBe(10);
    expect(index.sizeOf(99)).toBe(10);
    expect(index.hasMeasured(-1)).toBe(false);
    expect(index.hasMeasured(99)).toBe(false);
  });

  it("clears back to the estimates", () => {
    const index = createSizeIndex({ count: 4, estimate: () => 10 });
    index.set(0, 100);
    index.set(3, 50);
    expect(index.total()).toBe(170);
    index.clear();
    expect(index.total()).toBe(40);
    expect(index.hasMeasured(0)).toBe(false);
    expect(index.hasMeasured(3)).toBe(false);
    expect(index.sizeOf(0)).toBe(10);
    expect(index.offsetOf(3)).toBe(30);
    expect(index.indexAt(100)).toBe(3);
  });

  it("treats a broken estimate as zero instead of poisoning the sums", () => {
    const index = createSizeIndex({
      count: 3,
      estimate: (item) => (item === 1 ? Number.NaN : item === 2 ? -5 : 10),
    });
    expect(index.total()).toBe(10);
    expect(index.sizeOf(1)).toBe(0);
    expect(index.sizeOf(2)).toBe(0);
    expect(index.offsetOf(2)).toBe(10);
    expect(index.indexAt(0)).toBe(0);
  });

  it("snapshots the estimate at creation", () => {
    let calls = 0;
    const index = createSizeIndex({
      count: 3,
      estimate: () => {
        calls += 1;
        return 10;
      },
    });
    expect(calls).toBe(3);
    index.sizeOf(0);
    index.sizeOf(2);
    index.offsetOf(2);
    expect(calls).toBe(3);
  });

  it("matches a brute-force prefix scan on random data", () => {
    const random = createRandom(0x5eed);
    const count = 37;
    const sizes: number[] = [];
    const index = createSizeIndex({
      count,
      estimate: (item) => {
        // A mix of zero, fractional and ordinary heights, like a real list.
        const roll = random();
        const size = roll < 0.2 ? 0 : roll < 0.5 ? 12.5 : 40;
        sizes[item] = size;
        return size;
      },
    });

    for (let item = 0; item < count; item += 1) {
      if (item % 3 === 0) {
        const size = random() < 0.5 ? 7 : 250;
        index.set(item, size);
        sizes[item] = size;
      }
    }

    let total = 0;
    for (const size of sizes) total += size;
    expect(index.total()).toBeCloseTo(total, 10);

    for (let item = 0; item <= count; item += 1) {
      expect(index.offsetOf(item)).toBeCloseTo(bruteOffset(sizes, item), 10);
    }

    // Every integer offset plus the boundaries: a binary search that is off by
    // one around zero-size items shows up here immediately.
    const offsets = [0, 1, total / 2, total - 1, total, total + 1];
    for (let offset = 0; offset <= total + 2; offset += 3.25) offsets.push(offset);
    for (const offset of offsets) {
      expect(index.indexAt(offset)).toBe(bruteIndexAt(sizes, offset));
    }
  });

  it("keeps the total exact after many random measurements", () => {
    const random = createRandom(0xbadc0de);
    const count = 20;
    const sizes: number[] = new Array<number>(count).fill(10);
    const index = createSizeIndex({ count, estimate: () => 10 });
    for (let step = 0; step < 50; step += 1) {
      const item = Math.floor(random() * count);
      const size = Math.floor(random() * 100);
      sizes[item] = size;
      index.set(item, size);
    }
    let total = 0;
    for (const size of sizes) total += size;
    expect(index.total()).toBe(total);
    for (let item = 0; item <= count; item += 1) {
      expect(index.offsetOf(item)).toBe(bruteOffset(sizes, item));
    }
  });

  it("lowerBound agrees with brute-force scan across boundaries and zero-sized runs", () => {
    const random = createRandom(0x13579);
    const count = 35;
    const sizes: number[] = [];
    const index = createSizeIndex({
      count,
      estimate: (item) => {
        const size = random() < 0.25 ? 0 : Math.floor(random() * 40) + 1;
        sizes[item] = size;
        return size;
      },
    });
    for (let i = 0; i < count; i += 4) {
      const size = i % 8 === 0 ? 0 : 27;
      sizes[i] = size;
      index.set(i, size);
    }

    const total = index.total();
    const bruteLowerBound = (target: number): number => {
      if (target <= 0) return 0;
      for (let i = 0; i <= count; i += 1) {
        if (bruteOffset(sizes, i) >= target) return i;
      }
      return count;
    };

    for (const probe of [-10, 0, 1, total / 2, total, total + 10, Number.POSITIVE_INFINITY]) {
      expect(index.lowerBound(probe)).toBe(bruteLowerBound(probe));
    }
    for (let offset = 0; offset <= total + 2; offset += 2.5) {
      expect(index.lowerBound(offset)).toBe(bruteLowerBound(offset));
    }
  });

  it("reset restores a single item estimate and guards floating-point drift", () => {
    const index = createSizeIndex({ count: 5, estimate: (i) => (i + 1) * 10 });
    index.set(2, 100);
    expect(index.hasMeasured(2)).toBe(true);
    expect(index.sizeOf(2)).toBe(100);
    expect(index.total()).toBe(10 + 20 + 100 + 40 + 50);

    index.reset(2);
    expect(index.hasMeasured(2)).toBe(false);
    expect(index.sizeOf(2)).toBe(30);
    expect(index.total()).toBe(150);

    const floatIndex = createSizeIndex({ count: 2, estimate: () => 0.1 });
    floatIndex.set(0, 0.3);
    floatIndex.set(1, 0.3);
    floatIndex.set(0, 0);
    floatIndex.set(1, 0);
    expect(floatIndex.total()).toBeGreaterThanOrEqual(0);
    expect(floatIndex.offsetOf(1)).toBeGreaterThanOrEqual(0);
  });
});

describe("createUniformSizeIndex", () => {
  it("matches the full uniform index before measurements", () => {
    for (const count of [0, 1, 2, 17]) {
      for (const size of [0, 0.5, 10, Number.MAX_VALUE]) {
        const compressed = createUniformSizeIndex({ count, size });
        const full = createSizeIndex({ count, estimate: () => size });
        const indexes = [Number.NEGATIVE_INFINITY, -1, 0, 0.5, 1, count - 0.5, count, count + 1, Number.POSITIVE_INFINITY, Number.NaN];
        const offsets = [Number.NEGATIVE_INFINITY, -1, 0, 0.1, size * 0.5, size, size * count - 0.1, size * count, size * count + 1, Number.POSITIVE_INFINITY, Number.NaN];
        for (const index of indexes) {
          expect(compressed.sizeOf(index)).toBe(full.sizeOf(index));
          expect(compressed.offsetOf(index)).toBe(full.offsetOf(index));
        }
        for (const offset of offsets) {
          expect(compressed.indexAt(offset)).toBe(full.indexAt(offset));
          expect(compressed.lowerBound(offset)).toBe(full.lowerBound(offset));
        }
        expect(compressed.total()).toBe(full.total());
      }
    }
  });

  it("keeps cold operations empty before the first measurement and delegates them after", () => {
    const index = createUniformSizeIndex({ count: 4, size: 10 });
    expect(index.hasMeasured(1)).toBe(false);
    index.reset(1);
    index.clear();
    expect(index.total()).toBe(40);

    index.set(1, 15);
    expect(index.hasMeasured(1)).toBe(true);
    expect(index.total()).toBe(45);
    index.reset(1);
    expect(index.hasMeasured(1)).toBe(false);
    expect(index.total()).toBe(40);

    index.set(1, 15);
    index.clear();
    expect(index.hasMeasured(1)).toBe(false);
    expect(index.total()).toBe(40);
  });

  it("matches the full index after measurements", () => {
    const random = createRandom(123);
    const compressed = createUniformSizeIndex({ count: 17, size: 10 });
    const full = createSizeIndex({ count: 17, estimate: () => 10 });
    for (const size of [10, 15.5, 0, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const index = Math.floor(random() * 20) - 2;
      compressed.set(index, size);
      full.set(index, size);
      expect(compressed.total()).toBe(full.total());
      for (const at of [-1, 0, 5, 16, 17]) {
        expect(compressed.sizeOf(at)).toBe(full.sizeOf(at));
        expect(compressed.offsetOf(at)).toBe(full.offsetOf(at));
      }
      for (const offset of [-1, 0, 55, 100, 170, 200, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(compressed.indexAt(offset)).toBe(full.indexAt(offset));
        expect(compressed.lowerBound(offset)).toBe(full.lowerBound(offset));
      }
    }
  });
});
