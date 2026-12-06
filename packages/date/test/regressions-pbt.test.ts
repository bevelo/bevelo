import { describe, expect, it } from "vite-plus/test";
import {
  dateOrder,
  daysInMonth,
  formatDateInput,
  isValidDate,
  parseDateInput,
  parseTypedDate,
} from "../src/index";
import { forall, gen } from "../../../scripts/lib/verify-kit";

const locales = ["en-US", "en-GB", "de-DE", "ja-JP", "zh-CN"] as const;

describe("date historical fix regressions (PBT)", () => {
  it("formatDateInput and parseDateInput round-trip across all locales for years 1..9999", () => {
    const validDateGen = gen.map(
      gen.record({
        year: gen.int(1, 9999),
        month: gen.int(1, 12),
        day: gen.int(1, 31),
      }),
      ({ year, month, day }) => ({
        year,
        month,
        day: Math.min(day, daysInMonth(year, month)),
      }),
    );

    forall(gen.record({ date: validDateGen, locale: gen.pick(locales) }), ({ date, locale }) => {
      const formatted = formatDateInput(date, locale);
      expect(formatted).toBeDefined();
      expect(parseDateInput(formatted!, locale)).toEqual(date);
      expect(parseTypedDate(formatted!, locale)).toEqual(date);
    });
  });

  it("parseDateInput and parseTypedDate reject invalid calendar days in every locale without throwing", () => {
    const badDayGen = gen.record({
      year: gen.pick([2021, 2023, 2100]),
      month: gen.constant(2),
      day: gen.int(29, 35),
      locale: gen.pick(locales),
    });

    forall(badDayGen, ({ year, month, day, locale }) => {
      const order = dateOrder(locale);
      const parts = order.map((f) =>
        f === "year" ? String(year) : f === "month" ? String(month).padStart(2, "0") : String(day).padStart(2, "0"),
      );
      const text = parts.join("/");
      expect(parseDateInput(text, locale)).toBeUndefined();
      expect(parseTypedDate(text, locale)).toBeUndefined();
    });
  });

  it("d58ce0fb: typed text is read as a date only when it is one, and parsing never throws", () => {
    const typedText = gen.string("0129/.- aJMt", 0, 14);
    forall(gen.record({ locale: gen.pick(locales), text: typedText }), ({ locale, text }) => {
      const date = parseTypedDate(text, locale);
      if (date !== undefined) {
        expect(isValidDate(date)).toBe(true);
      }
    }, { runs: 300 });
  });
});
