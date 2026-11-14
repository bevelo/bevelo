import { describe, expect, it } from "vite-plus/test";
import { createWindow } from "../src/index";

describe("createWindow", () => {
  it("starts from the loaded range", () => {
    const window = createWindow({ initialStart: 10, initialEnd: 20 });
    expect(window.start).toBe(10);
    expect(window.end).toBe(20);
    expect(window.total()).toBe(10);
    expect(window.snapshot()).toEqual({ start: 10, end: 20, total: 10 });
  });

  it("normalises a corrupt initial range", () => {
    expect(createWindow({ initialStart: 10, initialEnd: 3 }).snapshot()).toEqual({
      start: 10,
      end: 10,
      total: 0,
    });
    expect(createWindow({ initialStart: Number.NaN, initialEnd: 5 }).snapshot()).toEqual({
      start: 0,
      end: 5,
      total: 5,
    });
    expect(createWindow({ initialStart: 1.9, initialEnd: 4.9 }).snapshot()).toEqual({
      start: 1,
      end: 4,
      total: 3,
    });
  });

  it("grows upward and corrects the scroll by the inserted height", () => {
    const window = createWindow({
      initialStart: 10,
      initialEnd: 20,
      estimate: () => 40,
    });
    const change = window.prepend(5);
    expect(change).toEqual({ start: 5, end: 20, total: 15, scrollDelta: 200 });
    expect(window.total()).toBe(15);
  });

  it("grows downward without a scroll correction", () => {
    const window = createWindow({ initialStart: 100, initialEnd: 110, estimate: () => 40 });
    const change = window.append(4);
    expect(change).toEqual({ start: 100, end: 114, total: 14, scrollDelta: 0 });
    expect(window.end).toBe(114);
  });

  it("handles both directions in sequence", () => {
    const window = createWindow({ initialStart: 10, initialEnd: 20, estimate: () => 25 });
    expect(window.prepend(3)).toEqual({ start: 7, end: 20, total: 13, scrollDelta: 75 });
    expect(window.append(7)).toEqual({ start: 7, end: 27, total: 20, scrollDelta: 0 });
    expect(window.prepend(1)).toEqual({ start: 6, end: 27, total: 21, scrollDelta: 25 });
    expect(window.total()).toBe(21);
  });

  it("returns no correction when nothing is inserted", () => {
    const window = createWindow({ initialStart: 5, initialEnd: 9, estimate: () => 30 });
    expect(window.prepend(0)).toEqual({ start: 5, end: 9, total: 4, scrollDelta: 0 });
    expect(window.append(0)).toEqual({ start: 5, end: 9, total: 4, scrollDelta: 0 });
  });

  it("ignores invalid counts", () => {
    const window = createWindow({ initialStart: 0, initialEnd: 3, estimate: () => 30 });
    expect(window.prepend(-2).scrollDelta).toBe(0);
    expect(window.append(Number.NaN).total).toBe(3);
    expect(window.append(Number.POSITIVE_INFINITY).end).toBe(3);
    expect(window.total()).toBe(3);
  });

  it("defaults the estimate to zero", () => {
    const window = createWindow({ initialStart: 0, initialEnd: 10 });
    expect(window.prepend(4)).toEqual({ start: -4, end: 10, total: 14, scrollDelta: 0 });
  });

  it("asks the estimate for the logical indices being inserted", () => {
    const asked: number[] = [];
    const window = createWindow({
      initialStart: 20,
      initialEnd: 30,
      estimate: (index) => {
        asked.push(index);
        return 10;
      },
    });
    window.prepend(3);
    expect(asked).toEqual([17, 18, 19]);
    asked.length = 0;
    window.append(2);
    expect(asked).toEqual([]);
  });

  it("sums only valid estimates", () => {
    const window = createWindow({
      initialStart: 3,
      initialEnd: 6,
      estimate: (index) => (index === 1 ? Number.NaN : index === 2 ? -5 : 10),
    });
    expect(window.prepend(2)).toEqual({ start: 1, end: 6, total: 5, scrollDelta: 0 });
  });

  it("returns a fresh snapshot that does not mutate the window", () => {
    const window = createWindow({ initialStart: 0, initialEnd: 2, estimate: () => 5 });
    const snapshot = window.snapshot();
    window.prepend(2);
    expect(snapshot).toEqual({ start: 0, end: 2, total: 2 });
    expect(window.snapshot()).toEqual({ start: -2, end: 2, total: 4 });
    expect(window.snapshot()).not.toBe(window.snapshot());
  });
});
