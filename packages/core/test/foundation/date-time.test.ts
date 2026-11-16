import { describe, expect, it } from "vite-plus/test";
import type { DayKey } from "../../src/foundation/date/day";
import { shiftDays } from "../../src/foundation/date/day";
import {
  durationParts,
  formatDuration,
} from "../../src/foundation/date/duration";
import {
  englishRelative,
  formatRelativeDay,
  relativeStep,
} from "../../src/foundation/date/relative";
import {
  addDaysKeepingWallClock,
  dayBoundsIn,
  dayDifferenceIn,
  dayKeyIn,
} from "../../src/foundation/date/zone";

const date = (year: number, month: number, day: number): DayKey => ({ year, month, day });
const at = (year: number, month: number, day: number, hour = 0, minute = 0): number =>
  Date.UTC(year, month - 1, day, hour, minute);

const HOUR = 3_600_000;

describe("relative days", () => {
  it("calls the reference day today", () => {
    expect(relativeStep(date(2024, 3, 10), date(2024, 3, 10))).toEqual({
      days: 0,
      value: 0,
      unit: "day",
      direction: 0,
    });
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 10))).toBe("today");
  });

  it("spells out a single day in either direction", () => {
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 9))).toBe("yesterday");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 11))).toBe("tomorrow");
  });

  it("counts days under a week", () => {
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 7))).toBe("3 days ago");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 13))).toBe("in 3 days");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 4))).toBe("6 days ago");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 16))).toBe("in 6 days");
  });

  it("floors the ladder: a unit appears only once a whole one has passed", () => {
    expect(relativeStep(date(2024, 3, 10), date(2024, 3, 3))).toMatchObject({
      unit: "week",
      value: -1,
    });
    expect(relativeStep(date(2024, 3, 10), date(2024, 3, 2))).toMatchObject({
      unit: "week",
      value: -1,
    });
    expect(relativeStep(date(2024, 3, 10), date(2024, 2, 29))).toMatchObject({
      unit: "week",
      value: -1,
    });
    expect(relativeStep(date(2024, 3, 10), date(2024, 2, 25))).toMatchObject({
      unit: "week",
      value: -2,
    });
    expect(relativeStep(date(2024, 3, 31), date(2024, 3, 2))).toMatchObject({
      unit: "week",
      value: -4,
    });
  });

  it("crosses into months and years at their boundaries", () => {
    // 30 days is a month, 29 days is still four weeks.
    expect(relativeStep(date(2024, 3, 31), date(2024, 3, 2))).toMatchObject({ unit: "week" });
    expect(relativeStep(date(2024, 3, 31), date(2024, 3, 1))).toMatchObject({
      unit: "month",
      value: -1,
    });
    // Calendar months, not a mean month: 61 days is two months because the month
    // has rolled over twice, and a span one day short of a month is not a month.
    expect(relativeStep(date(2024, 3, 31), date(2024, 1, 30))).toMatchObject({
      unit: "month",
      value: -2,
    });
    expect(relativeStep(date(2024, 3, 31), date(2024, 1, 31))).toMatchObject({
      unit: "month",
      value: -2,
    });
    expect(relativeStep(date(2024, 3, 30), date(2024, 1, 31))).toMatchObject({
      unit: "month",
      value: -1,
    });
    // 364 days is eleven months; 365 is a year, by the ladder's boundary.
    expect(relativeStep(date(2025, 1, 1), date(2024, 1, 3))).toMatchObject({
      unit: "month",
      value: -11,
    });
    expect(relativeStep(date(2025, 1, 1), date(2024, 1, 2))).toMatchObject({
      unit: "year",
      value: -1,
    });
    expect(relativeStep(date(2025, 1, 1), date(2024, 1, 1))).toMatchObject({
      unit: "year",
      value: -1,
    });
    expect(relativeStep(date(2027, 1, 2), date(2024, 1, 1))).toMatchObject({
      unit: "year",
      value: -3,
    });
  });

  it("spells every unit's singular and plural", () => {
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 3))).toBe("1 week ago");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 2, 25))).toBe("2 weeks ago");
    expect(formatRelativeDay(date(2024, 3, 31), date(2024, 3, 1))).toBe("1 month ago");
    expect(formatRelativeDay(date(2024, 3, 31), date(2024, 1, 30))).toBe("2 months ago");
    expect(formatRelativeDay(date(2025, 1, 1), date(2024, 1, 1))).toBe("1 year ago");
    expect(formatRelativeDay(date(2124, 1, 1), date(2024, 1, 1))).toBe("100 years ago");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 17))).toBe("in 1 week");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 5, 10))).toBe("in 2 months");
  });

  it("reads the arguments the way the sentence does", () => {
    const step = relativeStep(date(2024, 3, 10), date(2024, 3, 7));
    expect(step.days).toBe(-3);
    expect(step.value).toBe(-3);
    expect(step.direction).toBe(-1);
    expect(formatRelativeDay(date(2024, 3, 7), date(2024, 3, 10))).toBe("in 3 days");
    expect(englishRelative(step)).toBe("3 days ago");
  });

  it("counts calendar days, not milliseconds", () => {
    expect(relativeStep(date(2024, 2, 28), date(2024, 3, 1)).days).toBe(2);
    expect(relativeStep(date(2024, 12, 30), date(2025, 1, 2)).days).toBe(3);
    expect(formatRelativeDay(date(2024, 2, 29), date(2024, 3, 1))).toBe("tomorrow");
  });

  it("formats through a caller's own catalogue", () => {
    const label = (step: ReturnType<typeof relativeStep>): string =>
      String(step.value) + " " + step.unit;
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 7), label)).toBe("-3 day");
    expect(formatRelativeDay(date(2024, 3, 10), date(2024, 3, 10), label)).toBe("0 day");
  });

  it("answers the same on the second call", () => {
    const from = date(2024, 3, 10);
    const to = date(2024, 3, 7);
    expect(formatRelativeDay(from, to)).toBe(formatRelativeDay(from, to));
    expect(relativeStep(from, to)).toEqual(relativeStep(from, to));
  });

  it("handles the hundred-year distance without overflowing a unit", () => {
    const step = relativeStep(date(2124, 1, 1), date(2024, 1, 1));
    expect(step.unit).toBe("year");
    expect(step.value).toBe(-100);
    expect(formatRelativeDay(date(2124, 1, 1), date(2024, 1, 1))).toBe("100 years ago");
  });
});

describe("duration formatting", () => {
  it("reads 740 seconds as minutes and seconds", () => {
    expect(formatDuration(740_000)).toBe("12m 20s");
    expect(formatDuration(740_000, { style: "long" })).toBe("12 minutes 20 seconds");
  });

  it("formats nothing as zero rather than as empty", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(0, { style: "long" })).toBe("0 seconds");
    expect(formatDuration(999)).toBe("0s");
    expect(formatDuration(-0.4)).toBe("0s");
    expect(formatDuration(Number.NaN)).toBe("0s");
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("0s");
  });

  it("spells a single unit without a plural", () => {
    expect(formatDuration(1_000)).toBe("1s");
    expect(formatDuration(60_000)).toBe("1m");
    expect(formatDuration(3_600_000)).toBe("1h");
    expect(formatDuration(86_400_000)).toBe("1d");
    expect(formatDuration(60_000, { style: "long" })).toBe("1 minute");
    expect(formatDuration(3_600_000, { style: "long" })).toBe("1 hour");
    expect(formatDuration(86_400_000, { style: "long" })).toBe("1 day");
  });

  it("drops zero units from the end and never from the middle", () => {
    expect(formatDuration(3_600_000, { units: 4 })).toBe("1h");
    expect(formatDuration(100_000)).toBe("1m 40s");
    expect(formatDuration(61_000, { style: "long" })).toBe("1 minute 1 second");
    expect(formatDuration(3_661_000, { units: 4 })).toBe("1h 1m 1s");
    expect(formatDuration(90_061_000)).toBe("1d 1h");
    expect(formatDuration(90_061_000, { units: 4 })).toBe("1d 1h 1m 1s");
  });

  it("takes the unit count as a maximum, clamped", () => {
    expect(formatDuration(3_661_000)).toBe("1h 1m");
    expect(formatDuration(3_661_000, { units: 1 })).toBe("1h");
    expect(formatDuration(3_661_000, { units: 3 })).toBe("1h 1m 1s");
    expect(formatDuration(3_661_000, { units: 0 })).toBe("1h");
    expect(formatDuration(3_661_000, { units: 5 })).toBe("1h 1m 1s");
    expect(formatDuration(3_661_000, { units: 1.9 })).toBe("1h");
    expect(formatDuration(3_661_000, { units: Number.NaN })).toBe("1h 1m");
  });

  it("truncates by default and rounds up when a countdown asks", () => {
    expect(formatDuration(59_900)).toBe("59s");
    expect(formatDuration(59_900, { rounding: "up" })).toBe("1m");
    expect(formatDuration(0.4, { rounding: "up" })).toBe("1s");
    expect(formatDuration(60_000, { rounding: "up" })).toBe("1m");
    expect(durationParts(59_900, { rounding: "up" })).toMatchObject({
      minutes: 1,
      seconds: 0,
    });
  });

  it("keeps one sign at the front", () => {
    expect(formatDuration(-90_000)).toBe("-1m 30s");
    expect(formatDuration(-740_000, { style: "long" })).toBe("-12 minutes 20 seconds");
    expect(durationParts(-90_000)).toEqual({
      sign: -1,
      days: 0,
      hours: 0,
      minutes: 1,
      seconds: 30,
    });
  });

  it("breaks a duration into its parts", () => {
    expect(durationParts(90_061_000)).toEqual({
      sign: 1,
      days: 1,
      hours: 1,
      minutes: 1,
      seconds: 1,
    });
    expect(durationParts(90_061_500).seconds).toBe(1);
    expect(durationParts(0)).toEqual({ sign: 0, days: 0, hours: 0, minutes: 0, seconds: 0 });
    expect(durationParts(Number.NaN).sign).toBe(0);
  });

  it("keeps the largest unit when a long duration has more", () => {
    expect(formatDuration(400 * 86_400_000, { units: 2 })).toBe("400d");
    expect(formatDuration(400 * 86_400_000 + 5 * 3_600_000)).toBe("400d 5h");
  });
});

describe("zone-aware days", () => {
  const NEW_YORK = "America/New_York";
  const HOUR_MS = HOUR;

  it("answers which day it is in a zone", () => {
    // 23:30 in Los Angeles is already tomorrow in Berlin, and the instant alone
    // cannot say which day a cell is.
    expect(dayKeyIn(at(2024, 3, 10, 2, 30), NEW_YORK)).toEqual(date(2024, 3, 9));
    expect(dayKeyIn(at(2024, 3, 10, 7, 30), NEW_YORK)).toEqual(date(2024, 3, 10));
    expect(dayKeyIn(at(2024, 1, 1, 0, 30), "Asia/Tokyo")).toEqual(date(2024, 1, 1));
    expect(dayKeyIn(at(2024, 1, 1, 0, 30), "America/Los_Angeles")).toEqual(date(2023, 12, 31));
  });

  it("measures a day by the clock, not by 86,400,000", () => {
    const spring = dayBoundsIn(date(2024, 3, 10), NEW_YORK);
    expect(spring.lengthMs).toBe(23 * HOUR_MS);
    expect(dayKeyIn(spring.start, NEW_YORK)).toEqual(date(2024, 3, 10));
    expect(dayKeyIn(spring.end, NEW_YORK)).toEqual(date(2024, 3, 11));
    expect(spring.end - spring.start).toBe(spring.lengthMs);

    const fall = dayBoundsIn(date(2024, 11, 3), NEW_YORK);
    expect(fall.lengthMs).toBe(25 * HOUR_MS);

    const ordinary = dayBoundsIn(date(2024, 3, 12), NEW_YORK);
    expect(ordinary.lengthMs).toBe(24 * HOUR_MS);
    expect(dayBoundsIn(date(1970, 1, 1), "UTC")).toEqual({
      start: 0,
      end: 86_400_000,
      lengthMs: 86_400_000,
    });
    expect(dayBoundsIn(date(2024, 1, 1), "UTC").start).toBe(at(2024, 1, 1));
  });

  it("reports a half-hour transition as half an hour", () => {
    // Lord Howe Island moves its clocks by thirty minutes, so a hardcoded 23
    // would misreport it.
    expect(dayBoundsIn(date(2024, 10, 6), "Australia/Lord_Howe").lengthMs).toBe(23.5 * HOUR_MS);
  });

  it("adds a day at the same wall clock across a spring forward", () => {
    const morning = at(2024, 3, 9, 14); // 09:00 EST
    const next = addDaysKeepingWallClock(morning, 1, NEW_YORK);
    expect(next).toBe(at(2024, 3, 10, 13)); // 09:00 EDT
    expect(next - morning).toBe(23 * HOUR_MS);
    // What the naive epoch addition lands on: 10:00 local, which is the bug.
    const naive = new Intl.DateTimeFormat("en-US", {
      timeZone: NEW_YORK,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(morning + 86_400_000));
    expect(naive).toBe("10:00");
    expect(dayDifferenceIn(morning, next, NEW_YORK)).toBe(1);
  });

  it("adds a day at the same wall clock across a fall back", () => {
    const morning = at(2024, 11, 2, 13); // 09:00 EDT
    const next = addDaysKeepingWallClock(morning, 1, NEW_YORK);
    expect(next).toBe(at(2024, 11, 3, 14)); // 09:00 EST
    expect(next - morning).toBe(25 * HOUR_MS);
  });

  it("keeps a series on its wall clock for a whole week of transitions", () => {
    let instant = at(2024, 3, 8, 14);
    const days: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      days.push(
        String(dayKeyIn(instant, NEW_YORK).year) +
          "-" +
          String(dayKeyIn(instant, NEW_YORK).month) +
          "-" +
          String(dayKeyIn(instant, NEW_YORK).day),
      );
      instant = addDaysKeepingWallClock(instant, 1, NEW_YORK);
    }
    expect(days).toEqual(["2024-3-8", "2024-3-9", "2024-3-10", "2024-3-11"]);
    expect(instant).toBe(at(2024, 3, 12, 13));
  });

  it("moves a wall clock that does not exist forward, as the package policy says", () => {
    // 02:30 on the day the clocks jump does not exist; the day before it is a
    // real 02:30 EST, and the package resolves the gap by shifting forward.
    const before = at(2024, 3, 11, 6, 30); // 02:30 EDT on the 11th
    const moved = addDaysKeepingWallClock(before, -1, NEW_YORK);
    expect(moved).toBe(at(2024, 3, 10, 7, 30)); // 03:30 EDT
  });

  it("resolves an ambiguous wall clock to the earlier instant", () => {
    // 01:30 happens twice on the 3rd of November; the earlier one is EDT.
    const after = at(2024, 11, 4, 6, 30); // 01:30 EST on the 4th
    const moved = addDaysKeepingWallClock(after, -1, NEW_YORK);
    expect(moved).toBe(at(2024, 11, 3, 5, 30)); // 01:30 EDT
  });

  it("moves by zero and by negative days without drifting", () => {
    const instant = at(2024, 3, 10, 12);
    expect(addDaysKeepingWallClock(instant, 0, NEW_YORK)).toBe(instant);
    // 08:00 EDT on the 10th is 08:00 EST on the 9th, an hour later in the epoch.
    expect(addDaysKeepingWallClock(instant, -1, NEW_YORK)).toBe(at(2024, 3, 9, 13));
    expect(addDaysKeepingWallClock(instant, 1.9, NEW_YORK)).toBe(addDaysKeepingWallClock(instant, 1, NEW_YORK));
    expect(addDaysKeepingWallClock(instant, Number.NaN, NEW_YORK)).toBe(instant);
  });

  it("counts whole days between instants in a zone", () => {
    // 23:00 to 08:00 the next day is one calendar day, eight hours apart.
    const late = at(2024, 3, 10, 4); // 23:00 EST on the 9th
    const early = at(2024, 3, 10, 12); // 08:00 EDT on the 10th
    expect(dayDifferenceIn(late, early, NEW_YORK)).toBe(1);
    expect(dayDifferenceIn(early, late, NEW_YORK)).toBe(-1);
    expect(dayDifferenceIn(late, late, NEW_YORK)).toBe(0);
    expect(dayDifferenceIn(at(2024, 3, 10, 12), at(2024, 3, 10, 17), NEW_YORK)).toBe(0);
  });

  it("passes the package's errors through rather than inventing a zone", () => {
    expect(() => dayKeyIn(Number.NaN, NEW_YORK)).toThrow(RangeError);
    expect(() => dayKeyIn(0, "Mars/Olympus")).toThrow(RangeError);
    expect(() => dayBoundsIn(date(2024, 2, 30), "UTC")).toThrow(RangeError);
    expect(() => addDaysKeepingWallClock(Number.NaN, 1, "UTC")).toThrow(RangeError);
    expect(() => addDaysKeepingWallClock(0, 1, "Mars/Olympus")).toThrow(RangeError);
  });

  it("agrees with the civil arithmetic when no zone changes anything", () => {
    const day = date(2024, 3, 10);
    expect(dayKeyIn(dayBoundsIn(day, "UTC").start, "UTC")).toEqual(day);
    expect(dayBoundsIn(shiftDays(day, 1), "UTC").start - dayBoundsIn(day, "UTC").start).toBe(
      86_400_000,
    );
  });
});