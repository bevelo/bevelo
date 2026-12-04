import { describe, expect, it } from "vite-plus/test";
import { ratingPrimitive } from "../src/primitives/rating";

function stars(instance: ReturnType<typeof ratingPrimitive>) {
  return Array.from({ length: 5 }, (_, index) => instance.part("star", index)?.attrs ?? {});
}

describe("rating star fill", () => {
  it("says how much of each star the value covers", () => {
    const rating = ratingPrimitive({ value: 2.5, allowHalf: true });
    const attrs = stars(rating);
    expect(attrs.map((star) => star.style)).toEqual([
      "--rating-fill: 1;",
      "--rating-fill: 1;",
      "--rating-fill: 0.5;",
      "--rating-fill: 0;",
      "--rating-fill: 0;",
    ]);
    expect(attrs.map((star) => [star["data-filled"], star["data-partial"]])).toEqual([
      ["", undefined],
      ["", undefined],
      [undefined, ""],
      [undefined, undefined],
      [undefined, undefined],
    ]);
    rating.dispose();
  });

  it("follows the previewed score while a pointer hovers one", () => {
    const rating = ratingPrimitive({ value: 1 });
    rating.api.preview(3);
    expect(stars(rating).map((star) => star.style)).toEqual([
      "--rating-fill: 1;",
      "--rating-fill: 1;",
      "--rating-fill: 1;",
      "--rating-fill: 1;",
      "--rating-fill: 0;",
    ]);
    rating.api.preview(null);
    expect(stars(rating).map((star) => star.style)[1]).toBe("--rating-fill: 0;");
    rating.dispose();
  });
});
