// Compile-time checks on the image style: nothing here runs. `tsc -p tsconfig.json` (the package's
// typecheck) is the test, and an expectation that stops holding fails the build. Each @ts-expect-error
// below is a case the type must reject; if the type ever accepts one, the directive becomes an error.
//
// The rules under test: the optional image fields accept an explicit `undefined` (the package compiles
// with exactOptionalPropertyTypes), a filter is numbers and not a CSS string, and a mask is one of the
// two known shapes with the radius a rounded rect needs.

import type { CanvasImageCrop, CanvasImageFilter, CanvasImageMask, CanvasImageStyle } from "../src/draw";

// Explicit undefined and null are accepted for each new field.
export const explicitUndefined: CanvasImageStyle = { crop: undefined, mask: undefined, filter: undefined };
export const explicitNull: CanvasImageStyle = { crop: null, mask: null, filter: null };

// A full crop, a rounded-rect mask and a numeric filter: accepted.
export const whole: CanvasImageStyle = {
  crop: { x: 0, y: 0, width: 1, height: 1 },
  mask: { shape: "rounded-rect", radius: 8 },
  filter: { blur: 2, sepia: 0.5, hueRotate: 90 },
};

// A filter is numbers. A CSS string is rejected, so no CSS text reaches the context.
// @ts-expect-error — a filter is an object of numbers, not a CSS string.
export const cssFilter: CanvasImageStyle = { filter: "blur(4px)" };
// @ts-expect-error — a filter's fields are numbers.
export const stringValue: CanvasImageFilter = { sepia: "1" };

// A mask is one of the two known shapes.
// @ts-expect-error — an unknown mask shape is not a mask.
export const unknownMask: CanvasImageStyle = { mask: { shape: "triangle" } };
// @ts-expect-error — a rounded rect needs its radius.
export const noRadius: CanvasImageMask = { shape: "rounded-rect" };

// A crop has all four fields.
// @ts-expect-error — a crop without a height is not a crop.
export const partialCrop: CanvasImageCrop = { x: 0, y: 0, width: 1 };
