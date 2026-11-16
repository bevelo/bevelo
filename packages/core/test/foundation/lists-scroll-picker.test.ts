import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_DECELERATION,
  DEFAULT_FLING_VELOCITY,
  DEFAULT_SETTLE,
  DEFAULT_TICKS,
  pickerIndex,
  pickerIndexAtOffset,
  pickerOffsetOfIndex,
  pickerRest,
  pickerSettle,
  pickerTicks,
  pickerWheel,
} from "../../src/foundation/lists/scroll-picker";
import type { PickerMotion } from "../../src/foundation/lists/scroll-picker";

const at = (position: number, velocity = 0, clock = 0): PickerMotion => ({
  position,
  velocity,
  at: clock,
});

describe("the tick and pixel mapping", () => {
  it("converts a tick to a pixel offset and back", () => {
    const geometry = { count: 10, step: 20 };
    expect(pickerOffsetOfIndex(geometry, 0)).toBe(0);
    expect(pickerOffsetOfIndex(geometry, 3)).toBe(60);
    expect(pickerOffsetOfIndex(geometry, -1)).toBe(-20);
    expect(pickerIndexAtOffset(geometry, 60)).toBe(3);
    expect(pickerIndexAtOffset(geometry, 50)).toBe(2.5);
    expect(pickerIndexAtOffset(geometry, -50)).toBe(-2.5);
  });

  it("reads a step of one for a step it cannot divide by", () => {
    expect(pickerOffsetOfIndex({ count: 10 }, 3)).toBe(3);
    expect(pickerOffsetOfIndex({ count: 10, step: 0 }, 3)).toBe(3);
    expect(pickerOffsetOfIndex({ count: 10, step: Number.NaN }, 3)).toBe(3);
    expect(pickerIndexAtOffset({ count: 10, step: 0 }, 7)).toBe(7);
  });

  it("reads a broken offset or index as zero", () => {
    expect(pickerIndexAtOffset({ count: 10, step: 20 }, Number.NaN)).toBe(0);
    expect(pickerOffsetOfIndex({ count: 10, step: 20 }, Number.NaN)).toBe(0);
  });
});

describe("pickerIndex", () => {
  it("takes the nearest tick, and the higher one on a tie", () => {
    expect(pickerIndex({ count: 10, position: 2.4 })).toBe(2);
    expect(pickerIndex({ count: 10, position: 2.5 })).toBe(3);
    expect(pickerIndex({ count: 10, position: 2.6 })).toBe(3);
  });

  it("clamps a position outside the data to the end it is past", () => {
    expect(pickerIndex({ count: 10, position: -4.2 })).toBe(0);
    expect(pickerIndex({ count: 10, position: 99 })).toBe(9);
    expect(pickerIndex({ count: 10, position: -0.4 })).toBe(0);
  });

  it("reads a broken position as the first tick and no ticks at all as -1", () => {
    expect(pickerIndex({ count: 10, position: Number.NaN })).toBe(0);
    expect(pickerIndex({ count: 0, position: 2 })).toBe(-1);
    expect(pickerIndex({ count: -3, position: 2 })).toBe(-1);
    expect(pickerIndex({ count: Number.NaN, position: 2 })).toBe(-1);
  });

  it("steps over ticks that cannot settle, leaning the way the position does", () => {
    expect(pickerIndex({ count: 5, position: 2.4, isDisabled: (index) => index === 2 })).toBe(3);
    expect(pickerIndex({ count: 5, position: 2.6, isDisabled: (index) => index === 3 })).toBe(2);
    expect(pickerIndex({ count: 5, position: 2, isDisabled: (index) => index === 2 })).toBe(3);
    expect(pickerIndex({ count: 5, position: 2, isDisabled: () => true })).toBe(-1);
  });

  it("wraps around the ring, both ways", () => {
    expect(pickerIndex({ count: 5, position: 4.6, wrap: true })).toBe(0);
    expect(pickerIndex({ count: 5, position: 5.2, wrap: true })).toBe(0);
    expect(pickerIndex({ count: 5, position: -0.6, wrap: true })).toBe(4);
    // The nearest enabled tick, by ring distance: 4 is 0.6 away and 1 is 1.4 away.
    expect(pickerIndex({ count: 5, position: 4.6, wrap: true, isDisabled: (index) => index === 0 })).toBe(4);
    expect(pickerIndex({ count: 5, position: -0.6, wrap: true, isDisabled: (index) => index === 4 })).toBe(0);
  });
});

describe("pickerSettle", () => {
  it("stays on the nearest tick when the gesture owes nothing", () => {
    expect(pickerSettle({ count: 10, position: 2.4 })).toEqual({ index: 2, target: 2 });
    expect(pickerSettle({ count: 10, position: 2.4, velocity: 0 })).toEqual({ index: 2, target: 2 });
  });

  it("lands on the tick a drag's remaining distance names", () => {
    expect(pickerSettle({ count: 10, position: 2, distance: 3.2 })).toEqual({ index: 5, target: 5 });
    expect(pickerSettle({ count: 10, position: 2, distance: -1.8 })).toEqual({ index: 0, target: 0 });
  });

  it("projects a coast from the release velocity", () => {
    expect(pickerSettle({ count: 200, position: 0, velocity: 100 })).toEqual({ index: 50, target: 50 });
    expect(pickerSettle({ count: 2000, position: 0, velocity: 1000, deceleration: 0.5 })).toEqual({
      index: 1,
      target: 1,
    });
  });

  it("moves at least one tick for a flick that would otherwise not leave its tick", () => {
    expect(pickerSettle({ count: 10, position: 2, distance: 0.3, velocity: 20 })).toEqual({
      index: 3,
      target: 3,
    });
    // The same drag, released with no speed, snaps back: fine positioning needs that.
    expect(pickerSettle({ count: 10, position: 2, distance: 0.3, velocity: 0 })).toEqual({
      index: 2,
      target: 2,
    });
    expect(pickerSettle({ count: 10, position: 2, distance: 0.6, velocity: 0 })).toEqual({
      index: 3,
      target: 3,
    });
    expect(pickerSettle({ count: 10, position: 2, distance: -0.3, velocity: -20 })).toEqual({
      index: 1,
      target: 1,
    });
  });

  it("reaches past the end on the input's own axis when the ticks wrap", () => {
    expect(pickerSettle({ count: 5, position: 4.6, wrap: true })).toEqual({ index: 0, target: 5 });
    expect(pickerSettle({ count: 5, position: 0.6, wrap: true, distance: -1.2 })).toEqual({
      index: 4,
      target: -1,
    });
    expect(pickerSettle({ count: 5, position: 4.6 })).toEqual({ index: 4, target: 4 });
  });

  it("steps over a tick that cannot settle, in the direction of the coast", () => {
    expect(pickerSettle({ count: 6, position: 2, distance: 1, isDisabled: (index) => index === 3 })).toEqual(
      { index: 4, target: 4 },
    );
    expect(pickerSettle({ count: 6, position: 2, distance: -1, isDisabled: (index) => index === 1 })).toEqual(
      { index: 0, target: 0 },
    );
    // The forced step has nowhere to go: the wheel stays on the tick it started on.
    expect(
      pickerSettle({ count: 4, position: 2, distance: 0.3, velocity: 20, isDisabled: (index) => index !== 2 }),
    ).toEqual({ index: 2, target: 2 });
  });

  it("answers no tick and no movement when nothing can settle", () => {
    expect(pickerSettle({ count: 4, position: 2, isDisabled: () => true })).toEqual({
      index: -1,
      target: 2,
    });
    expect(pickerSettle({ count: 0, position: 2, velocity: 100 })).toEqual({ index: -1, target: 2 });
  });

  it("takes a broken deceleration, fling velocity or position as the default", () => {
    expect(pickerSettle({ count: 2000, position: 0, velocity: 1000, deceleration: 1 })).toEqual({
      index: 499,
      target: 499,
    });
    expect(pickerSettle({ count: 2000, position: 0, velocity: 1000, deceleration: 0 })).toEqual({
      index: 499,
      target: 499,
    });
    expect(
      pickerSettle({ count: 10, position: 2, distance: 0.3, velocity: 10, flingVelocity: Number.NaN }),
    ).toEqual({ index: 3, target: 3 });
    expect(pickerSettle({ count: 10, position: Number.NaN })).toEqual({ index: 0, target: 0 });
  });
});

describe("pickerWheel", () => {
  const options = { count: 10, step: 20 };

  it("moves the position by the delta in ticks and measures the velocity", () => {
    expect(pickerWheel(at(2, 0, 1000), { delta: 40, at: 1016 }, options)).toEqual({
      position: 4,
      velocity: 125,
      at: 1016,
    });
    expect(pickerWheel(at(2, 0, 1000), { delta: -20, at: 1032 }, options)).toEqual({
      position: 1,
      velocity: -31.25,
      at: 1032,
    });
  });

  it("stops at the ends unless the ticks wrap", () => {
    expect(pickerWheel(at(9, 0, 0), { delta: 40, at: 16 }, options).position).toBe(9);
    expect(pickerWheel(at(0, 0, 0), { delta: -40, at: 16 }, options).position).toBe(0);
    expect(pickerWheel(at(9, 0, 0), { delta: 40, at: 16 }, { ...options, wrap: true }).position).toBe(11);
  });

  it("keeps the last velocity for a sample it cannot time", () => {
    const same = pickerWheel(at(2, 125, 1016), { delta: 20, at: 1016 }, options);
    expect(same).toEqual({ position: 3, velocity: 125, at: 1016 });
    const broken = pickerWheel(at(2, 125, 1016), { delta: 20, at: Number.NaN }, options);
    expect(broken).toEqual({ position: 3, velocity: 125, at: 0 });
  });

  it("stops measuring a wheel that is not moving", () => {
    expect(pickerWheel(at(2, 125, 1016), { delta: 0, at: 1032 }, options)).toEqual({
      position: 2,
      velocity: 0,
      at: 1032,
    });
    expect(pickerWheel(at(2, 125, 1016), { delta: Number.NaN, at: 1032 }, options)).toEqual({
      position: 2,
      velocity: 0,
      at: 1032,
    });
  });
});

describe("pickerRest", () => {
  const options = { count: 100 };

  it("settles once the clock is a settle window past the last sample", () => {
    expect(pickerRest(at(2, 0, 1000), 1000 + DEFAULT_SETTLE - 1, options)).toBeNull();
    expect(pickerRest(at(2, 0, 1000), 1000 + DEFAULT_SETTLE, options)).toEqual({
      index: 2,
      target: 2,
    });
  });

  it("reads a clock that went backwards as still moving", () => {
    expect(pickerRest(at(2, 0, 1000), 900, options)).toBeNull();
  });

  it("settles at once with no settle window", () => {
    expect(pickerRest(at(2, 0, 1000), 1000, { ...options, settle: 0 })).toEqual({
      index: 2,
      target: 2,
    });
    expect(pickerRest(at(2, 0, 1000), 1000, { ...options, settle: Number.NaN })).toBeNull();
  });

  it("hands the measured velocity, the ring and the policy to the settle", () => {
    expect(pickerRest(at(0, 100, 1000), 2000, { count: 200 })).toEqual({ index: 50, target: 50 });
    expect(pickerRest(at(4.6, 0, 1000), 2000, { count: 5, wrap: true })).toEqual({
      index: 0,
      target: 5,
    });
    expect(
      pickerRest(at(2, 0, 1000), 2000, { count: 4, isDisabled: () => true }),
    ).toEqual({ index: -1, target: 2 });
  });
});

describe("pickerTicks", () => {
  it("lays out the ticks each side of the centre with their offsets in ticks", () => {
    expect(pickerTicks({ count: 10, position: 2.5, radius: 2 })).toEqual({
      position: 2.5,
      ticks: [
        { index: 1, offset: -1.5 },
        { index: 2, offset: -0.5 },
        { index: 3, offset: 0.5 },
        { index: 4, offset: 1.5 },
        { index: 5, offset: 2.5 },
      ],
    });
  });

  it("drops the ticks before the first one and after the last", () => {
    expect(pickerTicks({ count: 10, position: 0.25, radius: 2 })).toEqual({
      position: 0.25,
      ticks: [
        { index: 0, offset: -0.25 },
        { index: 1, offset: 0.75 },
        { index: 2, offset: 1.75 },
      ],
    });
    expect(pickerTicks({ count: 10, position: 9, radius: 1 })).toEqual({
      position: 9,
      ticks: [
        { index: 8, offset: -1 },
        { index: 9, offset: 0 },
      ],
    });
  });

  it("wraps onto the ring and keeps the nearest copy of a tick", () => {
    expect(pickerTicks({ count: 5, position: 0.25, radius: 2, wrap: true })).toEqual({
      position: 0.25,
      ticks: [
        { index: 3, offset: -2.25 },
        { index: 4, offset: -1.25 },
        { index: 0, offset: -0.25 },
        { index: 1, offset: 0.75 },
        { index: 2, offset: 1.75 },
      ],
    });
    // Three ticks and a radius of two: the ring is smaller than the window, so each
    // tick appears once, at the copy nearest the centre.
    expect(pickerTicks({ count: 3, position: 2, radius: 2, wrap: true })).toEqual({
      position: 2,
      ticks: [
        { index: 1, offset: -1 },
        { index: 2, offset: 0 },
        { index: 0, offset: 1 },
      ],
    });
  });

  it("takes the radius from the viewport when it is not given", () => {
    const ticks = pickerTicks({ count: 20, position: 10, viewport: 200, step: 40 });
    // Half of 200 is five ticks, plus the overscan tick.
    expect(ticks.ticks.map((tick) => tick.index)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(ticks.ticks[0]?.offset).toBe(-4);
    expect(ticks.ticks[8]?.offset).toBe(4);
  });

  it("draws the default radius, and one tick for a radius of none", () => {
    expect(pickerTicks({ count: 20, position: 10 }).ticks).toHaveLength(DEFAULT_TICKS * 2 + 1);
    expect(pickerTicks({ count: 20, position: 10, radius: 0 }).ticks).toEqual([
      { index: 10, offset: 0 },
    ]);
    expect(pickerTicks({ count: 20, position: 10, radius: Number.NaN }).ticks).toHaveLength(
      DEFAULT_TICKS * 2 + 1,
    );
  });

  it("answers no ticks for no data", () => {
    expect(pickerTicks({ count: 0, position: 2 })).toEqual({ position: 2, ticks: [] });
    expect(pickerTicks({ count: 5, position: Number.NaN, radius: 1 }).position).toBe(0);
  });
});

describe("the defaults", () => {
  it("names the numbers a host may have to match", () => {
    expect(DEFAULT_TICKS).toBe(3);
    expect(DEFAULT_SETTLE).toBe(120);
    expect(DEFAULT_DECELERATION).toBe(0.998);
    expect(DEFAULT_FLING_VELOCITY).toBe(8);
  });
});
