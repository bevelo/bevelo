import { describe, expect, it } from "vite-plus/test";
import type { CivilDate } from "@bevelo/date";
import { differenceInDays, isValidDate } from "@bevelo/date";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import type { DateFnsFunctions, DateFnsPort } from "../src/index";
import {
  DateFnsUnavailableError,
  createDateFormat,
  createDateFnsPort,
  dateFnsAdapter,
} from "../src/index";

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function monthLen(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

const civilDateGen = gen.map(
  gen.record({
    year: gen.oneOf(gen.int(1, 99), gen.int(1900, 2100), gen.int(1, 2999)),
    month: gen.int(1, 12),
    daySeed: gen.int(1, 31),
  }),
  ({ year, month, daySeed }): CivilDate => ({
    year,
    month,
    day: Math.min(daySeed, monthLen(year, month)),
  }),
);

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

const LOCAL_FNS: DateFnsFunctions = {
  format(date, pattern) {
    const y = pad4(date.getFullYear());
    const m = pad2(date.getMonth() + 1);
    const d = pad2(date.getDate());
    return `${pattern}|${y}-${m}-${d}`;
  },
  parse(text, pattern, reference) {
    const [pat, iso] = text.split("|");
    if (pat !== pattern || iso === undefined) return new Date(Number.NaN);
    const parts = iso.split("-");
    if (parts.length !== 3) return new Date(Number.NaN);
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
      return new Date(Number.NaN);
    }
    const out = new Date(0);
    out.setFullYear(y, m - 1, d);
    out.setHours(
      reference.getHours(),
      reference.getMinutes(),
      reference.getSeconds(),
      reference.getMilliseconds(),
    );
    return out;
  },
  isValid(date) {
    return !Number.isNaN(date.getTime());
  },
};

function patternSpyPort(calls: string[]): DateFnsPort {
  return {
    format(date, pattern) {
      calls.push(pattern);
      return `${pattern}:${pad4(date.getUTCFullYear())}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
    },
    parse() {
      return new Date(Number.NaN);
    },
    isValid(date) {
      return !Number.isNaN(date.getTime());
    },
  };
}

describe("@bevelo/date-fns regression properties", () => {
  it("preserves exact (year, month, day) round-trip across years 0001..2999 and leap days", () => {
    const fmt = createDateFormat(createDateFnsPort(LOCAL_FNS));

    forall(
      gen.oneOf(
        civilDateGen,
        gen.pick<CivilDate>([
          { year: 1, month: 1, day: 1 },
          { year: 24, month: 3, day: 5 },
          { year: 99, month: 12, day: 31 },
          { year: 2000, month: 2, day: 29 },
          { year: 2024, month: 2, day: 29 },
          { year: 2400, month: 2, day: 29 },
          { year: 2999, month: 12, day: 31 },
        ]),
      ),
      (civil) => {
        expect(isValidDate(civil)).toBe(true);
        const formatted = fmt.format(civil, "yyyy-MM-dd");
        expect(formatted).toBe(`yyyy-MM-dd|${pad4(civil.year)}-${pad2(civil.month)}-${pad2(civil.day)}`);
        const parsed = fmt.parse(formatted, "yyyy-MM-dd");
        expect(parsed).toEqual(civil);
      },
      { runs: 200 },
    );
  });

  it("localFields and utcFields preserve non-midnight time fields across years 0001..2999", () => {
    const passthroughFns: DateFnsFunctions = {
      format: (d) => `${pad4(d.getFullYear())}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      parse: (_t, _p, ref) => new Date(ref.getTime()),
      isValid: (d) => !Number.isNaN(d.getTime()),
    };
    const port = createDateFnsPort(passthroughFns);

    forall(
      gen.record({
        date: civilDateGen,
        hour: gen.int(0, 23),
        minute: gen.int(0, 59),
        second: gen.int(0, 59),
      }),
      ({ date, hour, minute, second }) => {
        const ref = new Date(0);
        ref.setUTCFullYear(date.year, date.month - 1, date.day);
        ref.setUTCHours(hour, minute, second, 0);

        const roundTripped = port.parse("x", "p", ref);
        expect(roundTripped.getUTCFullYear()).toBe(date.year);
        expect(roundTripped.getUTCMonth()).toBe(date.month - 1);
        expect(roundTripped.getUTCDate()).toBe(date.day);
        expect(roundTripped.getUTCHours()).toBe(hour);
        expect(roundTripped.getUTCMinutes()).toBe(minute);
        expect(roundTripped.getUTCSeconds()).toBe(second);
      },
      { runs: 150 },
    );
  });

  it("formatRange normalizes reversed ranges to match chronological order without mutating input", () => {
    const fmt = createDateFormat(createDateFnsPort(LOCAL_FNS));

    forall(
      gen.record({
        a: civilDateGen,
        b: civilDateGen,
      }),
      ({ a, b }) => {
        const snapshotA = { ...a };
        const snapshotB = { ...b };
        const forward = fmt.formatRange({ start: a, end: b }, "yyyy-MM-dd");
        const backward = fmt.formatRange({ start: b, end: a }, "yyyy-MM-dd");
        expect(forward).toBe(backward);

        const [left, right] = forward.split(" – ");
        expect(left).toBeDefined();
        expect(right).toBeDefined();
        const cmp =
          a.year !== b.year
            ? a.year - b.year
            : a.month !== b.month
              ? a.month - b.month
              : a.day - b.day;
        const first = cmp <= 0 ? a : b;
        const second = cmp <= 0 ? b : a;
        expect(left).toBe(`yyyy-MM-dd|${pad4(first.year)}-${pad2(first.month)}-${pad2(first.day)}`);
        expect(right).toBe(`yyyy-MM-dd|${pad4(second.year)}-${pad2(second.month)}-${pad2(second.day)}`);
        expect(a).toEqual(snapshotA);
        expect(b).toEqual(snapshotB);
      },
      { runs: 150 },
    );
  });

  it("formatRelative selects the exact distance bucket across same-week, same-year, and cross-year dates", () => {
    forall(
      gen.record({
        now: civilDateGen,
        deltaDays: gen.oneOf(gen.int(-10, 10), gen.int(-450, 450)),
        explicitPattern: gen.pick([undefined, "yyyy-MM-dd", "PPP"] as const),
      }),
      ({ now, deltaDays, explicitPattern }) => {
        const calls: string[] = [];
        const fmt = createDateFormat(patternSpyPort(calls));
        // Build `date` near `now` by stepping via Date.UTC safely for valid years.
        const d = new Date(0);
        d.setUTCFullYear(now.year, now.month - 1, now.day + deltaDays);
        const target: CivilDate = {
          year: d.getUTCFullYear(),
          month: d.getUTCMonth() + 1,
          day: d.getUTCDate(),
        };
        if (target.year < 0 || target.year > 9999) return;

        fmt.formatRelative(target, now, explicitPattern);
        expect(calls).toHaveLength(1);
        if (explicitPattern !== undefined) {
          expect(calls[0]).toBe(explicitPattern);
          return;
        }
        const distance = Math.abs(differenceInDays(now, target));
        if (distance < 7) {
          expect(calls[0]).toBe("EEEE");
        } else if (target.year === now.year) {
          expect(calls[0]).toBe("MMM d");
        } else {
          expect(calls[0]).toBe("MMM d, yyyy");
        }
      },
      { runs: 200 },
    );
  });

  it("dateFnsAdapter recovers after arbitrary sequences of failed loads", async () => {
    const sequences: boolean[][] = [];
    forall(
      gen.array(gen.bool(), 1, 8),
      (outcomes) => {
        sequences.push(outcomes);
      },
      { runs: 30 },
    );

    const fmt = createDateFnsPort(LOCAL_FNS);
    for (const outcomes of sequences) {
      let idx = 0;
      let calls = 0;
      const adapter = dateFnsAdapter({
        load: async () => {
          calls += 1;
          const ok = outcomes[Math.min(idx, outcomes.length - 1)] ?? true;
          idx += 1;
          if (!ok) {
            throw new Error(`fail-${calls}`);
          }
          return fmt;
        },
      });

      let loaded = false;
      let expectedLoads = 0;
      for (const shouldSucceed of outcomes) {
        if (!loaded) {
          expectedLoads += 1;
        }
        if (loaded || shouldSucceed) {
          const res = await adapter.format({ year: 2024, month: 3, day: 5 }, "yyyy-MM-dd");
          expect(res).toBe("yyyy-MM-dd|2024-03-05");
          loaded = true;
        } else {
          await expect(adapter.format({ year: 2024, month: 3, day: 5 }, "yyyy-MM-dd")).rejects.toBeInstanceOf(
            DateFnsUnavailableError,
          );
        }
        expect(calls).toBe(expectedLoads);
      }
    }
  });
});
