import { describe, expect, it } from "vite-plus/test";
import { transformCss } from "../src/transform";

// transformCss is what a host writes into style.transform. The strings are asserted
// exactly rather than parsed: the point of the function is that a host's inline style looks
// the way the reference library's helper made it look, character for character.

describe("transformCss", () => {
  it("writes the reference's translate3d for an offset with no scale", () => {
    expect(transformCss({ x: 0, y: 40 })).toBe("translate3d(0px, 40px, 0)");
  });

  it("appends both scales when either one is named, defaulting the other to 1", () => {
    expect(transformCss({ x: 0, y: 40, scaleX: 1, scaleY: 1 })).toBe(
      "translate3d(0px, 40px, 0) scaleX(1) scaleY(1)",
    );
    expect(transformCss({ x: 4, y: -8, scaleX: 0.5 })).toBe(
      "translate3d(4px, -8px, 0) scaleX(0.5) scaleY(1)",
    );
    expect(transformCss({ x: 4, y: -8, scaleY: 2 })).toBe(
      "translate3d(4px, -8px, 0) scaleX(1) scaleY(2)",
    );
  });

  it("has no string for an absent transform", () => {
    expect(transformCss(null)).toBeUndefined();
    expect(transformCss(undefined)).toBeUndefined();
  });

  it("keeps a fractional offset sub-pixel instead of rounding it", () => {
    expect(transformCss({ x: 0.25, y: -12.5 })).toBe("translate3d(0.25px, -12.5px, 0)");
  });

  it("writes a zero offset as a transform rather than nothing", () => {
    // A row at rest is still animated by a transform; "" would make the style writer
    // restore a previous inline value instead of settling on zero.
    expect(transformCss({ x: 0, y: 0 })).toBe("translate3d(0px, 0px, 0)");
  });
});
