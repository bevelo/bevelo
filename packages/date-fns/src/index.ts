// @ui-kit/date-fns — the breadth date-fns does better, behind the dates the kit
// already uses.
//
// docs/LIBRARY-PARITY.md §3.3: an adapter is allowed to be thin and it must keep
// the contract. The whole surface here is one narrow port — format, parse,
// isValid — so the dependency is a single import and a test can inject a
// stand-in. The parts `@ui-kit/date` owns (civil arithmetic, grids, ranges) are
// not reimplemented; a host picks the package that fits the job.
//
// date-fns is an optional peer on purpose. Importing this module must work where
// date-fns is not installed, so the import happens inside the function that
// needs it, and `dateFnsAdapter()` does no work until one of its four functions
// runs.
//
// Rejected alternative: a static `import { format, parse } from "date-fns"`.
// That makes the optional dependency mandatory, breaks tree-shaking, and turns
// a missing peer into a package that cannot even be imported. The price of the
// lazy form is that the adapter's four functions are asynchronous: a dynamic
// import cannot be awaited from a synchronous function.
//
// @stable — follows semver.

import type { CivilDate, DateRange } from "@ui-kit/date";
import { differenceInDays, isValidDate, normalizeRange } from "@ui-kit/date";

/**
 * The three date-fns operations this adapter needs.
 *
 * Dates that cross this seam are UTC-valued: the day of a civil date is read
 * and written with the `getUTC*` / `setUTC*` accessors. date-fns itself works
 * in the host's local zone (v4 only gains zones through @date-fns/tz), so the
 * built-in loader wraps it with {@link createDateFnsPort}; an injected port must
 * already follow the UTC convention.
 */
export type DateFnsPort = {
  /** Formats an instant with a date-fns token pattern. Unknown tokens throw. */
  format(date: Date, pattern: string): string;
  /** Parses `text` with `pattern`, using `reference` for the fields the text omits. */
  parse(text: string, pattern: string, reference: Date): Date;
  /** False for an Invalid Date; date-fns' own guard. */
  isValid(date: Date): boolean;
};

/**
 * The formatter the adapter exposes, shaped like the rest of `@ui-kit/date`:
 * civil dates in, strings or civil dates out, no Date and no zone at the
 * boundary.
 */
export type DateFormat = {
  /**
   * Formats a civil date with a date-fns token pattern, e.g.
   * `format({ year: 2024, month: 3, day: 5 }, "yyyy-MM-dd")` → "2024-03-05".
   *
   * The port receives a Date at UTC midnight for that civil day. An unknown
   * token is the library's error and propagates unchanged; this adapter has no
   * token vocabulary of its own to fall back to.
   *
   * @throws RangeError when the civil date is not a real day (2024-02-30), or
   * when no Date can represent it.
   */
  format(date: CivilDate, pattern: string): string;

  /**
   * Parses text with a date-fns token pattern.
   *
   * Fields are parsed against 1970-01-01T00:00:00.000Z, so a pattern without a
   * year yields that year rather than the current one — a parser whose result
   * depends on today is not testable. Time tokens are ignored: a CivilDate
   * cannot carry them.
   *
   * Undefined rather than an exception is the contract, because this runs on
   * every keystroke of a date input. An invalid *pattern* is a caller bug and
   * still throws the library's error, for the same reason `format` does.
   */
  parse(text: string, pattern: string): CivilDate | undefined;

  /**
   * Formats both ends of an inclusive range with one pattern, joined by an en
   * dash ("2024-03-05 – 2024-03-08").
   *
   * The range is normalized first, so a reversed selection still renders in
   * chronological order: that input is what a pointer drag produces before the
   * user has dragged far enough.
   */
  formatRange(range: DateRange, pattern: string): string;

  /**
   * Formats a date with a pattern chosen from its distance to `now`: the
   * weekday within a week, month and day within the same year, the full date
   * otherwise. An explicit `pattern` always wins.
   *
   * The port can format tokens but carries no locale data for words like
   * "yesterday", and DateFnsPort deliberately has no locale parameter, so this
   * expresses "relative" as pattern choice rather than as a phrase. Rejected
   * alternative: hard-coded English phrases, which would make the adapter's
   * output untranslatable and would disagree with `@ui-kit/date`'s Intl-based
   * `formatRelative`.
   */
  formatRelative(date: CivilDate, now: CivilDate, pattern?: string): string;
};

const RELATIVE_PATTERNS = {
  /** A date inside the current week is identified by its weekday. */
  week: "EEEE",
  /** Same year: month and day are enough. */
  year: "MMM d",
  /** Another year: the year is the distinguishing field. */
  other: "MMM d, yyyy",
} as const;

/** Exactly seven days away is outside the week, hence the strict comparison. */
const RELATIVE_WEEK_DAYS = 7;

/**
 * Builds the formatter over an injected port.
 *
 * This is the seam the tests use: everything the adapter decides (UTC midnight,
 * normalization, undefined on invalid input) is visible here, with the library
 * mocked out.
 */
export function createDateFormat(port: DateFnsPort): DateFormat {
  return {
    format(date, pattern) {
      return port.format(utcMidnight(date), pattern);
    },

    parse(text, pattern) {
      return civilDateOf(port, port.parse(text, pattern, new Date(0)));
    },

    formatRange(range, pattern) {
      const normalized = normalizeRange(range);
      const start = port.format(utcMidnight(normalized.start), pattern);
      const end = port.format(utcMidnight(normalized.end), pattern);
      return `${start} – ${end}`;
    },

    formatRelative(date, now, pattern) {
      assertCivilDate(date);
      assertCivilDate(now);
      return port.format(utcMidnight(date), pattern ?? relativePattern(date, now));
    },
  };
}

/**
 * A Date at UTC midnight for the civil day.
 *
 * `setUTCFullYear` rather than `Date.UTC` because the latter maps years 0..99
 * to 1900..1999: a calendar that can show 0024-03-05 must not silently format
 * 1924. And UTC rather than the host zone because a civil date is a day, not an
 * instant; the host zone would show the previous or next day for a third of the
 * planet.
 */
function utcMidnight(date: CivilDate): Date {
  assertCivilDate(date);
  const instant = new Date(0);
  instant.setUTCFullYear(date.year, date.month - 1, date.day);
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError(`Civil date cannot be represented as a Date: ${JSON.stringify(date)}`);
  }
  return instant;
}

function assertCivilDate(value: CivilDate): void {
  if (!isValidDate(value)) {
    throw new RangeError(`Invalid civil date: ${JSON.stringify(value)}`);
  }
}

/** The civil day a parsed Date names, or undefined when the library rejected it. */
function civilDateOf(port: DateFnsPort, value: Date): CivilDate | undefined {
  if (!(value instanceof Date) || !port.isValid(value) || Number.isNaN(value.getTime())) {
    return undefined;
  }
  return { year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate() };
}

function relativePattern(date: CivilDate, now: CivilDate): string {
  const distance = Math.abs(differenceInDays(now, date));
  if (distance < RELATIVE_WEEK_DAYS) {
    return RELATIVE_PATTERNS.week;
  }
  return date.year === now.year ? RELATIVE_PATTERNS.year : RELATIVE_PATTERNS.other;
}

/**
 * The functions the built-in port needs from a date-fns-shaped module.
 *
 * Same three names as {@link DateFnsPort} but with date-fns' own convention:
 * the fields are local, not UTC.
 */
export type DateFnsFunctions = {
  format(date: Date, pattern: string): string;
  parse(text: string, pattern: string, reference: Date): Date;
  isValid(date: Date): boolean;
};

/**
 * Adapts date-fns' local-zone functions to the UTC-valued {@link DateFnsPort}.
 *
 * date-fns reads local fields (`format` calls getFullYear/getDate) and `parse`
 * returns local midnight, while this adapter hands the port a Date at UTC
 * midnight so the civil day is independent of where the code runs. Without the
 * mirror, a host west of UTC would format 2024-03-05 as 2024-03-04 — the same
 * class of bug that made @ui-kit/date store three integers instead of an
 * instant. Exported because the mirror is the one piece of the real loader that
 * needs proving, and because a host that already bundles date-fns can wire the
 * port from it directly.
 */
export function createDateFnsPort(functions: DateFnsFunctions): DateFnsPort {
  return {
    format(date, pattern) {
      return functions.format(localFields(date), pattern);
    },
    parse(text, pattern, reference) {
      const parsed = functions.parse(text, pattern, localFields(reference));
      return parsed instanceof Date && !Number.isNaN(parsed.getTime())
        ? utcFields(parsed)
        : parsed;
    },
    isValid(date) {
      return functions.isValid(date);
    },
  };
}

/** A Date whose local fields are the UTC fields of `date`. */
function localFields(date: Date): Date {
  const mirrored = new Date(0);
  mirrored.setFullYear(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  mirrored.setHours(
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  );
  return mirrored;
}

/** A Date whose UTC fields are the local fields of `date`. */
function utcFields(date: Date): Date {
  const mirrored = new Date(0);
  mirrored.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  mirrored.setUTCHours(
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
  return mirrored;
}

/**
 * Reported — as a rejection, since every adapter function is asynchronous —
 * when the built-in loader cannot produce a port, which in practice means
 * date-fns is not installed.
 *
 * It is an error class rather than a plain Error so a host can tell "date-fns
 * is missing, fall back to `@ui-kit/date`" apart from an unknown-token bug in
 * its own patterns. The message names date-fns and says how to install it,
 * because the alternative is a bare "Cannot find module 'date-fns'" from a
 * stack frame the host did not write.
 */
export class DateFnsUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DateFnsUnavailableError";
  }
}

const INSTALL_HINT =
  'date-fns is an optional peer dependency (>= 4): install it with "pnpm add date-fns", or inject your own port with dateFnsAdapter({ load }).';

function unavailable(cause: unknown): DateFnsUnavailableError {
  if (cause instanceof DateFnsUnavailableError) {
    return cause;
  }
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new DateFnsUnavailableError(
    `@ui-kit/date-fns could not load date-fns: ${detail}. ${INSTALL_HINT}`,
    { cause },
  );
}

/** Options for {@link dateFnsAdapter}. */
export type DateFnsAdapterOptions = {
  /**
   * Replaces the dynamic import of date-fns: tests inject a stand-in, and a host
   * with a pre-bundled copy of the library wires its own port.
   *
   * Called at most once per successful load, and never before a function runs.
   * A rejection is not memoized, so a host that installs date-fns and calls
   * again recovers without rebuilding the adapter.
   */
  load?: () => Promise<DateFnsPort>;
};

/**
 * The same four operations as {@link DateFormat}, plus the loader that resolves
 * them, but asynchronous: date-fns is imported on first use, and a dynamic
 * import cannot be awaited synchronously.
 */
export type DateFnsAdapter = {
  /** Resolves date-fns once (idempotent) and returns the synchronous formatter. */
  load(): Promise<DateFormat>;
  format(date: CivilDate, pattern: string): Promise<string>;
  parse(text: string, pattern: string): Promise<CivilDate | undefined>;
  formatRange(range: DateRange, pattern: string): Promise<string>;
  formatRelative(date: CivilDate, now: CivilDate, pattern?: string): Promise<string>;
};

/**
 * The adapter over the real date-fns, resolved lazily.
 *
 * `dateFnsAdapter()` itself touches nothing: the dynamic import happens when one
 * of the four functions (or `load()`) is called. When date-fns is not installed,
 * the first call rejects with {@link DateFnsUnavailableError} naming date-fns —
 * importing this module still succeeds, which is what makes the peer optional.
 */
export function dateFnsAdapter(options: DateFnsAdapterOptions = {}): DateFnsAdapter {
  const openPort = options.load ?? loadDateFns;
  let loaded: Promise<DateFormat> | undefined;

  const load = (): Promise<DateFormat> => {
    loaded ??= openPort()
      .then((port) => createDateFormat(port))
      .catch((cause: unknown) => {
        loaded = undefined;
        throw unavailable(cause);
      });
    return loaded;
  };

  return {
    load,
    format: (date, pattern) => load().then((format) => format.format(date, pattern)),
    parse: (text, pattern) => load().then((format) => format.parse(text, pattern)),
    formatRange: (range, pattern) => load().then((format) => format.formatRange(range, pattern)),
    formatRelative: (date, now, pattern) =>
      load().then((format) => format.formatRelative(date, now, pattern)),
  };
}

/**
 * Resolves date-fns through a dynamic import and wraps it in the UTC port.
 *
 * The specifier is a variable on purpose: a literal would make TypeScript
 * require date-fns' types at typecheck time, i.e. require the optional peer to
 * be installed. `@vite-ignore` keeps a bundler from trying to resolve it ahead
 * of the runtime that actually has it.
 */
async function loadDateFns(): Promise<DateFnsPort> {
  const moduleName = "date-fns";
  const loaded: unknown = await import(/* @vite-ignore */ moduleName);
  if (!isDateFnsFunctions(loaded)) {
    throw new TypeError(
      "@ui-kit/date-fns: the date-fns module does not export format/parse/isValid",
    );
  }
  return createDateFnsPort(loaded);
}

function isDateFnsFunctions(value: unknown): value is DateFnsFunctions {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.format === "function" &&
    typeof candidate.parse === "function" &&
    typeof candidate.isValid === "function"
  );
}
