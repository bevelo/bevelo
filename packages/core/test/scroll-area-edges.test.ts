// The scroll area's edge answers: at the start of both axes, at the end of
// both within a pixel, with content that fits counting as both.

import { describe, expect, it } from "vite-plus/test";
import { scrollAreaControllerMethods, scrollAreaEdges } from "../src/primitives/scroll-area-logic";

const box = (x: number, y: number, scrollWidth = 100, scrollHeight = 400) => ({
  x,
  y,
  clientWidth: 100,
  clientHeight: 100,
  scrollWidth,
  scrollHeight,
});

describe("scrollAreaEdges", () => {
  it.each([
    [box(0, 0), { atStart: true, atEnd: false }],
    [box(0, 150), { atStart: false, atEnd: false }],
    [box(0, 300), { atStart: false, atEnd: true }],
    [box(0, 299.5), { atStart: false, atEnd: true }],
    [box(0, 0, 100, 100), { atStart: true, atEnd: true }],
    [box(0, 0, 50, 50), { atStart: true, atEnd: true }],
  ])("%o is %o", (extent, expected) => {
    expect(scrollAreaEdges(extent)).toEqual(expected);
  });
});

describe("scrollAreaControllerMethods", () => {
  it("answers from the current extent and scrolls home through the api", () => {
    let extent = box(0, 300);
    const calls: unknown[] = [];
    const methods = scrollAreaControllerMethods({ scrollTo: (position) => calls.push(position) }, () => extent);
    expect(methods.isAtEnd()).toBe(true);
    methods.scrollToStart();
    expect(calls).toEqual([{ x: 0, y: 0 }]);
    extent = box(0, 0);
    expect(methods.isAtStart()).toBe(true);
  });
});
