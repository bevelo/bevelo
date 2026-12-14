// A segmented date (and date-time) field: one editable segment per part of the
// locale's format, typed digit by digit and stepped with the arrows.
//
// The values live in one record, `DateSegmentValues`, with `null` for a
// segment nobody has filled yet. A value is reportable once year, month and day
// are all set; its ISO text carries the time at the requested granularity. The
// segments come from `Intl.DateTimeFormat.formatToParts`, so their order and
// literals follow the locale.
//
// `dateSegmentKey` is the whole keyboard contract as a pure reducer: it takes
// the values, the segment that has focus and the digits typed into it so far,
// and returns the next values, the next digit buffer and which way focus moves.
// Every adapter wires the same reducer to its own inputs.
//
// Internal module: not a public subpath.

import { parseDate } from "@bevelo/date";
import type { CivilDate } from "@bevelo/date";

/** How much of a date-time a segmented field edits. */
export type DateGranularity = "day" | "hour" | "minute" | "second";

/** Days a segmented field marks invalid: a predicate over ISO day text, or weekdays (0 is Sunday). */
export type DateUnavailable =
  | ((isoDate: string) => boolean)
  | { readonly weekday?: readonly number[] | undefined };

/** The kinds of segment a format produces. */
export type DateSegmentType =
  | "month"
  | "day"
  | "year"
  | "hour"
  | "minute"
  | "second"
  | "dayPeriod"
  | "literal";

/** One segment of a segmented field, as a renderer needs it. */
export interface DateSegment {
  /** Stable key: the type and its occurrence, e.g. `literal-1`. */
  readonly key: string;
  readonly type: DateSegmentType;
  /** False for a literal (a separator the user does not edit). */
  readonly editable: boolean;
  /** The text the segment shows; empty while unset. */
  readonly text: string;
  readonly placeholder: string;
  readonly value: number | string | null;
}

/** What a segmented field holds: each part, or `null` while unset. */
export interface DateSegmentValues {
  readonly year: number | null;
  readonly month: number | null;
  readonly day: number | null;
  readonly hour: number | null;
  readonly minute: number | null;
  readonly second: number | null;
}

/** Digits typed into one segment so far. */
export interface DateSegmentBuffer {
  readonly type: string;
  readonly text: string;
}

export const EMPTY_DATE_SEGMENTS: DateSegmentValues = {
  year: null,
  month: null,
  day: null,
  hour: null,
  minute: null,
  second: null,
};

export const EMPTY_SEGMENT_BUFFER: DateSegmentBuffer = { type: "", text: "" };

const SEGMENT_PLACEHOLDERS: Readonly<Record<string, string>> = {
  month: "mm",
  day: "dd",
  year: "yyyy",
  hour: "hh",
  minute: "mm",
  second: "ss",
  dayPeriod: "AM",
};

/** Reads a civil date or `YYYY-MM-DD[THH:MM[:SS]]` text; anything else is empty. */
export function parseDateSegments(raw: unknown): DateSegmentValues {
  if (raw === null || raw === undefined || raw === "") return EMPTY_DATE_SEGMENTS;
  if (typeof raw === "object" && "year" in raw) {
    const date = raw as CivilDate;
    return { year: date.year, month: date.month, day: date.day, hour: 0, minute: 0, second: 0 };
  }
  if (typeof raw !== "string") return EMPTY_DATE_SEGMENTS;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/u.exec(raw.trim());
  if (!match) return EMPTY_DATE_SEGMENTS;
  const at = (index: number): number | null => (match[index] === undefined ? null : Number(match[index]));
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: at(4),
    minute: at(5),
    second: at(6),
  };
}

const pad = (value: number, width = 2): string => String(value).padStart(width, "0");

/** The ISO text the values spell at a granularity, or `null` until the date is complete. */
export function dateSegmentsIso(values: DateSegmentValues, granularity: DateGranularity): string | null {
  if (values.year === null || values.month === null || values.day === null) return null;
  const date = `${pad(values.year, 4)}-${pad(values.month)}-${pad(values.day)}`;
  if (granularity === "day") return date;
  const time = `${pad(values.hour ?? 0)}:${pad(values.minute ?? 0)}`;
  if (granularity === "hour" || granularity === "minute") return `${date}T${time}`;
  return `${date}T${time}:${pad(values.second ?? 0)}`;
}

/** Whether the hour shows 1..12 with a day period: the explicit cycle, else en-US. */
export function dateSegmentsHour12(hourCycle: 12 | 24 | undefined, locale: string): boolean {
  if (hourCycle === 12) return true;
  if (hourCycle === 24) return false;
  return locale === "en-US";
}

interface DateSegmentTemplatePart {
  readonly key: string;
  readonly type: DateSegmentType;
  readonly editable: boolean;
  readonly literalText: string;
  readonly placeholder: string;
}

const PROBE_DATE = new Date(Date.UTC(2026, 10, 2, 14, 30, 45));
const segmentTemplates = /* @__PURE__ */ new Map<string, readonly DateSegmentTemplatePart[]>();

function segmentTemplateFor(
  locale: string,
  granularity: DateGranularity,
  hour12: boolean,
): readonly DateSegmentTemplatePart[] {
  const cacheKey = `${locale}|${granularity}|${hour12 ? 1 : 0}`;
  const cached = segmentTemplates.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(granularity === "day"
      ? {}
      : {
          hour: "2-digit",
          minute: "2-digit",
          ...(granularity === "second" ? { second: "2-digit" } : {}),
          hour12,
        }),
  });
  const seen = new Map<string, number>();
  const template: DateSegmentTemplatePart[] = [];
  for (const part of format.formatToParts(PROBE_DATE)) {
    const count = seen.get(part.type) ?? 0;
    seen.set(part.type, count + 1);
    const key = `${part.type}-${count}`;
    if (part.type === "literal") {
      template.push({ key, type: "literal", editable: false, literalText: part.value, placeholder: "" });
      continue;
    }
    const type = part.type as DateSegmentType;
    if (!(type in SEGMENT_PLACEHOLDERS)) continue;
    template.push({
      key,
      type,
      editable: true,
      literalText: "",
      placeholder: SEGMENT_PLACEHOLDERS[type] ?? "",
    });
  }
  segmentTemplates.set(cacheKey, template);
  return template;
}

/** The segments of a locale's format, filled from the values. */
export function dateSegmentList(
  values: DateSegmentValues,
  options: { readonly locale: string; readonly granularity: DateGranularity; readonly hour12: boolean },
): readonly DateSegment[] {
  const { locale, granularity, hour12 } = options;
  const template = segmentTemplateFor(locale, granularity, hour12);
  const out = Array.from<DateSegment>({ length: template.length });
  for (let i = 0; i < template.length; i += 1) {
    const part = template[i]!;
    if (!part.editable) {
      out[i] = {
        key: part.key,
        type: "literal",
        editable: false,
        text: part.literalText,
        placeholder: "",
        value: part.literalText,
      };
      continue;
    }
    let value: number | string | null = null;
    let text = "";
    if (part.type === "dayPeriod") {
      if (values.hour !== null) value = text = values.hour >= 12 ? "PM" : "AM";
    } else {
      const raw = values[part.type as Exclude<DateSegmentType, "dayPeriod" | "literal">];
      if (raw !== null) {
        value = raw;
        const shown = part.type === "hour" && hour12 ? raw % 12 || 12 : raw;
        text = pad(shown, part.type === "year" ? 4 : 2);
      }
    }
    out[i] = {
      key: part.key,
      type: part.type,
      editable: true,
      text,
      placeholder: part.placeholder,
      value,
    };
  }
  return out;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** What a key does to a segmented field. */
export interface DateSegmentKeyResult {
  readonly values: DateSegmentValues;
  readonly buffer: DateSegmentBuffer;
  /** Where focus goes: the previous editable segment, stays, or the next one. */
  readonly move: -1 | 0 | 1;
  /** Whether the values changed (the adapter commits them). */
  readonly changed: boolean;
}

/**
 * The keyboard contract of one segment: ArrowLeft/ArrowRight move between
 * segments, ArrowUp/ArrowDown step with wrapping (the day period flips AM/PM),
 * Backspace/Delete empty the segment, and digits type into it, advancing once
 * the segment cannot take another digit. Returns `undefined` for a key the
 * segment leaves alone; the adapter prevents the default for any other key.
 */
export function dateSegmentKey(
  values: DateSegmentValues,
  type: DateSegmentType,
  key: string,
  buffer: DateSegmentBuffer,
  hour12: boolean,
): DateSegmentKeyResult | undefined {
  const unchanged = (move: -1 | 0 | 1, next = buffer): DateSegmentKeyResult => ({
    values,
    buffer: next,
    move,
    changed: false,
  });
  const set = (next: DateSegmentValues, nextBuffer: DateSegmentBuffer, move: -1 | 0 | 1 = 0) => ({
    values: next,
    buffer: nextBuffer,
    move,
    changed: true,
  });
  if (type === "literal") return undefined;
  if (key === "ArrowLeft") return unchanged(-1, EMPTY_SEGMENT_BUFFER);
  if (key === "ArrowRight") return unchanged(1, EMPTY_SEGMENT_BUFFER);
  if (key === "Backspace" || key === "Delete") {
    if (type === "dayPeriod") return unchanged(0, EMPTY_SEGMENT_BUFFER);
    return set({ ...values, [type]: null }, EMPTY_SEGMENT_BUFFER);
  }
  const year = values.year ?? 2026;
  const month = values.month ?? 1;
  if (key === "ArrowUp" || key === "ArrowDown") {
    const direction = key === "ArrowUp" ? 1 : -1;
    const wrap = (value: number, size: number): number => (((value % size) + size) % size);
    if (type === "dayPeriod") {
      return set({ ...values, hour: ((values.hour ?? 9) + 12) % 24 }, EMPTY_SEGMENT_BUFFER);
    }
    let next = 0;
    if (type === "year") next = Math.max(1, Math.min(9999, year + direction));
    else if (type === "month") next = wrap(month - 1 + direction, 12) + 1;
    else if (type === "day") {
      const size = daysInMonth(year, month);
      next = wrap((values.day ?? 1) - 1 + direction, size) + 1;
    } else if (type === "hour") next = wrap((values.hour ?? 0) + direction, 24);
    else next = wrap((values[type] ?? 0) + direction, 60);
    return set({ ...values, [type]: next }, EMPTY_SEGMENT_BUFFER);
  }
  if (!/^\d$/u.test(key) || type === "dayPeriod") return undefined;
  const width = type === "year" ? 4 : 2;
  const max =
    type === "year"
      ? 9999
      : type === "month"
        ? 12
        : type === "day"
          ? daysInMonth(year, month)
          : type === "hour"
            ? hour12
              ? 12
              : 23
            : 59;
  const typed = buffer.type === type ? buffer.text + key : key;
  let number = Number(typed);
  let nextBuffer: DateSegmentBuffer = { type, text: typed };
  if (number > max && typed.length > 1) {
    nextBuffer = { type, text: key };
    number = Number(key);
  }
  const min = type === "month" || type === "day" || (type === "hour" && hour12) ? 1 : 0;
  const stored =
    type === "hour" && hour12
      ? (values.hour ?? 0) >= 12
        ? (number % 12) + 12
        : number % 12
      : Math.max(min, Math.min(max, number));
  const full = nextBuffer.text.length >= width || (width === 2 && Number(nextBuffer.text) * 10 > max);
  return set({ ...values, [type]: stored }, full ? EMPTY_SEGMENT_BUFFER : nextBuffer, full ? 1 : 0);
}

/** Whether a day (the date part of ISO text) is unavailable. */
export function isDateUnavailable(iso: string | null, unavailable: DateUnavailable | undefined): boolean {
  if (!iso || !unavailable) return false;
  const day = iso.slice(0, 10);
  if (typeof unavailable === "function") return unavailable(day);
  if (unavailable.weekday === undefined || unavailable.weekday.length === 0) return false;
  const date = parseDate(day);
  if (!date) return false;
  return unavailable.weekday.includes(new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay());
}

/** Whether a segmented field's value is out of bounds or unavailable. */
export function dateSegmentsInvalid(
  iso: string | null,
  options: {
    readonly min?: CivilDate | string | undefined;
    readonly max?: CivilDate | string | undefined;
    readonly unavailable?: DateUnavailable | undefined;
  },
): boolean {
  if (iso === null) return false;
  const day = iso.slice(0, 10);
  const bound = (value: CivilDate | string | undefined): string | undefined =>
    value === undefined
      ? undefined
      : typeof value === "string"
        ? value.slice(0, 10)
        : `${pad(value.year, 4)}-${pad(value.month)}-${pad(value.day)}`;
  const min = bound(options.min);
  const max = bound(options.max);
  return Boolean((min && day < min) || (max && day > max)) || isDateUnavailable(iso, options.unavailable);
}
