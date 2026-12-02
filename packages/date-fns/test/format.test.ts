import { describe, expect, it } from "vite-plus/test";
import type { CivilDate } from "@bevelo/date";
import type { DateFnsFunctions, DateFnsPort } from "../src/index";
import {
  DateFnsUnavailableError,
  createDateFormat,
  createDateFnsPort,
  dateFnsAdapter,
} from "../src/index";

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

type FormatCall = { date: Date; pattern: string };
type ParseCall = { text: string; pattern: string; reference: Date };
type PortBehaviour = {
  format?: (date: Date, pattern: string) => string;
  parse?: (text: string, pattern: string, reference: Date) => Date;
  isValid?: (date: Date) => boolean;
};
type SpyPort = {
  port: DateFnsPort;
  formatted: FormatCall[];
  parsed: ParseCall[];
  checked: Date[];
};

/**
 * A stand-in for date-fns that records every call.
 *
 * Defaults: `format` echoes the pattern and the UTC day (so a test can see
 * exactly which Date crossed the seam), `parse` fails, `isValid` is date-fns'
 * guard. Overrides replace one method at a time.
 */
function spyPort(behaviour: PortBehaviour = {}): SpyPort {
  const formatted: FormatCall[] = [];
  const parsed: ParseCall[] = [];
  const checked: Date[] = [];
  const port: DateFnsPort = {
    format(value, pattern) {
      formatted.push({ date: value, pattern });
      return behaviour.format === undefined
        ? `${pattern}:${value.toISOString().slice(0, 10)}`
        : behaviour.format(value, pattern);
    },
    parse(text, pattern, reference) {
      parsed.push({ text, pattern, reference });
      return behaviour.parse === undefined
        ? new Date(Number.NaN)
        : behaviour.parse(text, pattern, reference);
    },
    isValid(value) {
      checked.push(value);
      return behaviour.isValid === undefined
        ? !Number.isNaN(value.getTime())
        : behaviour.isValid(value);
    },
  };
  return { port, formatted, parsed, checked };
}

/** A stand-in that round-trips: `format` encodes the pattern, `parse` decodes it. */
function echoPort(): DateFnsPort {
  return {
    format(value, pattern) {
      return `${pattern}|${value.toISOString().split("T")[0]}`;
    },
    parse(text, pattern) {
      const [returnedPattern, day] = text.split("|");
      if (returnedPattern !== pattern || day === undefined) {
        return new Date(Number.NaN);
      }
      return new Date(`${day}T00:00:00.000Z`);
    },
    isValid(value) {
      return !Number.isNaN(value.getTime());
    },
  };
}

describe("format", () => {
  it("hands the port a Date at UTC midnight for the civil day", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    expect(format.format(date(2024, 3, 5), "yyyy-MM-dd")).toBe("yyyy-MM-dd:2024-03-05");
    expect(spy.formatted).toHaveLength(1);
    const passed = spy.formatted[0]!.date;
    expect(passed.getTime()).toBe(Date.UTC(2024, 2, 5));
    expect(passed.toISOString()).toBe("2024-03-05T00:00:00.000Z");
    expect(passed.getUTCHours()).toBe(0);
    expect(passed.getUTCMinutes()).toBe(0);
    expect(passed.getUTCSeconds()).toBe(0);
    expect(passed.getUTCMilliseconds()).toBe(0);
  });

  it("does not turn years below 100 into 19xx", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    format.format(date(24, 3, 5), "yyyy-MM-dd");
    format.format(date(0, 1, 1), "yyyy-MM-dd");

    expect(spy.formatted[0]!.date.getUTCFullYear()).toBe(24);
    expect(spy.formatted[0]!.date.toISOString()).toBe("0024-03-05T00:00:00.000Z");
    expect(spy.formatted[1]!.date.getUTCFullYear()).toBe(0);
    expect(spy.formatted[1]!.date.toISOString()).toBe("0000-01-01T00:00:00.000Z");
  });

  it("passes the pattern through to the library unchanged", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    format.format(date(2024, 3, 5), "EEEE, MMMM do, yyyy");

    expect(spy.formatted[0]!.pattern).toBe("EEEE, MMMM do, yyyy");
  });

  it("rejects an impossible civil date before delegating", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    expect(() => format.format(date(2024, 2, 30), "yyyy-MM-dd")).toThrow(RangeError);
    expect(() => format.format(date(2024, 13, 1), "yyyy-MM-dd")).toThrow(RangeError);
    expect(() => format.format(date(2024, 3, 0), "yyyy-MM-dd")).toThrow(RangeError);
    expect(spy.formatted).toHaveLength(0);
  });

  it("does not mutate the date it is given", () => {
    const spy = spyPort();
    const input: CivilDate = Object.freeze(date(2024, 3, 5));

    expect(() => createDateFormat(spy.port).format(input, "yyyy-MM-dd")).not.toThrow();
    expect(input).toEqual(date(2024, 3, 5));
  });

  it("propagates the library's unknown-token error unchanged", () => {
    const unknownToken = new RangeError("unescaped latin alphabet character");
    const spy = spyPort({
      format: () => {
        throw unknownToken;
      },
    });

    expect(() => createDateFormat(spy.port).format(date(2024, 3, 5), "yyyy-MM-ddq")).toThrow(
      unknownToken,
    );
  });
});

describe("parse", () => {
  it("parses against 1970-01-01T00:00:00.000Z", () => {
    const spy = spyPort({ parse: () => new Date(Date.UTC(2024, 2, 5)) });
    const parsed = createDateFormat(spy.port).parse("05/03/2024", "MM/dd/yyyy");

    expect(parsed).toEqual(date(2024, 3, 5));
    expect(spy.parsed).toHaveLength(1);
    expect(spy.parsed[0]!.text).toBe("05/03/2024");
    expect(spy.parsed[0]!.pattern).toBe("MM/dd/yyyy");
    expect(spy.parsed[0]!.reference.toISOString()).toBe("1970-01-01T00:00:00.000Z");
    expect(spy.parsed[0]!.reference.getTime()).toBe(0);
  });

  it("reads the civil day from the UTC fields and drops the time", () => {
    const spy = spyPort({ parse: () => new Date(Date.UTC(2024, 2, 5, 23, 59, 59, 999)) });

    expect(createDateFormat(spy.port).parse("x", "yyyy-MM-dd")).toEqual(date(2024, 3, 5));
  });

  it("returns undefined for an invalid parse without throwing", () => {
    const spy = spyPort({ parse: () => new Date(Number.NaN) });
    const format = createDateFormat(spy.port);

    expect(() => format.parse("not a date", "yyyy-MM-dd")).not.toThrow();
    expect(format.parse("not a date", "yyyy-MM-dd")).toBeUndefined();
  });

  it("returns undefined when the library's own isValid rejects the result", () => {
    const spy = spyPort({
      parse: () => new Date(Date.UTC(2024, 2, 5)),
      isValid: () => false,
    });

    expect(createDateFormat(spy.port).parse("x", "yyyy-MM-dd")).toBeUndefined();
    expect(spy.checked).toHaveLength(1);
  });

  it("returns undefined for a result that is not a Date", () => {
    const spy = spyPort({ parse: () => 0 as unknown as Date });

    expect(createDateFormat(spy.port).parse("x", "yyyy-MM-dd")).toBeUndefined();
  });

  it("round trips through a stand-in that echoes the pattern", () => {
    const format = createDateFormat(echoPort());
    const sample = [date(1970, 1, 1), date(2024, 2, 29), date(1, 1, 1)];

    for (const value of sample) {
      expect(format.parse(format.format(value, "yyyy-MM-dd"), "yyyy-MM-dd")).toEqual(value);
    }
    expect(format.parse("MM/dd/yyyy|2024-03-05", "yyyy-MM-dd")).toBeUndefined();
  });
});

describe("formatRange", () => {
  it("formats both ends with one pattern, joined by an en dash", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    const formatted = format.formatRange({ start: date(2024, 3, 5), end: date(2024, 3, 8) }, "yyyy-MM-dd");

    expect(formatted).toBe("yyyy-MM-dd:2024-03-05 – yyyy-MM-dd:2024-03-08");
    expect(spy.formatted.map((call) => call.pattern)).toEqual(["yyyy-MM-dd", "yyyy-MM-dd"]);
  });

  it("normalizes a reversed range without mutating it", () => {
    const spy = spyPort();
    const reversed = { start: date(2024, 3, 8), end: date(2024, 3, 5) };

    expect(createDateFormat(spy.port).formatRange(reversed, "yyyy-MM-dd")).toBe(
      "yyyy-MM-dd:2024-03-05 – yyyy-MM-dd:2024-03-08",
    );
    expect(reversed).toEqual({ start: date(2024, 3, 8), end: date(2024, 3, 5) });
  });

  it("rejects an invalid endpoint without delegating", () => {
    const spy = spyPort();

    expect(() =>
      createDateFormat(spy.port).formatRange({ start: date(2024, 3, 5), end: date(2024, 2, 30) }, "yyyy-MM-dd"),
    ).toThrow(RangeError);
    expect(spy.formatted).toHaveLength(0);
  });
});

describe("formatRelative", () => {
  const now = date(2024, 3, 10);

  it("uses the weekday token within a week of now, in both directions", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    expect(format.formatRelative(date(2024, 3, 10), now)).toBe("EEEE:2024-03-10");
    expect(format.formatRelative(date(2024, 3, 4), now)).toBe("EEEE:2024-03-04");
    expect(format.formatRelative(date(2024, 3, 14), now)).toBe("EEEE:2024-03-14");
    expect(spy.formatted.map((call) => call.pattern)).toEqual(["EEEE", "EEEE", "EEEE"]);
  });

  it("uses month and day from a week to the end of the same year", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    expect(format.formatRelative(date(2024, 3, 3), now)).toBe("MMM d:2024-03-03");
    expect(format.formatRelative(date(2024, 2, 29), now)).toBe("MMM d:2024-02-29");
    expect(spy.formatted.map((call) => call.pattern)).toEqual(["MMM d", "MMM d"]);
  });

  it("uses the full date in another year", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    expect(format.formatRelative(date(2023, 2, 4), now)).toBe("MMM d, yyyy:2023-02-04");
    expect(format.formatRelative(date(2025, 1, 1), now)).toBe("MMM d, yyyy:2025-01-01");
    expect(spy.formatted.map((call) => call.pattern)).toEqual(["MMM d, yyyy", "MMM d, yyyy"]);
  });

  it("lets an explicit pattern win over the distance ladder", () => {
    const spy = spyPort();
    const format = createDateFormat(spy.port);

    expect(format.formatRelative(date(2023, 2, 4), now, "yyyy-MM-dd")).toBe("yyyy-MM-dd:2023-02-04");
    expect(format.formatRelative(date(2024, 3, 9), now, "PPP")).toBe("PPP:2024-03-09");
  });

  it("rejects an invalid date or an invalid now", () => {
    const format = createDateFormat(spyPort().port);

    expect(() => format.formatRelative(date(2024, 2, 30), now)).toThrow(RangeError);
    expect(() => format.formatRelative(date(2024, 3, 9), date(2024, 2, 30))).toThrow(RangeError);
  });
});

describe("createDateFnsPort", () => {
  it("mirrors UTC fields into date-fns' local fields and back", () => {
    const seen: Date[] = [];
    const functions: DateFnsFunctions = {
      format(value) {
        seen.push(value);
        return "formatted";
      },
      parse(_text, _pattern, reference) {
        seen.push(reference);
        return new Date(2024, 2, 5);
      },
      isValid: () => true,
    };
    const port = createDateFnsPort(functions);

    expect(port.format(new Date(Date.UTC(2024, 2, 5)), "yyyy-MM-dd")).toBe("formatted");
    expect(port.parse("2024-03-05", "yyyy-MM-dd", new Date(Date.UTC(2024, 2, 4, 22, 0)))).toEqual(
      new Date(Date.UTC(2024, 2, 5)),
    );

    const formattedDate = seen[0]!;
    expect(formattedDate.getFullYear()).toBe(2024);
    expect(formattedDate.getMonth()).toBe(2);
    expect(formattedDate.getDate()).toBe(5);
    expect(formattedDate.getHours()).toBe(0);

    // The port hands date-fns local fields that mirror the UTC reference, so the
    // assertions are on local accessors: they hold in every host zone.
    const reference = seen[1]!;
    expect(reference.getFullYear()).toBe(2024);
    expect(reference.getMonth()).toBe(2);
    expect(reference.getDate()).toBe(4);
    expect(reference.getHours()).toBe(22);
    expect(reference.getMinutes()).toBe(0);
  });

  it("keeps the civil day stable whatever the host zone is", () => {
    const localPort: DateFnsFunctions = {
      format(value) {
        return `${value.getFullYear()}-${value.getMonth() + 1}-${value.getDate()}`;
      },
      parse(text) {
        const [year, month, day] = text.split("-").map(Number);
        return new Date(year!, month! - 1, day!);
      },
      isValid(value) {
        return !Number.isNaN(value.getTime());
      },
    };
    const format = createDateFormat(createDateFnsPort(localPort));

    expect(format.format(date(2024, 3, 5), "yyyy-MM-dd")).toBe("2024-3-5");
    expect(format.parse("2024-03-05", "yyyy-MM-dd")).toEqual(date(2024, 3, 5));
  });
});

describe("dateFnsAdapter", () => {
  it("does not call the loader until a function runs", () => {
    let loads = 0;
    const spy = spyPort({ format: () => "formatted" });
    const adapter = dateFnsAdapter({
      load: async () => {
        loads += 1;
        return spy.port;
      },
    });

    expect(typeof adapter.format).toBe("function");
    expect(typeof adapter.parse).toBe("function");
    expect(typeof adapter.formatRange).toBe("function");
    expect(typeof adapter.formatRelative).toBe("function");
    expect(loads).toBe(0);
  });

  it("loads once and wires all four functions through the port", async () => {
    let loads = 0;
    const spy = spyPort({
      format: () => "formatted",
      parse: () => new Date(Date.UTC(2024, 2, 5)),
    });
    const adapter = dateFnsAdapter({
      load: async () => {
        loads += 1;
        return spy.port;
      },
    });

    expect(await adapter.format(date(2024, 3, 5), "yyyy-MM-dd")).toBe("formatted");
    expect(loads).toBe(1);
    expect(await adapter.parse("x", "yyyy-MM-dd")).toEqual(date(2024, 3, 5));
    expect(await adapter.formatRange({ start: date(2024, 3, 5), end: date(2024, 3, 8) }, "yyyy-MM-dd")).toBe(
      "formatted – formatted",
    );
    expect(await adapter.formatRelative(date(2024, 3, 5), date(2024, 3, 10))).toBe("formatted");
    expect(loads).toBe(1);
  });

  it("exposes the synchronous formatter after load()", async () => {
    let loads = 0;
    const spy = spyPort({ format: () => "formatted" });
    const adapter = dateFnsAdapter({
      load: async () => {
        loads += 1;
        return spy.port;
      },
    });

    const format = await adapter.load();
    expect(format.format(date(2024, 3, 5), "yyyy-MM-dd")).toBe("formatted");
    expect(loads).toBe(1);
    expect(await adapter.load()).toBe(format);
    expect(loads).toBe(1);
  });

  it("rejects with an error that names date-fns when the library is missing", async () => {
    const missing = new Error("Cannot find module 'date-fns'");
    const adapter = dateFnsAdapter({ load: () => Promise.reject(missing) });

    const error: unknown = await adapter.load().then(
      () => undefined,
      (cause: unknown) => cause,
    );

    expect(error).toBeInstanceOf(DateFnsUnavailableError);
    expect((error as DateFnsUnavailableError).name).toBe("DateFnsUnavailableError");
    expect((error as Error).message).toMatch(/date-fns/);
    expect((error as Error).message).toMatch(/optional peer dependency/);
    expect((error as { cause?: unknown }).cause).toBe(missing);
  });

  it("rejects every function, not just load(), when the loader fails", async () => {
    const adapter = dateFnsAdapter({ load: () => Promise.reject(new Error("nope")) });

    await expect(adapter.format(date(2024, 3, 5), "yyyy-MM-dd")).rejects.toBeInstanceOf(
      DateFnsUnavailableError,
    );
    await expect(adapter.parse("x", "yyyy-MM-dd")).rejects.toBeInstanceOf(DateFnsUnavailableError);
    await expect(
      adapter.formatRange({ start: date(2024, 3, 5), end: date(2024, 3, 8) }, "yyyy-MM-dd"),
    ).rejects.toBeInstanceOf(DateFnsUnavailableError);
    await expect(adapter.formatRelative(date(2024, 3, 5), date(2024, 3, 10))).rejects.toBeInstanceOf(
      DateFnsUnavailableError,
    );
  });

  it("retries a failed load instead of caching the rejection", async () => {
    let attempts = 0;
    const spy = spyPort({ format: () => "formatted" });
    const adapter = dateFnsAdapter({
      load: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("offline");
        }
        return spy.port;
      },
    });

    await expect(adapter.format(date(2024, 3, 5), "yyyy-MM-dd")).rejects.toThrow(/date-fns/);
    expect(attempts).toBe(1);
    expect(await adapter.format(date(2024, 3, 5), "yyyy-MM-dd")).toBe("formatted");
    expect(attempts).toBe(2);
  });
});
