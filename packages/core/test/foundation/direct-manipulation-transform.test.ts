import { describe, expect, it } from "vite-plus/test";
import {
  IDENTITY_MATRIX,
  IDENTITY_TRANSFORM,
  applyMatrix,
  composeTransforms,
  invertMatrix,
  mapPoint,
  matrixOf,
  multiplyMatrices,
  transformAbout,
  transformOf,
} from "../../src/foundation/direct-manipulation/transform";
import type { Matrix, Transform } from "../../src/foundation/direct-manipulation/transform";

/** A transform with the parts a test cares about set, the rest identity. */
const parts = (change: Partial<Transform>): Transform => ({ ...IDENTITY_TRANSFORM, ...change });

/** Matrix equality to floating-point precision: every value here goes through trigonometry. */
function expectMatrix(actual: Matrix, expected: Matrix): void {
  expect(actual.a).toBeCloseTo(expected.a, 10);
  expect(actual.b).toBeCloseTo(expected.b, 10);
  expect(actual.c).toBeCloseTo(expected.c, 10);
  expect(actual.d).toBeCloseTo(expected.d, 10);
  expect(actual.e).toBeCloseTo(expected.e, 10);
  expect(actual.f).toBeCloseTo(expected.f, 10);
}

function expectPoint(actual: { x: number; y: number }, expected: { x: number; y: number }): void {
  expect(actual.x).toBeCloseTo(expected.x, 10);
  expect(actual.y).toBeCloseTo(expected.y, 10);
}

describe("matrixOf", () => {
  it("turns the identity into the identity matrix", () => {
    expect(matrixOf(IDENTITY_TRANSFORM)).toEqual(IDENTITY_MATRIX);
  });

  it("puts the translation in e and f, after the rotation rather than inside it", () => {
    const transform = parts({ x: 10, y: -5 });
    expectMatrix(matrixOf(transform), { a: 1, b: 0, c: 0, d: 1, e: 10, f: -5 });
    // The origin is translated but not rotated: translate is the outermost part,
    // which is what makes a drag under a rotated parent behave.
    expectPoint(mapPoint(parts({ x: 10, y: 20, rotate: 90 }), { x: 0, y: 0 }), { x: 10, y: 20 });
  });

  it("scales each axis on its own", () => {
    expectMatrix(matrixOf(parts({ scaleX: 2, scaleY: 3 })), { a: 2, b: 0, c: 0, d: 3, e: 0, f: 0 });
  });

  it("rotates clockwise on screen, because y grows down", () => {
    const transform = parts({ rotate: 90 });
    // A quarter turn sends the x axis onto the y axis, pointing down.
    expectPoint(mapPoint(transform, { x: 1, y: 0 }), { x: 0, y: 1 });
    expectPoint(mapPoint(transform, { x: 0, y: 1 }), { x: -1, y: 0 });
  });

  it("shears the x axis by the skew and leaves the y axis alone", () => {
    expectMatrix(matrixOf(parts({ skewX: 45 })), { a: 1, b: 0, c: 1, d: 1, e: 0, f: 0 });
    expectPoint(mapPoint(parts({ skewX: 45 }), { x: 0, y: 1 }), { x: 1, y: 1 });
  });

  it("answers the identity for a transform with a broken number", () => {
    expect(matrixOf(parts({ x: Number.NaN }))).toEqual(IDENTITY_MATRIX);
    expect(matrixOf(parts({ rotate: Number.POSITIVE_INFINITY }))).toEqual(IDENTITY_MATRIX);
  });

  it("handles huge and negative values without collapsing them", () => {
    expectMatrix(matrixOf(parts({ x: 1e9, y: -1e9 })), {
      a: 1,
      b: 0,
      c: 0,
      d: 1,
      e: 1e9,
      f: -1e9,
    });
    expectMatrix(matrixOf(parts({ scaleX: -2 })), { a: -2, b: 0, c: 0, d: 1, e: 0, f: 0 });
  });
});

describe("transformOf", () => {
  const rotations = [0, 30, 90, 180, 270, 400, -45];

  it("round-trips the matrices it produces", () => {
    const transforms: Transform[] = [
      IDENTITY_TRANSFORM,
      parts({ x: 12, y: -4 }),
      ...rotations.map((rotate) => parts({ rotate })),
      parts({ scaleX: 2, scaleY: 0.5 }),
      parts({ scaleX: -2, scaleY: 3 }),
      parts({ skewX: 20 }),
      parts({ rotate: 30, skewX: 10, scaleX: 2, scaleY: 0.5 }),
      parts({ x: 1e6, y: 1e6, rotate: 400, skewX: -12, scaleX: 0.25, scaleY: 4 }),
    ];
    for (const transform of transforms) {
      expectMatrix(matrixOf(transformOf(matrixOf(transform))), matrixOf(transform));
    }
  });

  it("decomposes a matrix that no transform here produced", () => {
    // The RQ form (rotation, shear, scale) covers every invertible 2x2, so an
    // arbitrary matrix must round-trip too — otherwise compose would be limited
    // to values that came out of this module.
    const arbitrary: Matrix = { a: 1, b: 2, c: 3, d: 5, e: 7, f: 8 };
    expectMatrix(matrixOf(transformOf(arbitrary)), arbitrary);
  });

  it("reports the collapsed axis of a matrix that has one, keeping the translation", () => {
    const collapsed: Matrix = { a: 0, b: 0, c: 0, d: 5, e: 7, f: 8 };
    expect(transformOf(collapsed)).toEqual({
      x: 7,
      y: 8,
      scaleX: 0,
      scaleY: 5,
      rotate: 0,
      skewX: 0,
    });
    expectMatrix(matrixOf(transformOf(collapsed)), collapsed);
  });

  it("loses only what a collapsed matrix cannot say", () => {
    // A matrix whose x axis is a point has no observable rotation, and one whose
    // y scale is zero has no observable shear; both are reported without them
    // rather than with a guess.
    const sheared: Matrix = { a: 0, b: 0, c: 2, d: 3, e: 0, f: 0 };
    const decomposed = transformOf(sheared);
    expect(decomposed.scaleX).toBe(0);
    expect(decomposed.rotate).toBe(0);
    expect(decomposed.skewX).toBe(0);
    expect(decomposed.scaleY).toBeCloseTo(Math.hypot(2, 3), 10);
  });

  it("reports no shear for a matrix whose y scale is zero", () => {
    // A zero second column is the one collapsed shape that still decomposes
    // exactly: the shear has nothing to act on, so reporting one would be a guess.
    const flattened: Matrix = { a: 1, b: 0, c: 0, d: 0, e: 0, f: 0 };
    expect(transformOf(flattened)).toEqual({
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 0,
      rotate: 0,
      skewX: 0,
    });
    expectMatrix(matrixOf(transformOf(flattened)), flattened);
  });

  it("answers the identity for a matrix with a broken number", () => {
    expect(transformOf({ a: Number.NaN, b: 0, c: 0, d: 1, e: 0, f: 0 })).toEqual(IDENTITY_TRANSFORM);
  });

  it("is a pure function: the second call answers the same", () => {
    const matrix = matrixOf(parts({ rotate: 37, skewX: 9 }));
    expect(transformOf(matrix)).toEqual(transformOf(matrix));
  });
});

describe("multiplyMatrices", () => {
  it("applies the right-hand matrix first", () => {
    const translate = matrixOf(parts({ x: 10 }));
    const rotate = matrixOf(parts({ rotate: 90 }));
    expectPoint(applyMatrix(multiplyMatrices(translate, rotate), { x: 1, y: 0 }), { x: 10, y: 1 });
    expectPoint(applyMatrix(multiplyMatrices(rotate, translate), { x: 1, y: 0 }), { x: 0, y: 11 });
  });

  it("agrees with mapping a point twice", () => {
    const after = parts({ rotate: 60, scaleX: 2, scaleY: 0.5 });
    const before = parts({ x: 5, y: 7, skewX: 12 });
    const point = { x: 3, y: -2 };
    expectPoint(mapPoint(composeTransforms(after, before), point), mapPoint(after, mapPoint(before, point)));
  });

  it("answers the identity when either side is broken", () => {
    const broken: Matrix = { a: Number.NaN, b: 0, c: 0, d: 1, e: 0, f: 0 };
    expect(multiplyMatrices(broken, IDENTITY_MATRIX)).toEqual(IDENTITY_MATRIX);
    expect(multiplyMatrices(IDENTITY_MATRIX, broken)).toEqual(IDENTITY_MATRIX);
  });

  it("multiplies by the identity without changing anything", () => {
    const matrix = matrixOf(parts({ x: 3, rotate: 20, skewX: 5 }));
    expectMatrix(multiplyMatrices(matrix, IDENTITY_MATRIX), matrix);
    expectMatrix(multiplyMatrices(IDENTITY_MATRIX, matrix), matrix);
  });
});

describe("applyMatrix", () => {
  it("maps a point through e and f", () => {
    expectPoint(applyMatrix({ a: 2, b: 0, c: 0, d: 3, e: 10, f: 20 }, { x: 1, y: 1 }), {
      x: 12,
      y: 23,
    });
  });

  it("leaves a point where it is when the matrix is broken", () => {
    expect(applyMatrix({ a: Number.NaN, b: 0, c: 0, d: 1, e: 0, f: 0 }, { x: 4, y: 5 })).toEqual({
      x: 4,
      y: 5,
    });
    expect(applyMatrix(IDENTITY_MATRIX, { x: Number.NaN, y: 0 })).toEqual({ x: Number.NaN, y: 0 });
  });
});

describe("invertMatrix", () => {
  it("inverts the identity to itself", () => {
    expect(invertMatrix(IDENTITY_MATRIX)).toEqual(IDENTITY_MATRIX);
  });

  it("maps a point back to where it came from", () => {
    const matrix = matrixOf(parts({ x: 10, y: -5, rotate: 33, skewX: 8, scaleX: 2, scaleY: 0.5 }));
    const inverse = invertMatrix(matrix);
    expect(inverse).toBeDefined();
    if (inverse === undefined) {
      return;
    }
    const point = { x: 12, y: 34 };
    expectPoint(applyMatrix(inverse, applyMatrix(matrix, point)), point);
  });

  it("refuses a collapsed matrix instead of guessing", () => {
    expect(invertMatrix(matrixOf(parts({ scaleX: 0 })))).toBeUndefined();
    expect(invertMatrix(matrixOf(parts({ scaleY: 0 })))).toBeUndefined();
    expect(invertMatrix({ a: Number.NaN, b: 0, c: 0, d: 1, e: 0, f: 0 })).toBeUndefined();
  });

  it("inverts a tiny but real scale, because a gesture can produce one", () => {
    const inverse = invertMatrix(matrixOf(parts({ scaleX: 0.001, scaleY: 0.001 })));
    expect(inverse).toBeDefined();
    if (inverse !== undefined) {
      expect(inverse.a).toBeCloseTo(1000, 6);
    }
  });
});

describe("transformAbout", () => {
  it("rotates about a pivot rather than the origin", () => {
    const about = transformAbout({ x: 10, y: 10 }, { rotate: 90 });
    expectPoint(mapPoint(about, { x: 20, y: 10 }), { x: 10, y: 20 });
    expectPoint(mapPoint(about, { x: 10, y: 10 }), { x: 10, y: 10 });
  });

  it("scales about a pivot", () => {
    const about = transformAbout({ x: 10, y: 10 }, { scale: 2 });
    expectPoint(mapPoint(about, { x: 20, y: 10 }), { x: 30, y: 10 });
    expectPoint(mapPoint(about, { x: 5, y: 10 }), { x: 0, y: 10 });
  });

  it("scales and rotates in the same change", () => {
    const about = transformAbout({ x: 0, y: 0 }, { scale: 2, rotate: 90 });
    expectPoint(mapPoint(about, { x: 1, y: 0 }), { x: 0, y: 2 });
  });

  it("does nothing when it is told nothing", () => {
    expectMatrix(matrixOf(transformAbout({ x: 5, y: 5 })), IDENTITY_MATRIX);
  });

  it("answers the identity for a broken pivot or scale", () => {
    expectMatrix(matrixOf(transformAbout({ x: Number.NaN, y: 0 }, { scale: 2 })), IDENTITY_MATRIX);
    expectMatrix(matrixOf(transformAbout({ x: 0, y: 0 }, { scale: Number.NaN })), IDENTITY_MATRIX);
  });
});
