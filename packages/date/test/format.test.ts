import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  formatDate,
  formatISODate,
  formatISODateTime,
  formatRange,
  formatRelative,
  parseDate,
} from "../src/index";
import type { CivilDate } from "../src/index";

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ISO formatting", () => {
  it("pads dates to YYYY-MM-DD", () => {
    expect(formatISODate(date(2024, 3, 5))).toBe("2024-03-05");
    expect(formatISODate(date(2024, 12, 31))).toBe("2024-12-31");
    expect(formatISODate(date(50, 1, 1))).toBe("0050-01-01");
    expect(formatISODate(date(0, 1, 1))).toBe("0000-01-01");
    expect(formatISODate(date(-1, 1, 1))).toBe("-000001-01-01");
    expect(formatISODate(date(10000, 1, 1))).toBe("+010000-01-01");
    expect(() => formatISODate(date(2024, 2, 30))).toThrow(RangeError);
  });

  it("formats a date-time without a zone suffix", () => {
    expect(
      formatISODateTime({
        date: date(2024, 3, 5),
        time: { hour: 9, minute: 7, second: 5, millisecond: 4 },
      }),
    ).toBe("2024-03-05T09:07:05.004");
    expect(
      formatISODateTime({
        date: date(2024, 1, 1),
        time: { hour: 0, minute: 0, second: 0, millisecond: 0 },
      }),
    ).toBe("2024-01-01T00:00:00.000");
    expect(() =>
      formatISODateTime({
        date: date(2024, 1, 1),
        time: { hour: 24, minute: 0, second: 0, millisecond: 0 },
      }),
    ).toThrow(RangeError);
  });
});

describe("formatDate", () => {
  it("formats each Intl date style in a fixed locale", () => {
    expect(formatDate(date(2024, 3, 5), { locale: "en-US", style: "short" })).toBe("3/5/24");
    expect(formatDate(date(2024, 3, 5), { locale: "en-US", style: "medium" })).toBe("Mar 5, 2024");
    expect(formatDate(date(2024, 3, 5), { locale: "en-US", style: "long" })).toBe("March 5, 2024");
    expect(formatDate(date(2024, 3, 5), { locale: "en-US", style: "full" })).toBe(
      "Tuesday, March 5, 2024",
    );
    expect(formatDate(date(2024, 3, 5), { locale: "en-US" })).toBe("Mar 5, 2024");
    expect(formatDate(date(2024, 3, 5), { locale: "fr-FR", style: "long" })).toBe("5 mars 2024");
  });

  it("falls back to ISO for a malformed locale", () => {
    expect(formatDate(date(2024, 3, 5), { locale: "not a locale!" })).toBe("2024-03-05");
  });

  it("rejects an invalid date", () => {
    expect(() => formatDate(date(2024, 2, 30))).toThrow(RangeError);
  });
});

describe("formatRange", () => {
  it("formats both ends in order", () => {
    const formatted = formatRange({ start: date(2024, 3, 5), end: date(2024, 3, 8) }, { locale: "en-US" });
    expect(formatted).toContain("Mar 5");
    expect(formatted).toContain("8");
    expect(formatted).toContain("2024");
    expect(formatRange({ start: date(2024, 3, 8), end: date(2024, 3, 5) }, { locale: "en-US" })).toBe(
      formatted,
    );
  });
});

describe("formatRelative", () => {
  const now = date(2024, 3, 10);

  it("uses Intl.RelativeTimeFormat with a sensible unit ladder", () => {
    expect(formatRelative(now, now, { locale: "en-US" })).toBe("today");
    expect(formatRelative(date(2024, 3, 9), now, { locale: "en-US" })).toBe("yesterday");
    expect(formatRelative(date(2024, 3, 7), now, { locale: "en-US" })).toBe("3 days ago");
    expect(formatRelative(date(2024, 3, 12), now, { locale: "en-US" })).toBe("in 2 days");
    expect(formatRelative(date(2024, 3, 3), now, { locale: "en-US" })).toBe("last week");
    expect(formatRelative(date(2024, 1, 25), now, { locale: "en-US" })).toBe("last month");
    expect(formatRelative(date(2023, 2, 4), now, { locale: "en-US" })).toBe("last year");
    expect(formatRelative(date(2026, 3, 10), now, { locale: "en-US" })).toBe("in 2 years");
  });

  it("rejects invalid dates", () => {
    expect(() => formatRelative(date(2024, 2, 30), now)).toThrow(RangeError);
  });
});

describe("parseDate", () => {
  it("parses ISO first, including expanded years", () => {
    expect(parseDate("2024-03-05")).toEqual(date(2024, 3, 5));
    expect(parseDate("  2024-03-05  ")).toEqual(date(2024, 3, 5));
    expect(parseDate("0050-01-01")).toEqual(date(50, 1, 1));
    expect(parseDate("+010000-01-01")).toEqual(date(10000, 1, 1));
    expect(parseDate("0000-01-01")).toEqual(date(0, 1, 1));
  });

  it("returns undefined for impossible or malformed values", () => {
    expect(parseDate("2024-02-30")).toBeUndefined();
    expect(parseDate("2024-13-01")).toBeUndefined();
    expect(parseDate("2024-3-5")).toBeUndefined();
    expect(parseDate("")).toBeUndefined();
    expect(parseDate("   ")).toBeUndefined();
    expect(parseDate("not a date")).toBeUndefined();
    expect(parseDate("March 5, 2024")).toBeUndefined();
  });

  it("parses numeric forms in the locale's field order", () => {
    expect(parseDate("3/5/2024", { locale: "en-US" })).toEqual(date(2024, 3, 5));
    expect(parseDate("12/31/2024", { locale: "en-US" })).toEqual(date(2024, 12, 31));
    expect(parseDate("05/03/2024", { locale: "en-GB" })).toEqual(date(2024, 3, 5));
    expect(parseDate("05.03.2024", { locale: "de-DE" })).toEqual(date(2024, 3, 5));
    expect(parseDate("2024/03/05", { locale: "ja-JP" })).toEqual(date(2024, 3, 5));
  });

  it("rejects wrong-locale, two-digit-year and impossible numeric values", () => {
    expect(parseDate("31/12/2024", { locale: "en-US" })).toBeUndefined();
    expect(parseDate("13/05/2024", { locale: "en-US" })).toBeUndefined();
    expect(parseDate("3/5/24", { locale: "en-US" })).toBeUndefined();
    expect(parseDate("3/5/2024", { locale: "not a locale!" })).toBeUndefined();
  });
});

describe("without Intl", () => {
  it("degrades to ISO instead of throwing", () => {
    vi.stubGlobal("Intl", undefined);
    expect(formatDate(date(2024, 3, 5), { locale: "en-US" })).toBe("2024-03-05");
    expect(formatRange({ start: date(2024, 3, 5), end: date(2024, 3, 8) })).toBe(
      "2024-03-05 – 2024-03-08",
    );
    expect(formatRelative(date(2024, 3, 5), date(2024, 3, 10))).toBe("2024-03-05");
    expect(parseDate("3/5/2024")).toBeUndefined();
    expect(parseDate("2024-03-05")).toEqual(date(2024, 3, 5));
    expect(formatRange({ start: date(2024, 3, 5), end: date(2024, 3, 8) }, { locale: "not a locale!" })).toBe(
      "2024-03-05 – 2024-03-08",
    );
  });
});
