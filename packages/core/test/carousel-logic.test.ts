// The carousel's adapter-shared maths: the autoplay interval a host's flags
// ask for, the reason a running flag flipped, and the controller methods.

import { describe, expect, it } from "vite-plus/test";
import {
  carouselAutoplayMs,
  carouselControllerMethods,
  carouselPlayingReason,
} from "../src/primitives/carousel-logic";

describe("carouselAutoplayMs", () => {
  it.each([
    [undefined, undefined, undefined, 0],
    [undefined, true, undefined, 3000],
    [undefined, undefined, true, 3000],
    [undefined, false, undefined, 3000],
    [undefined, undefined, false, 3000],
    [1500, undefined, undefined, 1500],
    [0, true, true, 0],
  ])("autoplayMs %o, playing %o, defaultPlaying %o -> %d", (ms, playing, defaultPlaying, expected) => {
    expect(carouselAutoplayMs(ms, playing, defaultPlaying)).toBe(expected);
  });
});

describe("carouselPlayingReason", () => {
  it.each([
    [{ playing: true, reasons: [] }, { playing: true, reasons: [] }, undefined],
    [{ playing: true, reasons: [] }, { playing: false, reasons: ["hover"] }, "hover"],
    [{ playing: false, reasons: ["manual"] }, { playing: true, reasons: [] }, "manual"],
    [{ playing: false, reasons: [] }, { playing: true, reasons: [] }, "options"],
    [{ playing: true, reasons: [] }, { playing: true, reasons: ["focus"] }, undefined],
  ])("%o -> %o is %o", (previous, next, expected) => {
    expect(carouselPlayingReason(previous, next)).toBe(expected);
  });
});

describe("carouselControllerMethods", () => {
  it("maps 1-based pages and the play controls onto the api", () => {
    const calls: unknown[][] = [];
    const methods = carouselControllerMethods({
      go: (index) => calls.push(["go", index]),
      next: () => calls.push(["next"]),
      previous: () => calls.push(["previous"]),
      setReason: (reason, active) => calls.push(["setReason", reason, active]),
    });
    methods.setPage(3);
    methods.setPage(0);
    methods.next();
    methods.previous();
    methods.pause();
    methods.play();
    expect(calls).toEqual([
      ["go", 2],
      ["go", 0],
      ["next"],
      ["previous"],
      ["setReason", "manual", true],
      ["setReason", "manual", false],
    ]);
  });
});
