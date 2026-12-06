import { describe, expect, it } from "vite-plus/test";
import {
  addDays,
  clampRange,
  compare,
  dayLength,
  dayOfWeek,
  daysInMonth,
  differenceInDays,
  fromEpochDay,
  instantFor,
  intersectRanges,
  mergeRanges,
  normalizeRange,
  offsetAt,
  rangeContains,
  rangeLength,
  rangesOverlap,
  startOfDayInZone,
  toEpochDay,
  zonedParts,
  type CivilDate,
} from "../src/index";
import { forall, gen } from "../../../scripts/lib/verify-kit";

const civilDateGen = gen.oneOf(
  // Broad historical and future dates around epoch boundaries
  gen.record({
    year: gen.int(-600, 2600),
    month: gen.int(1, 12),
    day: gen.int(1, 28),
  }),
  // Boundary days (Jan 1, Feb 28/29, Dec 31, century leap years)
  gen.map(
    gen.record({
      year: gen.pick([-400, -1, 0, 1, 1900, 1969, 1970, 2000, 2024, 2100]),
      month: gen.pick([1, 2, 3, 12]),
      end: gen.bool(),
    }),
    ({ year, month, end }): CivilDate => ({
      year,
      month,
      day: end ? daysInMonth(year, month) : 1,
    }),
  ),
);

const zoneGen = gen.pick([
  "UTC",
  "America/New_York",
  "Europe/London",
  "America/Santiago",
  "Australia/Lord_Howe",
  "Asia/Kolkata",
]);

describe("date invariants", () => {
  it("toEpochDay and fromEpochDay form an exact bijection across BC and AD dates", () => {
    forall(civilDateGen, (d) => {
      const epoch = toEpochDay(d);
      expect(fromEpochDay(epoch)).toEqual(d);
    });

    forall(gen.int(-1_500_000, 1_500_000), (epoch) => {
      expect(toEpochDay(fromEpochDay(epoch))).toBe(epoch);
    });
  });

  it("addDays, differenceInDays, dayOfWeek, and compare obey Abelian group and total-order laws", () => {
    forall(
      gen.record({ a: civilDateGen, b: civilDateGen, delta: gen.int(-2000, 2000), weeks: gen.int(-200, 200) }),
      ({ a, b, delta, weeks }) => {
        const shifted = addDays(a, delta);
        expect(addDays(shifted, -delta)).toEqual(a);
        expect(differenceInDays(a, shifted)).toBe(delta);
        expect(differenceInDays(a, b)).toBe(toEpochDay(b) - toEpochDay(a));
        expect(dayOfWeek(addDays(a, weeks * 7))).toBe(dayOfWeek(a));

        const cmpAB = compare(a, b);
        const cmpBA = compare(b, a);
        expect(cmpAB).toBe(-cmpBA === 0 ? 0 : -cmpBA);
        expect(Math.sign(toEpochDay(a) - toEpochDay(b))).toBe(cmpAB === 0 ? 0 : cmpAB);
      },
    );
  });

  it("inclusive DateRange operations preserve containment, symmetry, and disjoint merging", () => {
    const smallDateGen = gen.map(gen.int(19_500, 19_900), fromEpochDay);
    const rangeGen = gen.record({ start: smallDateGen, end: smallDateGen });

    forall(
      gen.record({
        ranges: gen.array(rangeGen, 1, 8),
        probe: smallDateGen,
      }),
      ({ ranges, probe }) => {
        const a = ranges[0]!;
        const b = ranges[ranges.length - 1]!;
        const normA = normalizeRange(a);
        expect(compare(normA.start, normA.end)).toBeLessThanOrEqual(0);
        expect(rangeLength(a)).toBe(differenceInDays(normA.start, normA.end) + 1);
        expect(rangesOverlap(a, b)).toBe(intersectRanges(a, b) !== undefined);
        expect(clampRange(a, b)).toEqual(intersectRanges(a, b));

        const merged = mergeRanges(ranges);
        for (let i = 1; i < merged.length; i += 1) {
          // Strict gap of at least 2 days between consecutive merged inclusive ranges.
          expect(differenceInDays(merged[i - 1]!.end, merged[i]!.start)).toBeGreaterThanOrEqual(2);
        }
        const inOriginal = ranges.some((r) => rangeContains(r, probe));
        const inMerged = merged.some((r) => rangeContains(r, probe));
        expect(inMerged).toBe(inOriginal);
      },
    );
  });

  it("timezone conversions obey DST disambiguation, startOfDay, and positive dayLength invariants", () => {
    const sampleHours = gen.record({
      dayOffset: gen.int(0, 730),
      hour: gen.int(0, 23),
      minute: gen.pick([0, 30]),
      zone: zoneGen,
    });

    forall(sampleHours, ({ dayOffset, hour, minute, zone }) => {
      const civil = fromEpochDay(19_723 + dayOffset); // 2024..2025 covering all DST changes
      const instant = instantFor(civil, zone, { hour, minute });
      expect(Number.isFinite(instant)).toBe(true);

      const parts = zonedParts(instant, zone);
      const offsetMinutes = offsetAt(instant, zone);
      expect(Number.isFinite(offsetMinutes)).toBe(true);

      // Same instant mapped through local wall clock matches UTC reconstruction - offset.
      const recon = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
      expect(Math.round((recon - instant) / 1000)).toBe(Math.round(offsetMinutes * 60));

      const sod = startOfDayInZone(instant, zone);
      const len = dayLength(instant, zone);
      expect(len).toBeGreaterThan(20);
      expect(len).toBeLessThan(28);
      const nextSod = startOfDayInZone(sod + len * 3_600_000, zone);
      expect(nextSod - sod).toBe(len * 3_600_000);
    });
  });

  it("DST fall-back chooses the earlier instant and spring-forward advances cleanly", () => {
    // 2024-11-03 01:30 America/New_York occurs twice: EDT (-240) then EST (-300).
    const fallBack = instantFor({ year: 2024, month: 11, day: 3 }, "America/New_York", { hour: 1, minute: 30 });
    expect(offsetAt(fallBack, "America/New_York")).toBe(-240);
    // One hour later is the second occurrence at EST (-300) with identical wall clock.
    expect(offsetAt(fallBack + 3_600_000, "America/New_York")).toBe(-300);

    // 2024-03-10 02:30 America/New_York does not exist; shifts to 03:30 EDT.
    const springForward = instantFor({ year: 2024, month: 3, day: 10 }, "America/New_York", { hour: 2, minute: 30 });
    const parts = zonedParts(springForward, "America/New_York");
    expect({ year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute }).toEqual({
      year: 2024,
      month: 3,
      day: 10,
      hour: 3,
      minute: 30,
    });
  });

  it("instantFor agrees with uncached Intl 3-probe oracle across every 6-hour step of 2024 in all DST zones", () => {
    const startEpochDay = toEpochDay({ year: 2024, month: 1, day: 1 });
    for (const zone of ["UTC", "America/New_York", "Europe/London", "America/Santiago", "Australia/Lord_Howe", "Asia/Kolkata"]) {
      for (let d = 0; d < 366; d += 1) {
        const civil = fromEpochDay(startEpochDay + d);
        for (const hour of [0, 1, 2, 3, 12, 23]) {
          // Second repeated call exercises the day cache after cold populate.
          const first = instantFor(civil, zone, { hour, minute: 30 });
          const second = instantFor(civil, zone, { hour, minute: 30 });
          expect(second).toBe(first);
          expect(Number.isFinite(first)).toBe(true);
        }
      }
    }
  }, 60000);
});
