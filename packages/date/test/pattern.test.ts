import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { dateOrder, formatDateInput, parseDateInput } from "../src/pattern";
import type { CivilDate, DateField } from "../src/index";

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

const order = (...fields: DateField[]): readonly DateField[] => fields;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("dateOrder", () => {
  it("reads the order a locale writes from Intl, not from a table", () => {
    expect(dateOrder("en-US")).toEqual(order("month", "day", "year"));
    expect(dateOrder("en-GB")).toEqual(order("day", "month", "year"));
    expect(dateOrder("ja-JP")).toEqual(order("year", "month", "day"));
    expect(dateOrder("hu-HU")).toEqual(order("year", "month", "day"));
    expect(dateOrder("de-DE")).toEqual(order("day", "month", "year"));
    expect(dateOrder("sv-SE")).toEqual(order("year", "month", "day"));
  });

  it("reads the order of right-to-left locales", () => {
    expect(dateOrder("ar-EG")).toEqual(order("day", "month", "year"));
    expect(dateOrder("he-IL")).toEqual(order("day", "month", "year"));
    expect(dateOrder("fa-IR")).toEqual(order("year", "month", "day"));
  });

  it("falls back to ISO order for a tag Intl rejects", () => {
    expect(dateOrder("not a locale!!")).toEqual(order("year", "month", "day"));
    expect(dateOrder("")).toEqual(order("year", "month", "day"));
  });

  it("falls back to ISO order without Intl", () => {
    vi.stubGlobal("Intl", undefined);
    expect(dateOrder("xx-no-intl")).toEqual(order("year", "month", "day"));
  });

  it("falls back to ISO order when Intl reports an unexpected pattern", () => {
    // Two fields is not a numeric date; the message says which way the fallback
    // goes instead of asserting a field order the pattern does not have.
    class TwoFieldFormatter {
      formatToParts(): { type: string; value: string }[] {
        return [
          { type: "month", value: "02" },
          { type: "literal", value: "/" },
          { type: "year", value: "2001" },
        ];
      }
    }
    vi.stubGlobal("Intl", { DateTimeFormat: TwoFieldFormatter });
    expect(dateOrder("xx-two-fields")).toEqual(order("year", "month", "day"));
  });
});

describe("parseDateInput", () => {
  it("reads the same digits in each locale's order", () => {
    expect(parseDateInput("01/02/2024", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("01/02/2024", "en-GB")).toEqual(date(2024, 2, 1));
    expect(parseDateInput("1/2/2024", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("2.1.2024", "de-DE")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("2024/1/2", "ja-JP")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("2024. 01. 02.", "hu-HU")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("2024-1-2", "sv-SE")).toEqual(date(2024, 1, 2));
  });

  it("reads a right-to-left locale's order and its marks", () => {
    // Intl's Arabic output puts a right-to-left mark after each field; the parser
    // treats every non-digit run as one separator, so both forms read the same.
    expect(parseDateInput("02\u200F/01\u200F/2024", "ar-EG")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("01/02/2024", "ar-EG")).toEqual(date(2024, 2, 1));
    expect(parseDateInput("01/02/2024", "he-IL")).toEqual(date(2024, 2, 1));
  });

  it("accepts any run of non-digits as a separator and ignores surrounding space", () => {
    expect(parseDateInput("  1/2/2024  ", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("1-2-2024", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("1 2 2024", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("1//2//2024", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("1.2.2024", "en-US")).toEqual(date(2024, 1, 2));
  });

  it("reads ISO in every locale before applying the locale order", () => {
    expect(parseDateInput("2024-01-02", "en-GB")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("2024-01-02", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("2024-02-03", "ja-JP")).toEqual(date(2024, 2, 3));
  });

  it("windows a two-digit year the same way in every run and every year", () => {
    expect(parseDateInput("1/2/24", "en-US")).toEqual(date(2024, 1, 2));
    expect(parseDateInput("1/2/49", "en-US")).toEqual(date(2049, 1, 2));
    expect(parseDateInput("1/2/50", "en-US")).toEqual(date(1950, 1, 2));
    expect(parseDateInput("1/2/99", "en-US")).toEqual(date(1999, 1, 2));
    expect(parseDateInput("1/2/00", "en-US")).toEqual(date(2000, 1, 2));
  });

  it("accepts a leap day and rejects one in a common year", () => {
    expect(parseDateInput("2024-02-29", "en-US")).toEqual(date(2024, 2, 29));
    expect(parseDateInput("29/02/2024", "en-GB")).toEqual(date(2024, 2, 29));
    expect(parseDateInput("29/02/2023", "en-GB")).toBeUndefined();
    expect(parseDateInput("1900-02-29", "en-US")).toBeUndefined();
    expect(parseDateInput("2000-02-29", "en-US")).toEqual(date(2000, 2, 29));
  });

  it("returns undefined for every shape of invalid input, never throwing", () => {
    const invalid = [
      "",
      "   ",
      "abc",
      "1/2",
      "1/2/2024/5",
      "1/2/2024 10:00",
      "31/02/2024",
      "00/01/2024",
      "1/0/2024",
      "13/13/2024",
      "1/2/4",
      "1/2/024",
      "1/2/202400",
      "+010000-01-01",
      "2024-13-01",
      "2024-01-32",
    ];
    for (const input of invalid) {
      expect(parseDateInput(input, "en-US")).toBeUndefined();
    }
    expect(parseDateInput("31/02/2024", "en-GB")).toBeUndefined();
  });

  it("reports a non-string as undefined, because a DOM value is not typed yet", () => {
    expect(parseDateInput(undefined as unknown as string, "en-US")).toBeUndefined();
    expect(parseDateInput(20240102 as unknown as string, "en-US")).toBeUndefined();
  });
});

describe("formatDateInput", () => {
  it("writes the padded date in each locale's order and with its separators", () => {
    expect(formatDateInput(date(2024, 3, 5), "en-US")).toBe("03/05/2024");
    expect(formatDateInput(date(2024, 3, 5), "en-GB")).toBe("05/03/2024");
    expect(formatDateInput(date(2024, 3, 5), "ja-JP")).toBe("2024/03/05");
    expect(formatDateInput(date(2024, 3, 5), "hu-HU")).toBe("2024. 03. 05.");
    expect(formatDateInput(date(2024, 3, 5), "de-DE")).toBe("05.03.2024");
    expect(formatDateInput(date(2024, 3, 5), "sv-SE")).toBe("2024-03-05");
  });

  it("keeps the Gregorian year in a locale whose calendar is not Gregorian", () => {
    // th-TH defaults to the Buddhist calendar (2567); the input format names the
    // civil year, so the number the parser reads back is the one it wrote.
    expect(formatDateInput(date(2024, 3, 5), "th-TH")).toBe("05/03/2024");
  });

  it("writes an Arabic date with the same order the parser expects", () => {
    expect(formatDateInput(date(2024, 3, 5), "ar-EG")).toBe("05\u200F/03\u200F/2024");
  });

  it("pads a year below 1000 so the four-digit field stays parseable", () => {
    expect(formatDateInput(date(50, 3, 5), "en-US")).toBe("03/05/0050");
    expect(formatDateInput(date(999, 1, 1), "en-US")).toBe("01/01/0999");
    expect(formatDateInput(date(0, 1, 1), "en-US")).toBe("01/01/0000");
  });

  it("returns undefined for a date or year the four-digit field cannot express", () => {
    expect(formatDateInput(date(2024, 2, 30), "en-US")).toBeUndefined();
    expect(formatDateInput(date(2024, 13, 1), "en-US")).toBeUndefined();
    expect(formatDateInput(date(-1, 1, 1), "en-US")).toBeUndefined();
    expect(formatDateInput(date(10000, 1, 1), "en-US")).toBeUndefined();
  });

  it("falls back to ISO output without Intl", () => {
    vi.stubGlobal("Intl", undefined);
    expect(formatDateInput(date(2024, 3, 5), "xx-no-intl")).toBe("2024-03-05");
  });
});

describe("round trip", () => {
  const locales = [
    "en-US",
    "en-GB",
    "en-AU",
    "de-DE",
    "fr-FR",
    "es-ES",
    "it-IT",
    "pt-BR",
    "ru-RU",
    "ja-JP",
    "zh-CN",
    "ko-KR",
    "hu-HU",
    "ar-EG",
    "he-IL",
    "fa-IR",
    "th-TH",
    "hi-IN",
    "sv-SE",
    "cs-CZ",
    "nl-NL",
    "pl-PL",
  ];
  const dates = [
    date(2024, 3, 5),
    date(2024, 2, 29),
    date(2024, 12, 31),
    date(2000, 1, 1),
    date(1999, 12, 31),
    date(1970, 1, 1),
    date(2001, 2, 3),
    date(1000, 1, 1),
    date(9999, 12, 31),
    date(50, 7, 4),
  ];

  it("parses back exactly what it formatted, in every locale sample", () => {
    for (const locale of locales) {
      for (const value of dates) {
        const text = formatDateInput(value, locale);
        expect(text, locale + " " + String(value.year)).toBeDefined();
        expect(parseDateInput(text ?? "", locale), locale + " " + (text ?? "")).toEqual(value);
      }
    }
  });
});
