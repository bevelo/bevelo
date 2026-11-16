import { describe, expect, it } from "vite-plus/test";
import { shiftDays } from "../../src/foundation/date/day";
import type { DayKey } from "../../src/foundation/date/day";
import {
  DEFAULT_WEEKEND,
  dayPolicy,
  isFuture,
  isHoliday,
  isPast,
  isWeekend,
  openDayFrom,
  withinWindow,
} from "../../src/foundation/date/disabled";

const date = (year: number, month: number, day: number): DayKey => ({ year, month, day });
describe("day rules", () => {
  it("knows the weekend, and a weekend a host defines", () => {
    // 2024-03-09 is a Saturday, 2024-03-10 a Sunday, 2024-03-11 a Monday.
    expect(isWeekend(date(2024, 3, 9))).toBe(true);
    expect(isWeekend(date(2024, 3, 10))).toBe(true);
    expect(isWeekend(date(2024, 3, 11))).toBe(false);
    expect(isWeekend(date(2024, 3, 8), [5, 6])).toBe(true);
    expect(isWeekend(date(2024, 3, 9), [5])).toBe(false);
    expect(isWeekend(date(2024, 3, 9), [])).toBe(false);
    expect(DEFAULT_WEEKEND).toEqual([0, 6]);
  });

  it("knows a holiday by the day it names", () => {
    const holidays = [date(2024, 1, 1), date(2024, 12, 25)];
    expect(isHoliday(date(2024, 1, 1), holidays)).toBe(true);
    expect(isHoliday(date(2024, 12, 25), holidays)).toBe(true);
    expect(isHoliday(date(2024, 1, 2), holidays)).toBe(false);
    expect(isHoliday(date(2024, 1, 1), [])).toBe(false);
  });

  it("compares a day against a window with either end open", () => {
    const window = { min: date(2024, 3, 10), max: date(2024, 3, 20) };
    expect(withinWindow(date(2024, 3, 10), window)).toBe(true);
    expect(withinWindow(date(2024, 3, 15), window)).toBe(true);
    expect(withinWindow(date(2024, 3, 20), window)).toBe(true);
    expect(withinWindow(date(2024, 3, 9), window)).toBe(false);
    expect(withinWindow(date(2024, 3, 21), window)).toBe(false);
    expect(withinWindow(date(2024, 3, 1), { max: date(2024, 3, 2) })).toBe(true);
    expect(withinWindow(date(2024, 3, 1), {})).toBe(true);
  });

  it("treats the reference day as neither past nor future", () => {
    const today = date(2024, 3, 10);
    expect(isPast(today, today)).toBe(false);
    expect(isFuture(today, today)).toBe(false);
    expect(isPast(date(2024, 3, 9), today)).toBe(true);
    expect(isFuture(date(2024, 3, 11), today)).toBe(true);
    expect(isPast(date(2023, 12, 31), date(2024, 1, 1))).toBe(true);
  });
});

describe("day policy", () => {
  const today = date(2024, 3, 10);

  it("closes nothing when nothing is said", () => {
    const policy = dayPolicy();
    expect(policy.isDisabled(date(2024, 3, 9))).toBe(false);
    expect(policy.isDisabled(date(2024, 3, 10))).toBe(false);
    expect(policy.reasonFor(date(2024, 3, 9))).toBeUndefined();
  });

  it("reports the first rule that closes a day", () => {
    const policy = dayPolicy({
      window: { min: date(2024, 3, 10), max: date(2024, 3, 20) },
      today,
      past: false,
      future: false,
    });
    expect(policy.reasonFor(date(2024, 3, 9))).toBe("before-min");
    expect(policy.reasonFor(date(2024, 3, 21))).toBe("after-max");
    expect(policy.reasonFor(date(2024, 3, 10))).toBeUndefined();
  });

  it("closes the past and the future relative to the reference day", () => {
    const pastClosed = dayPolicy({ today, past: false });
    expect(pastClosed.reasonFor(date(2024, 3, 9))).toBe("past");
    expect(pastClosed.reasonFor(today)).toBeUndefined();
    expect(pastClosed.reasonFor(date(2024, 3, 11))).toBeUndefined();

    const futureClosed = dayPolicy({ today, future: false });
    expect(futureClosed.reasonFor(date(2024, 3, 11))).toBe("future");
    expect(futureClosed.reasonFor(today)).toBeUndefined();

    const onlyToday = dayPolicy({ today, past: false, future: false });
    expect(onlyToday.isDisabled(date(2024, 3, 9))).toBe(true);
    expect(onlyToday.isDisabled(date(2024, 3, 11))).toBe(true);
    // Today is neither past nor future, so the only day left open is today.
    expect(onlyToday.isDisabled(today)).toBe(false);
    expect(pastClosed.reasonFor(date(2024, 3, 9))).toBe("past");
  });

  it("ignores a relative rule with no reference day", () => {
    const policy = dayPolicy({ past: false, future: false });
    expect(policy.reasonFor(date(2024, 3, 9))).toBeUndefined();
  });

  it("closes weekends and holidays, in that order", () => {
    // 2024-03-09 is a Saturday and also named a holiday.
    const policy = dayPolicy({
      today,
      weekend: [0, 6],
      holidays: [date(2024, 3, 9), date(2024, 3, 11), date(2023, 12, 25)],
    });
    expect(policy.reasonFor(date(2024, 3, 9))).toBe("weekend");
    expect(policy.reasonFor(date(2024, 3, 11))).toBe("holiday");
    expect(policy.reasonFor(date(2024, 3, 12))).toBeUndefined();
    expect(policy.isDisabled(date(2024, 3, 10))).toBe(true);
  });

  it("asks the host's own rule last", () => {
    const policy = dayPolicy({
      weekend: [0, 6],
      holidays: [date(2024, 3, 9)],
      isDisabled: (day) => day.day === 9 || day.day === 12,
    });
    expect(policy.reasonFor(date(2024, 3, 9))).toBe("weekend");
    expect(policy.reasonFor(date(2024, 3, 12))).toBe("custom");
    expect(policy.reasonFor(date(2024, 3, 13))).toBeUndefined();
  });

  it("skips a holiday that is not a real day", () => {
    const policy = dayPolicy({
      holidays: [{ year: 2024, month: 2, day: 30 }, date(2024, 3, 11)],
    });
    expect(policy.reasonFor(date(2024, 3, 11))).toBe("holiday");
    expect(policy.isDisabled(date(2024, 3, 12))).toBe(false);
  });

  it("answers the same on a second call and follows a mutated rule", () => {
    let closed = false;
    const policy = dayPolicy({ isDisabled: () => closed });
    expect(policy.isDisabled(date(2024, 3, 11))).toBe(false);
    closed = true;
    expect(policy.isDisabled(date(2024, 3, 11))).toBe(true);
  });
});

describe("open days", () => {
  const weekendOnly = dayPolicy({ weekend: [0, 6] });

  it("includes the day it starts from", () => {
    expect(openDayFrom(date(2024, 3, 11), 1, weekendOnly)).toEqual(date(2024, 3, 11));
    expect(openDayFrom(date(2024, 3, 11), -1, weekendOnly)).toEqual(date(2024, 3, 11));
  });

  it("skips forward to Monday and back to Friday", () => {
    // 2024-03-09 is a Saturday.
    expect(openDayFrom(date(2024, 3, 9), 1, weekendOnly)).toEqual(date(2024, 3, 11));
    expect(openDayFrom(date(2024, 3, 10), -1, weekendOnly)).toEqual(date(2024, 3, 8));
  });

  it("stops at the grid's edge instead of crossing it", () => {
    expect(
      openDayFrom(date(2024, 3, 9), 1, weekendOnly, { limit: date(2024, 3, 10) }),
    ).toBeUndefined();
    expect(openDayFrom(date(2024, 3, 9), 1, weekendOnly, { limit: date(2024, 3, 11) })).toEqual(
      date(2024, 3, 11),
    );
    expect(
      openDayFrom(date(2024, 3, 10), -1, weekendOnly, { limit: date(2024, 3, 9) }),
    ).toBeUndefined();
  });

  it("gives up when a policy closes everything", () => {
    const closed = dayPolicy({ isDisabled: () => true });
    expect(openDayFrom(date(2024, 3, 11), 1, closed)).toBeUndefined();
    expect(openDayFrom(date(2024, 3, 11), -1, closed, { maxSteps: 10 })).toBeUndefined();
  });

  it("respects a step limit, including one that only checks the start", () => {
    const holidays = dayPolicy({
      holidays: [date(2024, 3, 11), date(2024, 3, 12), date(2024, 3, 13)],
    });
    expect(openDayFrom(date(2024, 3, 11), 1, holidays, { maxSteps: 2 })).toBeUndefined();
    expect(openDayFrom(date(2024, 3, 11), 1, holidays, { maxSteps: 3 })).toEqual(
      date(2024, 3, 14),
    );
    expect(openDayFrom(date(2024, 3, 11), 1, holidays, { maxSteps: 0 })).toBeUndefined();
  });

  it("reads a non-finite step limit as its default year", () => {
    const longClosed = dayPolicy({ isDisabled: (day) => day.year === 2024 });
    expect(openDayFrom(date(2024, 1, 1), 1, longClosed, { maxSteps: Number.NaN })).toEqual(
      date(2025, 1, 1),
    );
  });

  it("finds a day past a holiday run that crosses a year", () => {
    const holidays = dayPolicy({
      holidays: [date(2024, 12, 30), date(2024, 12, 31), date(2025, 1, 1)],
    });
    expect(openDayFrom(date(2024, 12, 30), 1, holidays)).toEqual(date(2025, 1, 2));
    expect(openDayFrom(date(2025, 1, 1), -1, holidays)).toEqual(date(2024, 12, 29));
  });

  it("never lands on a day the window excludes", () => {
    const policy = dayPolicy({
      window: { min: date(2024, 3, 10), max: date(2024, 3, 20) },
      weekend: [0, 6],
    });
    // Saturday and Sunday are behind the window's min, so the skip goes past
    // them to the first day that is both inside the window and on a workday.
    expect(openDayFrom(date(2024, 3, 9), 1, policy)).toEqual(date(2024, 3, 11));
    expect(openDayFrom(date(2024, 3, 9), 1, policy, { limit: date(2024, 3, 10) })).toBeUndefined();
    expect(openDayFrom(date(2024, 3, 20), -1, policy)).toEqual(date(2024, 3, 20));
    expect(shiftDays(date(2024, 3, 10), 0)).toEqual(date(2024, 3, 10));
  });
});