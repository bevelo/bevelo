import { describe, expect, it } from "vite-plus/test";
import {
  CONSTRAIN_STEP,
  FULL_TURN,
  angleOf,
  normaliseAngle,
  rotateAround,
  rotationFor,
  shortestDelta,
  snapAngle,
} from "../../src/foundation/direct-manipulation/rotate";
import type { Point } from "../../src/foundation/direct-manipulation/geometry";

const pivot: Point = { x: 0, y: 0 };

/** A point at an angle from the origin, clockwise from the positive x axis. */
function at(degrees: number, distance = 1): Point {
  const radians = (degrees * Math.PI) / 180;
  return { x: Math.cos(radians) * distance, y: Math.sin(radians) * distance };
}

describe("normaliseAngle", () => {
  it("wraps into [0, 360)", () => {
    expect(normaliseAngle(0)).toBe(0);
    expect(normaliseAngle(360)).toBe(0);
    expect(normaliseAngle(720)).toBe(0);
    expect(normaliseAngle(370)).toBe(10);
    expect(normaliseAngle(-90)).toBe(270);
    expect(normaliseAngle(-450)).toBe(270);
    expect(normaliseAngle(359.5)).toBe(359.5);
  });

  it("answers 0 for an angle that is not a number", () => {
    expect(normaliseAngle(Number.NaN)).toBe(0);
    expect(normaliseAngle(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("spells a negative zero as zero", () => {
    expect(Object.is(normaliseAngle(-0), 0)).toBe(true);
  });
});

describe("angleOf", () => {
  it("measures clockwise from east, because the screen's y grows down", () => {
    expect(angleOf(pivot, { x: 1, y: 0 })).toBe(0);
    expect(angleOf(pivot, { x: 0, y: 1 })).toBe(90);
    expect(angleOf(pivot, { x: -1, y: 0 })).toBe(180);
    expect(angleOf(pivot, { x: 0, y: -1 })).toBe(270);
  });

  it("measures from a pivot that is not the origin", () => {
    expect(angleOf({ x: 10, y: 10 }, { x: 10, y: 20 })).toBe(90);
    expect(angleOf({ x: 10, y: 10 }, { x: 20, y: 10 })).toBe(0);
  });

  it("answers 0 for a point exactly on the pivot", () => {
    expect(angleOf({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(0);
  });

  it("answers not-a-number for a broken point", () => {
    expect(Number.isNaN(angleOf(pivot, { x: Number.NaN, y: 0 }))).toBe(true);
  });
});

describe("shortestDelta", () => {
  it("takes the short way round the seam", () => {
    expect(shortestDelta(350, 10)).toBe(20);
    expect(shortestDelta(10, 350)).toBe(-20);
    expect(shortestDelta(0, 90)).toBe(90);
    expect(shortestDelta(90, 0)).toBe(-90);
  });

  it("reads a half turn as positive, so the answer is deterministic", () => {
    expect(shortestDelta(0, 180)).toBe(180);
    expect(shortestDelta(180, 0)).toBe(180);
  });

  it("answers no change for a broken angle", () => {
    expect(shortestDelta(Number.NaN, 10)).toBe(0);
    expect(shortestDelta(10, Number.NaN)).toBe(0);
  });

  it("handles angles outside a single turn", () => {
    expect(shortestDelta(370, 10)).toBe(0);
    expect(shortestDelta(-10, 10)).toBe(20);
  });
});

describe("snapAngle", () => {
  it("snaps in orientation space", () => {
    expect(snapAngle(7, 15)).toBe(0);
    expect(snapAngle(8, 15)).toBe(15);
    expect(snapAngle(43, 15)).toBe(45);
    expect(snapAngle(-5, 15)).toBe(0);
    expect(snapAngle(359, 15)).toBe(0);
  });

  it("snaps an unwrapped angle to the same orientation as a wrapped one", () => {
    // 370 is 10 degrees: a 7-degree grid has to mean the same thing there as it
    // does for 10, or the snap depends on how many turns the user has taken.
    expect(snapAngle(370, 15)).toBe(15);
    expect(snapAngle(10, 15)).toBe(15);
  });

  it("reads a broken step as no snap, and a broken angle as no rotation", () => {
    expect(snapAngle(10, 0)).toBe(10);
    expect(snapAngle(10, -15)).toBe(10);
    expect(snapAngle(10, Number.NaN)).toBe(10);
    expect(snapAngle(Number.NaN, 15)).toBe(0);
  });
});

describe("rotationFor", () => {
  it("turns a quarter turn with the pointer", () => {
    expect(rotationFor(pivot, { x: 1, y: 0 }, { x: 0, y: 1 })).toBe(90);
    expect(rotationFor(pivot, { x: 1, y: 0 }, { x: -1, y: 0 })).toBe(180);
  });

  it("adds the delta to the rotation the element started with", () => {
    expect(rotationFor(pivot, { x: 1, y: 0 }, { x: 0, y: 1 }, { start: 30 })).toBe(120);
    // It stays on the turn it is on, so an animation can take the short way.
    expect(rotationFor(pivot, { x: 1, y: 0 }, { x: 0, y: 1 }, { start: 350 })).toBe(440);
  });

  it("takes the short way across the seam", () => {
    // A point at 350 degrees is a real distance from the origin, so its angle
    // comes back with the last bits of the trigonometry on it.
    expect(rotationFor(pivot, at(0), at(350))).toBeCloseTo(-10, 10);
    expect(rotationFor(pivot, at(350), at(0))).toBeCloseTo(10, 10);
  });

  it("constrains Shift to fifteen degrees, in the element's own orientation", () => {
    expect(rotationFor(pivot, at(0), at(43), { constrain: true })).toBe(45);
    expect(rotationFor(pivot, at(0), at(7), { constrain: true })).toBe(0);
    // A start of 355 turns the raw angle into 398, which snaps to 405 (45 mod 360)
    // rather than jumping a whole turn to 45.
    expect(rotationFor(pivot, at(0), at(43), { start: 355, constrain: true })).toBe(405);
  });

  it("uses a constrained step the host asked for", () => {
    // 50 degrees is nearer 90 than 0 on a 90-degree grid; 43 is nearer 0.
    expect(rotationFor(pivot, at(0), at(50), { constrain: true, constrainStep: 90 })).toBe(90);
    expect(rotationFor(pivot, at(0), at(43), { constrain: true, constrainStep: 90 })).toBe(0);
    expect(rotationFor(pivot, at(0), at(43), { constrain: true, constrainStep: 0 })).toBeCloseTo(43, 10);
  });

  it("snaps all the time when the host configures a snap", () => {
    expect(rotationFor(pivot, at(0), at(43), { snap: 10 })).toBe(40);
    // Shift outranks the host's snap: it is the momentary choice.
    expect(rotationFor(pivot, at(0), at(43), { snap: 10, constrain: true })).toBe(45);
  });

  it("answers the start rotation for a broken pivot or pointer", () => {
    expect(rotationFor(pivot, { x: Number.NaN, y: 0 }, at(90), { start: 25 })).toBe(25);
    expect(rotationFor({ x: Number.NaN, y: 0 }, at(0), at(90), { start: 25 })).toBe(25);
    expect(rotationFor(pivot, at(0), { x: Number.POSITIVE_INFINITY, y: 0 })).toBe(0);
  });

  it("answers no rotation for a broken start", () => {
    expect(rotationFor(pivot, at(0), at(90), { start: Number.NaN })).toBe(0);
  });

  it("has no opinion about a pointer that has not moved", () => {
    expect(rotationFor(pivot, at(30), at(30))).toBe(0);
    expect(rotationFor(pivot, at(30), at(30), { start: 90 })).toBe(90);
  });

  it("measures from a pivot that is not the origin", () => {
    const centre: Point = { x: 10, y: 10 };
    expect(rotationFor(centre, { x: 20, y: 10 }, { x: 10, y: 20 })).toBe(90);
  });
});

/** A point comparison that tolerates the trigonometry's last bits. */
function expectPoint(actual: Point, expected: Point): void {
  expect(actual.x).toBeCloseTo(expected.x, 10);
  expect(actual.y).toBeCloseTo(expected.y, 10);
}

describe("rotateAround", () => {
  it("turns a point clockwise about a pivot", () => {
    expectPoint(rotateAround({ x: 1, y: 0 }, pivot, 90), { x: 0, y: 1 });
    expectPoint(rotateAround({ x: 20, y: 10 }, { x: 10, y: 10 }, 90), { x: 10, y: 20 });
  });

  it("leaves a point where it is for no turn or a whole number of turns", () => {
    expectPoint(rotateAround({ x: 3, y: 4 }, pivot, 0), { x: 3, y: 4 });
    expectPoint(rotateAround({ x: 3, y: 4 }, pivot, 720), { x: 3, y: 4 });
  });

  it("leaves a broken point or angle alone", () => {
    expect(rotateAround({ x: Number.NaN, y: 0 }, pivot, 90)).toEqual({ x: Number.NaN, y: 0 });
    expect(rotateAround({ x: 3, y: 4 }, pivot, Number.NaN)).toEqual({ x: 3, y: 4 });
  });

  it("turns a pivot to itself", () => {
    expect(rotateAround({ x: 10, y: 10 }, { x: 10, y: 10 }, 45)).toEqual({ x: 10, y: 10 });
  });
});

describe("constants", () => {
  it("names a full turn and the Shift step", () => {
    expect(FULL_TURN).toBe(360);
    expect(CONSTRAIN_STEP).toBe(15);
  });
});
