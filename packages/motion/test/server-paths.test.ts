// The two modules that have to import and answer with no document at all: a server render, a
// worker, a CLI test. This file deliberately carries no jsdom header — the package's default
// environment IS node, and the absence of a document is the condition under test, not a
// simulation of it. A throw here turns a rendered page into a 500, which is why the answer is
// an inert object rather than an exception.

import { describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import { processFrameLoop, resetProcessFrameLoop } from "../src/live/frame";
import { createScrollSource } from "../src/live/scroll";

describe("the process frame loop", () => {
  it("is built on first use, shared by every caller that falls back to it, and dropped on reset", () => {
    expect(globalThis.document).toBeUndefined();

    const first = processFrameLoop();
    // One loop per module graph is the point: a second lazy singleton would be a second
    // requestAnimationFrame chain, and two chains mean the read-then-write ordering stops
    // being one guarantee.
    expect(processFrameLoop()).toBe(first);

    // The seam a suite uses, so the singleton does not outlive the test that built it.
    resetProcessFrameLoop();
    const second = processFrameLoop();
    expect(second).not.toBe(first);
    resetProcessFrameLoop();
  });
});

describe("a scroll source with no document", () => {
  it("is inert rather than a throw: every number 0, every method a no-op", () => {
    const frame = createManualFrameLoop();
    // No container and no document: the source a server render creates. It answers 0 and does
    // nothing, which is what lets the component that owns one render on a server.
    const scroll = createScrollSource({ frame, name: "page" });

    expect(scroll.x).toBe(0);
    expect(scroll.y).toBe(0);
    expect(scroll.progress).toBe(0);
    expect(scroll.length).toBe(0);
    expect(Object.isFrozen(scroll.state)).toBe(true);

    // Nothing wakes the loop: an inert source registers no job and requests no frame.
    scroll.request();
    const seen: number[] = [];
    const unsubscribe = scroll.subscribe((state) => seen.push(state.y));
    expect(() => unsubscribe()).not.toThrow();
    expect(() => scroll.dispose()).not.toThrow();
    frame.advance(64);

    expect(frame.stats.frames).toBe(0);
    expect(seen).toEqual([]);
  });
});
