import { expect, it } from "vite-plus/test";
import { datePlaceholder, parseTypedDate } from "../src/pattern";

it("reads typed dates in the locale order, by month name and without a year, and writes the placeholder", () => {
  const ref = { year: 2026, month: 10, day: 16 };
  const r = (t: string, l = "en-US") => parseTypedDate(t, l, { referenceDate: ref });
  expect(r("10/20/2026")).toEqual({ year: 2026, month: 10, day: 20 });
  expect(r("dec 3")).toEqual({ year: 2026, month: 12, day: 3 });
  expect(r("3.12.2026", "de")).toEqual({ year: 2026, month: 12, day: 3 });
  expect(r("not a date")).toBeUndefined();
  expect(r("16 Oct 2026", "fr")).toEqual({ year: 2026, month: 10, day: 16 });
  expect(r("Fri, Oct 16, 2026")).toEqual({ year: 2026, month: 10, day: 16 });
  expect(r("10202026")).toEqual({ year: 2026, month: 10, day: 20 });
  expect(r("10/20/70")).toEqual({ year: 1970, month: 10, day: 20 });
  expect(datePlaceholder("en-US")).toBe("MM/DD/YYYY");
  expect(datePlaceholder("de")).toBe("TT.MM.JJJJ");
});
