import { describe, expect, it } from "vite-plus/test";
import type { CivilDate } from "../src/index";
import { isValidDate } from "../src/index";
import {
  civilInZone,
  dayLength,
  formatInZone,
  instantFor,
  offsetAt,
  startOfDay,
  zoneIds,
  zonedParts,
} from "../src/timezone";

// The zone and the instant are always arguments, so nothing here depends on the
// host zone or the host clock: the same assertions hold on a laptop in Singapore
// and in CI.
const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });
const at = (iso: string): number => Date.parse(iso);
const iso = (instant: number): string => new Date(instant).toISOString();

describe("offsetAt", () => {
  it("reads a fixed-offset zone", () => {
    // Kolkata is UTC+05:30 with no DST, ever.
    expect(offsetAt(at("2024-01-15T12:00:00Z"), "Asia/Kolkata")).toBe(330);
    expect(offsetAt(at("2024-06-15T12:00:00Z"), "Asia/Kolkata")).toBe(330);
    expect(offsetAt(at("2024-06-15T12:00:00Z"), "Asia/Singapore")).toBe(480);
    expect(offsetAt(at("2024-06-15T12:00:00Z"), "UTC")).toBe(0);
  });

  it("reads quarter-hour, half-hour and negative half-hour zones", () => {
    // Nepal is UTC+05:45: the case an offset-in-hours API cannot express.
    expect(offsetAt(at("2024-01-15T12:00:00Z"), "Asia/Kathmandu")).toBe(345);
    // Eucla, on the Nullarbor, is UTC+08:45.
    expect(offsetAt(at("2024-07-15T12:00:00Z"), "Australia/Eucla")).toBe(525);
    // St John's, Newfoundland, is UTC-03:30 in winter and UTC-02:30 in summer.
    expect(offsetAt(at("2024-01-15T12:00:00Z"), "America/St_Johns")).toBe(-210);
    expect(offsetAt(at("2024-07-15T12:00:00Z"), "America/St_Johns")).toBe(-150);
    // Adelaide is UTC+09:30 in winter and UTC+10:30 in summer.
    expect(offsetAt(at("2024-07-15T12:00:00Z"), "Australia/Adelaide")).toBe(570);
    expect(offsetAt(at("2024-01-15T12:00:00Z"), "Australia/Adelaide")).toBe(630);
  });

  it("reads a DST zone in winter and in summer", () => {
    expect(offsetAt(at("2024-01-15T12:00:00Z"), "America/New_York")).toBe(-300);
    expect(offsetAt(at("2024-07-15T12:00:00Z"), "America/New_York")).toBe(-240);
    expect(offsetAt(at("2024-01-15T12:00:00Z"), "Europe/London")).toBe(0);
    expect(offsetAt(at("2024-07-15T12:00:00Z"), "Europe/London")).toBe(60);
    // Southern hemisphere: the same two instants swap which one is in DST.
    expect(offsetAt(at("2024-01-15T12:00:00Z"), "Australia/Sydney")).toBe(660);
    expect(offsetAt(at("2024-07-15T12:00:00Z"), "Australia/Sydney")).toBe(600);
  });

  it("reads the offset either side of a month and a year boundary", () => {
    // The instant itself straddles the boundary in UTC and in the zone; the
    // offset must be read at the instant, not guessed from the date.
    expect(offsetAt(at("2023-12-31T23:59:59Z"), "Asia/Tokyo")).toBe(540);
    expect(offsetAt(at("2024-01-01T00:00:00Z"), "Asia/Tokyo")).toBe(540);
    expect(offsetAt(at("2023-12-31T23:59:59Z"), "America/New_York")).toBe(-300);
    expect(offsetAt(at("2024-01-01T00:00:00Z"), "America/New_York")).toBe(-300);
  });

  it("reads the offset through a DST transition", () => {
    // New York springs forward at 02:00 local on 2024-03-10, which is 07:00Z.
    expect(offsetAt(at("2024-03-10T06:59:59Z"), "America/New_York")).toBe(-300);
    expect(offsetAt(at("2024-03-10T07:00:00Z"), "America/New_York")).toBe(-240);
  });
});

describe("zonedParts", () => {
  it("reports the wall clock in a zone", () => {
    expect(zonedParts(at("2024-03-05T14:07:00Z"), "Asia/Tokyo")).toEqual({
      year: 2024,
      month: 3,
      day: 5,
      hour: 23,
      minute: 7,
      second: 0,
    });
    expect(zonedParts(at("2024-03-05T14:07:00Z"), "America/Los_Angeles")).toEqual({
      year: 2024,
      month: 3,
      day: 5,
      hour: 6,
      minute: 7,
      second: 0,
    });
    expect(zonedParts(at("2024-03-05T14:07:05Z"), "UTC")).toEqual({
      year: 2024,
      month: 3,
      day: 5,
      hour: 14,
      minute: 7,
      second: 5,
    });
  });

  it("crosses the date line to a different civil day for one instant", () => {
    // Kiritimati is UTC+14 and Pago Pago is UTC-11, so noon UTC is already
    // tomorrow in one and barely today in the other.
    expect(zonedParts(at("2024-01-01T12:00:00Z"), "Pacific/Kiritimati")).toEqual({
      year: 2024,
      month: 1,
      day: 2,
      hour: 2,
      minute: 0,
      second: 0,
    });
    expect(zonedParts(at("2024-01-01T12:00:00Z"), "Pacific/Pago_Pago")).toEqual({
      year: 2024,
      month: 1,
      day: 1,
      hour: 1,
      minute: 0,
      second: 0,
    });
  });

  it("reports the same wall clock for both instants of a repeated fall-back hour", () => {
    // 01:30 happens twice in New York on 2024-11-03: 05:30Z (EDT) and 06:30Z (EST).
    for (const instant of ["2024-11-03T05:30:00Z", "2024-11-03T06:30:00Z"]) {
      expect(zonedParts(at(instant), "America/New_York")).toEqual({
        year: 2024,
        month: 11,
        day: 3,
        hour: 1,
        minute: 30,
        second: 0,
      });
    }
  });
});

describe("civilInZone", () => {
  it("returns the civil date of the instant in that zone", () => {
    expect(civilInZone(at("2024-03-05T02:00:00Z"), "America/Los_Angeles")).toEqual(date(2024, 3, 4));
    expect(civilInZone(at("2024-03-05T02:00:00Z"), "Asia/Tokyo")).toEqual(date(2024, 3, 5));
    expect(civilInZone(at("2024-03-05T02:00:00Z"), "UTC")).toEqual(date(2024, 3, 5));
  });

  it("returns a civil date the rest of the package accepts", () => {
    const civil = civilInZone(at("2024-12-31T23:30:00Z"), "Pacific/Kiritimati");
    expect(civil).toEqual(date(2025, 1, 1));
    expect(isValidDate(civil)).toBe(true);
  });
});

describe("instantFor", () => {
  it("maps a normal wall time to its instant", () => {
    expect(iso(instantFor(date(2024, 6, 15), "Asia/Kolkata"))).toBe("2024-06-14T18:30:00.000Z");
    expect(iso(instantFor(date(2024, 6, 15), "Asia/Kolkata", { hour: 9, minute: 30 }))).toBe(
      "2024-06-15T04:00:00.000Z",
    );
    expect(iso(instantFor(date(2024, 3, 5), "Asia/Tokyo", { hour: 9, minute: 0 }))).toBe(
      "2024-03-05T00:00:00.000Z",
    );
    // An explicit midnight is the same as the default.
    expect(instantFor(date(2024, 3, 5), "America/New_York", { hour: 0, minute: 0 })).toBe(
      instantFor(date(2024, 3, 5), "America/New_York"),
    );
  });

  it("shifts a spring-forward gap forward to the instant the clock jumped to", () => {
    // 02:30 never happens in New York on 2024-03-10; the documented policy maps it
    // to the instant one hour later, whose local clock reads 03:30.
    const instant = instantFor(date(2024, 3, 10), "America/New_York", { hour: 2, minute: 30 });
    expect(iso(instant)).toBe("2024-03-10T07:30:00.000Z");
    expect(zonedParts(instant, "America/New_York")).toEqual({
      year: 2024,
      month: 3,
      day: 10,
      hour: 3,
      minute: 30,
      second: 0,
    });
    // The whole skipped hour collapses onto the moment of the jump.
    expect(instantFor(date(2024, 3, 10), "America/New_York", { hour: 2, minute: 0 })).toBe(
      instantFor(date(2024, 3, 10), "America/New_York", { hour: 3, minute: 0 }),
    );
    expect(iso(instantFor(date(2024, 3, 10), "America/New_York", { hour: 3, minute: 0 }))).toBe(
      "2024-03-10T07:00:00.000Z",
    );
  });

  it("chooses the earlier instant for a fall-back ambiguity", () => {
    // 01:30 happens twice in New York on 2024-11-03; the earlier (EDT) instant wins.
    const instant = instantFor(date(2024, 11, 3), "America/New_York", { hour: 1, minute: 30 });
    expect(iso(instant)).toBe("2024-11-03T05:30:00.000Z");
    expect(zonedParts(instant, "America/New_York").hour).toBe(1);
    // The repeated hour is entirely before the later occurrence: this is the
    // documented "earlier instant" policy, not an accidental match.
    expect(instant).toBeLessThan(at("2024-11-03T06:30:00Z"));
  });

  it("keeps a half-hour DST shift resolving to the earlier instant", () => {
    // Lord Howe Island moves by 30 minutes; 01:45 happens twice on 2024-04-07.
    const instant = instantFor(date(2024, 4, 7), "Australia/Lord_Howe", { hour: 1, minute: 45 });
    expect(iso(instant)).toBe("2024-04-06T14:45:00.000Z");
    expect(zonedParts(instant, "Australia/Lord_Howe")).toEqual({
      year: 2024,
      month: 4,
      day: 7,
      hour: 1,
      minute: 45,
      second: 0,
    });
  });

  it("crosses month, year and leap-day boundaries in the target zone", () => {
    expect(iso(instantFor(date(2025, 1, 1), "America/New_York"))).toBe("2025-01-01T05:00:00.000Z");
    expect(iso(instantFor(date(2024, 12, 31), "Asia/Tokyo"))).toBe("2024-12-30T15:00:00.000Z");
    expect(iso(instantFor(date(2024, 2, 29), "UTC"))).toBe("2024-02-29T00:00:00.000Z");
    expect(iso(instantFor(date(2024, 3, 1), "UTC"))).toBe("2024-03-01T00:00:00.000Z");
  });

  it("rejects an invalid wall time, an invalid date and an unknown zone", () => {
    expect(() => instantFor(date(2024, 3, 5), "UTC", { hour: 24, minute: 0 })).toThrow(RangeError);
    expect(() => instantFor(date(2024, 3, 5), "UTC", { hour: -1, minute: 0 })).toThrow(RangeError);
    expect(() => instantFor(date(2024, 3, 5), "UTC", { hour: 1.5, minute: 0 })).toThrow(RangeError);
    expect(() => instantFor(date(2024, 3, 5), "UTC", { hour: 12, minute: 60 })).toThrow(RangeError);
    expect(() => instantFor(date(2024, 2, 30), "UTC")).toThrow(RangeError);
    expect(() => instantFor({ year: 2024, month: 1, day: 1 }, "Mars/Olympus")).toThrow(
      /Unknown time zone/,
    );
  });
});

describe("startOfDay", () => {
  it("returns the first instant of the civil day", () => {
    // 12:00Z on 2024-11-03 is 07:00 in New York (EST); the day began at 00:00 EDT.
    expect(iso(startOfDay(at("2024-11-03T12:00:00Z"), "America/New_York"))).toBe(
      "2024-11-03T04:00:00.000Z",
    );
    expect(iso(startOfDay(at("2024-06-15T12:00:00Z"), "Europe/London"))).toBe(
      "2024-06-14T23:00:00.000Z",
    );
    expect(startOfDay(at("2024-06-15T12:00:00Z"), "Asia/Kolkata")).toBe(at("2024-06-14T18:30:00Z"));
  });

  it("lands on the jump when the zone starts its day inside a DST gap", () => {
    // Chile moves the clocks from 00:00 to 01:00 on 2024-09-08, so local midnight
    // never happens; the first instant of that day is 04:00Z (01:00 local).
    const instant = at("2024-09-08T12:00:00Z");
    const start = startOfDay(instant, "America/Santiago");
    expect(iso(start)).toBe("2024-09-08T04:00:00.000Z");
    expect(zonedParts(start, "America/Santiago")).toEqual({
      year: 2024,
      month: 9,
      day: 8,
      hour: 1,
      minute: 0,
      second: 0,
    });
  });

  it("stays inside the day and on the same civil date", () => {
    const cases: ReadonlyArray<readonly [number, string]> = [
      [at("2024-03-10T07:30:00Z"), "America/New_York"],
      [at("2024-11-03T06:30:00Z"), "America/New_York"],
      [at("2024-01-01T00:00:00Z"), "Pacific/Kiritimati"],
      [at("2024-12-31T23:59:59Z"), "Pacific/Pago_Pago"],
      [at("2024-07-01T00:00:00Z"), "Australia/Lord_Howe"],
    ];
    for (const [instant, zone] of cases) {
      const start = startOfDay(instant, zone);
      expect(start).toBeLessThanOrEqual(instant);
      expect(instant - start).toBeLessThan(26 * 3_600_000);
      expect(civilInZone(start, zone)).toEqual(civilInZone(instant, zone));
    }
  });
});

describe("dayLength", () => {
  it("reports 23, 24 and 25 hours across DST days", () => {
    expect(dayLength(at("2024-03-10T12:00:00Z"), "America/New_York")).toBe(23);
    expect(dayLength(at("2024-11-03T12:00:00Z"), "America/New_York")).toBe(25);
    expect(dayLength(at("2024-06-15T12:00:00Z"), "America/New_York")).toBe(24);
    expect(dayLength(at("2024-03-31T12:00:00Z"), "Europe/London")).toBe(23);
    expect(dayLength(at("2024-10-27T12:00:00Z"), "Europe/London")).toBe(25);
    expect(dayLength(at("2024-01-15T12:00:00Z"), "Asia/Kolkata")).toBe(24);
  });

  it("reports a half-hour DST shift as a fractional day", () => {
    // Lord Howe Island shifts by 30 minutes, so its DST days are 23.5 and 24.5
    // hours; a function that only knew 23/24/25 would be wrong here.
    expect(dayLength(at("2024-10-06T12:00:00Z"), "Australia/Lord_Howe")).toBe(23.5);
    expect(dayLength(at("2024-04-07T12:00:00Z"), "Australia/Lord_Howe")).toBe(24.5);
  });
});

describe("formatInZone", () => {
  it("delegates to Intl with the requested zone, options and locale", () => {
    const instant = at("2024-01-01T12:00:00Z");
    expect(
      formatInZone(instant, "Asia/Kathmandu", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, "en-US"),
    ).toBe("17:45");
    expect(
      formatInZone(instant, "America/New_York", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, "en-US"),
    ).toBe("07:00");
    expect(
      formatInZone(instant, "Pacific/Kiritimati", { year: "numeric", month: "2-digit", day: "2-digit" }, "en-US"),
    ).toBe("01/02/2024");
  });

  it("uses the given zone, not the host zone", () => {
    const instant = at("2024-01-01T12:00:00Z");
    const options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
    // UTC is noon at this instant regardless of where the test runs.
    expect(formatInZone(instant, "UTC", options, "en-US")).toBe("12:00");
    expect(formatInZone(instant, "UTC", options, "en-US")).not.toBe(
      formatInZone(instant, "Asia/Kathmandu", options, "en-US"),
    );
  });

  it("lets the zone argument win over options.timeZone", () => {
    const instant = at("2024-01-01T12:00:00Z");
    const options: Intl.DateTimeFormatOptions = {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "America/New_York",
    };
    expect(formatInZone(instant, "UTC", options, "en-US")).toBe("12:00");
  });

  it("defaults to a readable date and short time", () => {
    // The default shape is the one a tooltip or a schedule row renders.
    expect(formatInZone(at("2024-01-01T12:00:00Z"), "Asia/Kathmandu", undefined, "en-US")).toBe(
      "Jan 1, 2024, 5:45 PM",
    );
  });
});

describe("zoneIds", () => {
  it("lists the runtime's zones when supportedValuesOf exists", () => {
    const ids = zoneIds();
    if (typeof Reflect.get(Intl, "supportedValuesOf") === "function") {
      expect(ids.length).toBeGreaterThan(300);
      expect(ids).toContain("Asia/Tokyo");
      expect(ids).toContain("America/New_York");
      expect(ids.every((id) => typeof id === "string" && id.length > 0)).toBe(true);
      // The runtime's list is the canonical zones; it is not required to be
      // sorted, complete over aliases, or to include "UTC", so only membership
      // of long-standing zones is pinned here.
    } else {
      expect(ids).toEqual([]);
    }
  });

  it("falls back to an empty list when supportedValuesOf is missing", () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, "supportedValuesOf");
    Object.defineProperty(Intl, "supportedValuesOf", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      expect(zoneIds()).toEqual([]);
    } finally {
      if (descriptor !== undefined) {
        Object.defineProperty(Intl, "supportedValuesOf", descriptor);
      } else {
        Reflect.deleteProperty(Intl, "supportedValuesOf");
      }
    }
  });
});

describe("argument validation", () => {
  it("rejects unknown zones with a clear error in every entry point", () => {
    const instant = at("2024-01-01T00:00:00Z");
    const calls: ReadonlyArray<() => unknown> = [
      () => offsetAt(instant, "Mars/Olympus"),
      () => zonedParts(instant, "Mars/Olympus"),
      () => civilInZone(instant, "Mars/Olympus"),
      () => instantFor(date(2024, 1, 1), "Mars/Olympus"),
      () => startOfDay(instant, "Mars/Olympus"),
      () => dayLength(instant, "Mars/Olympus"),
      () => formatInZone(instant, "Mars/Olympus", undefined, "en-US"),
    ];
    for (const call of calls) {
      expect(call).toThrow(RangeError);
      expect(call).toThrow(/Unknown time zone/);
      expect(call).toThrow(/Mars\/Olympus/);
    }
    expect(() => offsetAt(instant, "")).toThrow(/non-empty IANA zone name/);
  });

  it("rejects non-finite and out-of-range instants", () => {
    expect(() => offsetAt(Number.NaN, "UTC")).toThrow(RangeError);
    expect(() => offsetAt(Number.POSITIVE_INFINITY, "UTC")).toThrow(RangeError);
    expect(() => offsetAt(8_640_000_000_000_001, "UTC")).toThrow(RangeError);
    expect(() => zonedParts(Number.NEGATIVE_INFINITY, "UTC")).toThrow(RangeError);
    expect(() => civilInZone(Number.NaN, "UTC")).toThrow(RangeError);
    expect(() => startOfDay(Number.NaN, "UTC")).toThrow(RangeError);
    expect(() => dayLength(Number.NaN, "UTC")).toThrow(RangeError);
    expect(() => formatInZone(Number.NaN, "UTC")).toThrow(RangeError);
  });
});
