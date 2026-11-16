import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_DIRTY_RECTS,
  dirtyBatch,
  dirtyRects,
  intersectRects,
  isDirty,
  markDirty,
  markEverythingDirty,
  outwardRect,
  unionRect,
} from "../../src/foundation/canvas";

const surface = { x: 0, y: 0, width: 100, height: 100 } as const;

describe("dirtyBatch", () => {
  it("starts clean", () => {
    const batch = dirtyBatch(surface);
    expect(batch.rects).toEqual([]);
    expect(batch.all).toBe(false);
    expect(batch.maxRects).toBe(DEFAULT_DIRTY_RECTS);
    expect(isDirty(batch)).toBe(false);
    expect(dirtyRects(batch)).toEqual([]);
  });

  it("reads a broken clip as empty rather than an infinite dirty area", () => {
    const batch = dirtyBatch({ x: Number.NaN, y: 0, width: Number.POSITIVE_INFINITY, height: -1 });
    expect(batch.clip).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(isDirty(markDirty(batch, surface))).toBe(false);
    expect(isDirty(markEverythingDirty(batch))).toBe(true);
    expect(dirtyRects(markEverythingDirty(batch))).toEqual([]);
  });

  it("reads a broken clip origin as zero", () => {
    const batch = dirtyBatch({ x: Number.NaN, y: Number.NaN, width: 10, height: 10 });
    expect(batch.clip).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });

  it("takes a host's limit, with a broken one falling back", () => {
    expect(dirtyBatch(surface, { maxRects: 2 }).maxRects).toBe(2);
    expect(dirtyBatch(surface, { maxRects: 0 }).maxRects).toBe(1);
    expect(dirtyBatch(surface, { maxRects: Number.NaN }).maxRects).toBe(DEFAULT_DIRTY_RECTS);
  });
});

describe("markDirty", () => {
  it("adds a rect inside the surface", () => {
    const batch = markDirty(dirtyBatch(surface), { x: 10, y: 10, width: 20, height: 20 });
    expect(batch.rects).toEqual([{ x: 10, y: 10, width: 20, height: 20 }]);
    expect(isDirty(batch)).toBe(true);
  });

  it("clips a rect that crosses the surface", () => {
    const batch = markDirty(dirtyBatch(surface), { x: 90, y: -10, width: 20, height: 20 });
    expect(batch.rects).toEqual([{ x: 90, y: 0, width: 10, height: 10 }]);
  });

  it("drops a rect entirely outside", () => {
    const clean = dirtyBatch(surface);
    expect(markDirty(clean, { x: 200, y: 0, width: 10, height: 10 })).toBe(clean);
  });

  it("returns the same batch when the new rect adds nothing", () => {
    const batch = markDirty(dirtyBatch(surface), { x: 10, y: 10, width: 20, height: 20 });
    expect(markDirty(batch, { x: 15, y: 15, width: 5, height: 5 })).toBe(batch);
  });

  it("replaces the rects a new rect covers", () => {
    const batch = markDirty(
      markDirty(dirtyBatch(surface), { x: 10, y: 10, width: 10, height: 10 }),
      { x: 40, y: 40, width: 10, height: 10 },
    );
    const covered = markDirty(batch, { x: 5, y: 5, width: 50, height: 50 });
    expect(covered.rects).toEqual([{ x: 5, y: 5, width: 50, height: 50 }]);
  });

  it("collapses to the union when the batch is full", () => {
    const batch = markDirty(
      markDirty(dirtyBatch(surface, { maxRects: 2 }), { x: 10, y: 10, width: 10, height: 10 }),
      { x: 50, y: 50, width: 10, height: 10 },
    );
    expect(batch.rects).toHaveLength(2);
    const collapsed = markDirty(batch, { x: 80, y: 80, width: 10, height: 10 });
    expect(collapsed.rects).toEqual([{ x: 10, y: 10, width: 80, height: 80 }]);
  });

  it("never changes the batch it was given", () => {
    const batch = dirtyBatch(surface);
    markDirty(batch, { x: 10, y: 10, width: 20, height: 20 });
    expect(batch.rects).toEqual([]);
  });

  it("does nothing for an empty or broken rect", () => {
    const batch = dirtyBatch(surface);
    expect(markDirty(batch, { x: 10, y: 10, width: 0, height: 10 })).toBe(batch);
    expect(markDirty(batch, { x: Number.NaN, y: 10, width: 10, height: 10 })).toBe(batch);
  });
});

describe("markEverythingDirty", () => {
  it("turns the whole surface into the dirty area", () => {
    const batch = markEverythingDirty(markDirty(dirtyBatch(surface), { x: 1, y: 1, width: 2, height: 2 }));
    expect(batch.all).toBe(true);
    expect(batch.rects).toEqual([]);
    expect(dirtyRects(batch)).toEqual([surface]);
  });

  it("is idempotent, and further marks change nothing", () => {
    const batch = markEverythingDirty(dirtyBatch(surface));
    expect(markEverythingDirty(batch)).toBe(batch);
    expect(markDirty(batch, { x: 1, y: 1, width: 2, height: 2 })).toBe(batch);
  });
});

describe("unionRect and intersectRects", () => {
  it("unions two boxes", () => {
    expect(unionRect({ x: 10, y: 20, width: 10, height: 10 }, { x: 0, y: 40, width: 5, height: 5 })).toEqual({
      x: 0,
      y: 20,
      width: 20,
      height: 25,
    });
  });

  it("intersects overlapping boxes", () => {
    expect(intersectRects({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toEqual({
      x: 5,
      y: 5,
      width: 5,
      height: 5,
    });
  });

  it("has no intersection for boxes that only touch", () => {
    expect(intersectRects({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toBeUndefined();
    expect(intersectRects({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 20, width: 10, height: 10 })).toBeUndefined();
  });

  it("reads a contained box as its own intersection", () => {
    expect(intersectRects({ x: 0, y: 0, width: 100, height: 100 }, { x: 10, y: 10, width: 5, height: 5 })).toEqual({
      x: 10,
      y: 10,
      width: 5,
      height: 5,
    });
  });
});

describe("outwardRect", () => {
  it("grows a box to whole pixels so rounding inward cannot leave a seam", () => {
    expect(outwardRect({ x: 10.2, y: 10.7, width: 5.1, height: 5.2 })).toEqual({
      x: 10,
      y: 10,
      width: 6,
      height: 6,
    });
  });

  it("is unchanged for whole pixels", () => {
    expect(outwardRect({ x: 10, y: 20, width: 30, height: 40 })).toEqual({ x: 10, y: 20, width: 30, height: 40 });
  });

  it("never produces a negative side", () => {
    expect(outwardRect({ x: 10, y: 10, width: -5, height: -5 })).toEqual({ x: 10, y: 10, width: 0, height: 0 });
  });
});