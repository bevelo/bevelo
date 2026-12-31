// Dates written inside a sentence, in English and Chinese.
//
// pattern reads a field that holds one date and nothing else. This module reads a
// line of prose ("Send the draft tomorrow at 3pm", "明天下午3点交稿") and says which
// words are the day, the time and the repeat, so an editor can highlight them and
// take them out of the title.
//
// @stable

import { addDays, compare, startOfWeek } from "./arithmetic";
import { type CivilDate, type CivilTime, dayOfWeek, isValidDate, type Weekday } from "./civil";

/** How often something written as "every …" comes back. */
export type RepeatWords =
  | { every: "day" }
  | { every: "weekday" }
  | { every: "week"; weekday: Weekday }
  | { every: "month"; day: number };

/** The words that were read, as offsets into the text. */
export type DateWordsSpan = {
  kind: "date" | "time" | "repeat";
  start: number;
  end: number;
  text: string;
};

/** What a line says about when. `spans` is in reading order and never overlaps. */
export type DateWords = {
  date?: CivilDate;
  time?: CivilTime;
  repeat?: RepeatWords;
  spans: DateWordsSpan[];
};

/** Options for `readDateWords`. */
export type ReadDateWordsOptions = {
  /** The day "today" and "Friday" are counted from. */
  today: CivilDate;
  /**
   * Whether "every Monday" is read. Off by default: a host that cannot repeat
   * then leaves those words alone instead of reading "Monday" as one day.
   */
  repeats?: boolean;
  /** Parts of the text the host has read itself. Nothing is read inside them. */
  taken?: readonly { start: number; end: number }[];
  /** Returns true for words to leave as text, such as ones the person put back. */
  skip?: (words: string) => boolean;
};

const DAY_WORDS: Readonly<Record<string, number>> = {
  today: 0,
  tod: 0,
  tonight: 0,
  tomorrow: 1,
  tmr: 1,
  今天: 0,
  今日: 0,
  今晚: 0,
  明天: 1,
  明日: 1,
  明晚: 1,
  后天: 2,
  大后天: 3,
};
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const HAN_DIGITS = "零一二三四五六七八九";
const HAN_WEEKDAYS = "日一二三四五六";

const HAN_NUMBER = "[一二两三四五六七八九十]{1,3}";
const HAN_WEEK = "(?:周|星期|礼拜)";
const FULL_DAY = "sunday|monday|tuesday|wednesday|thursday|friday|saturday";
const EN_START = String.raw`(?<![\p{L}\p{N}'’/.:-])`;
const EN_END = String.raw`(?![\p{L}\p{N}'’]|[-/:.]\p{N})`;
// "today's notes" in Chinese is 今天的…: the day describes a thing, it is not when.
const NOT_OWNED = "(?!的)";
// 周报, 周日报告, 周刊 are a weekly report and a magazine, not a day.
const NOT_A_REPORT = "(?![报记刊])";
const NOT_A_RANGE = String.raw`(?!\s*[-–~到至]\s*[\d一二两三四五六七八九十])`;
const PART_OF_DAY = "凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|(?<![今明])晚";

const pattern = (source: string): RegExp => new RegExp(source, "giu");

const REPEATS = [
  pattern(`每(?:天|日)${NOT_OWNED}`),
  pattern(`每个?工作日${NOT_OWNED}`),
  pattern(`每个?${HAN_WEEK}(?<han>[一二三四五六日天])${NOT_A_REPORT}${NOT_OWNED}`),
  pattern(String.raw`每个?月(?<day>\d{1,2})[日号]?(?![\d个])${NOT_OWNED}`),
  pattern(`${EN_START}(?:every day|daily)${EN_END}`),
  pattern(`${EN_START}every weekday${EN_END}`),
  pattern(`${EN_START}every (?<en>${FULL_DAY})${EN_END}`),
];
const DATES = [
  pattern(`(?:大后天|今天|今日|今晚|明天|明日|明晚|后天)${NOT_OWNED}`),
  pattern(
    `(?<![上每])(?<week>下下|下|这|本)?个?${HAN_WEEK}(?<han>[一二三四五六日天])${NOT_A_REPORT}${NOT_OWNED}`,
  ),
  pattern(
    String.raw`(?<!\d)(?:(?<year>\d{4})年)?(?<month>\d{1,2})月(?<day>\d{1,2})[日号]${NOT_OWNED}`,
  ),
  pattern(String.raw`(?<!\d)(?<days>\d{1,3})天后${NOT_OWNED}`),
  pattern(
    String.raw`(?<![\p{L}\p{N}/-])(?<year>20\d{2})-(?<month>\d{1,2})-(?<day>\d{1,2})(?![\d/-])`,
  ),
  pattern(`${EN_START}(?:(?:by|on) )?(?<word>today|tonight|tomorrow)${EN_END}`),
  pattern(`${EN_START}(?:(?:by|on) )?(?<next>next )?(?<en>${FULL_DAY})${EN_END}`),
  pattern(
    String.raw`${EN_START}(?:(?:by|on) )?(?<mon>${MONTHS.join("|")})[a-z]* (?<day>\d{1,2})(?:st|nd|rd|th)?${EN_END}`,
  ),
];
// "sat" and "sun" are also words, so the short forms count only at the end of the line.
const SHORT_DATES = [pattern(String.raw`(?<!\S)(?<word>tod|tmr|${WEEKDAYS.join("|")})(?!\S)`)];
const TIMES = [
  pattern(
    String.raw`(?<part>${PART_OF_DAY})?(?<hour>\d{1,2}|${HAN_NUMBER})(?:点钟?(?<half>半)?(?:(?<minute>\d{1,2})分?)?(?!\d)|[:：](?<clock>\d{2})(?!\d))${NOT_A_RANGE}`,
  ),
  pattern(
    String.raw`${EN_START}(?:at )?(?<hour>\d{1,2})(?::(?<clock>\d{2}))? ?(?<meridiem>am|pm)${EN_END}`,
  ),
];

const hanWeekday = (han: string): number => (han === "天" ? 0 : HAN_WEEKDAYS.indexOf(han));
const enWeekday = (name: string): number => WEEKDAYS.indexOf(name.slice(0, 3).toLowerCase());

/** A date with no year is the next one: "Jan 5" written in December is next January. */
function calendarDay(
  today: CivilDate,
  month: number,
  day: number,
  year?: number,
): CivilDate | undefined {
  const written = { year: year ?? today.year, month, day };
  const past = year === undefined && isValidDate(written) && compare(written, today) < 0;
  const date = past ? { ...written, year: today.year + 1 } : written;
  return isValidDate(date) ? date : undefined;
}

/** A bare weekday is the next one after today; "this" and "next" count Monday-first weeks. */
function weekdayFrom(today: CivilDate, weekday: number, week?: string): CivilDate {
  if (!week) return addDays(today, (weekday - dayOfWeek(today) + 7) % 7 || 7);
  const weeks = week === "下下" ? 2 : week === "下" ? 1 : 0;
  return addDays(startOfWeek(today, 1), ((weekday + 6) % 7) + weeks * 7);
}

function dateOf(match: RegExpMatchArray, today: CivilDate): CivilDate | undefined {
  const { week, han, year, month, day, days, word, next, en, mon } = match.groups ?? {};
  if (han) return weekdayFrom(today, hanWeekday(han), week);
  if (days) return addDays(today, Number(days));
  if (mon) return calendarDay(today, MONTHS.indexOf(mon.toLowerCase()) + 1, Number(day));
  if (month) return calendarDay(today, Number(month), Number(day), year ? Number(year) : undefined);
  if (en) return weekdayFrom(today, enWeekday(en), next ? "下" : undefined);
  const plain = (word ?? match[0]).toLowerCase();
  const offset = DAY_WORDS[plain];
  return offset === undefined ? weekdayFrom(today, enWeekday(plain)) : addDays(today, offset);
}

function numberOf(text: string): number {
  if (/^\d+$/.test(text)) return Number(text);
  const digit = (han: string | undefined): number =>
    han ? (han === "两" ? 2 : HAN_DIGITS.indexOf(han)) : 0;
  if (!text.includes("十")) return digit(text);
  const [tens, ones] = text.split("十");
  return (tens ? digit(tens) : 1) * 10 + digit(ones);
}

function timeOf(match: RegExpMatchArray, evening: boolean): CivilTime | undefined {
  const { part, hour: written, half, minute, clock, meridiem } = match.groups ?? {};
  let hour = numberOf(written ?? "");
  const minutes = half ? 30 : Number(minute ?? clock ?? 0);
  if (meridiem) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (meridiem.toLowerCase() === "pm" ? 12 : 0);
  } else if (evening || part === "晚上" || part === "晚") {
    hour = hour === 12 ? 0 : hour < 12 ? hour + 12 : hour;
  } else if (part === "下午" || part === "傍晚" || (part === "中午" && hour < 3)) {
    if (hour < 12) hour += 12;
  } else if (part === "凌晨" && hour === 12) {
    hour = 0;
  }
  return hour < 24 && minutes < 60
    ? { hour, minute: minutes, second: 0, millisecond: 0 }
    : undefined;
}

function repeatOf(match: RegExpMatchArray): RepeatWords | undefined {
  const { han, day, en } = match.groups ?? {};
  if (han) return { every: "week", weekday: hanWeekday(han) as Weekday };
  if (en) return { every: "week", weekday: enWeekday(en) as Weekday };
  if (day) {
    const written = Number(day);
    return written >= 1 && written <= 31 ? { every: "month", day: written } : undefined;
  }
  return { every: /工作日|weekday/i.test(match[0]) ? "weekday" : "day" };
}

/**
 * Reads when something is from the words of a line, in English and Chinese.
 *
 * At most one day, one time and one repeat are read, the first of each. Words
 * that only look like a date stay text: "整理今天的会议纪要" and "Review today's
 * notes" describe the notes, "提3点建议" counts suggestions, "3点到5点" is a range.
 * A time with no part of the day counts only right after the day or standing
 * alone. A time with no day is returned without one; what day it means is the
 * host's decision.
 *
 * @example
 * const today = { year: 2026, month: 12, day: 31 };
 * readDateWords("明天下午3点交稿", { today });
 * // { date: { year: 2027, month: 1, day: 1 }, time: { hour: 15, … },
 * //   spans: [{ kind: "date", text: "明天", … }, { kind: "time", text: "下午3点", … }] }
 */
export function readDateWords(text: string, options: ReadDateWordsOptions): DateWords {
  const { repeats = false, skip, taken = [], today } = options;
  const spans: DateWordsSpan[] = [];
  const blocked = [...taken];
  const isFree = (start: number, end: number): boolean =>
    [...spans, ...blocked].every((part) => end <= part.start || start >= part.end);

  function first<Value>(
    kind: DateWordsSpan["kind"],
    shapes: readonly RegExp[],
    valueOf: (match: RegExpMatchArray, start: number, end: number) => Value | undefined,
  ): Value | undefined {
    const matches = shapes
      .flatMap((shape) => [...text.matchAll(shape)])
      .sort((a, b) => a.index - b.index);
    for (const match of matches) {
      const start = match.index;
      const end = start + match[0].length;
      if (skip?.(match[0]) || !isFree(start, end)) continue;
      const value = valueOf(match, start, end);
      if (value === undefined) continue;
      spans.push({ kind, start, end, text: match[0] });
      return value;
    }
    return undefined;
  }

  const repeat = repeats ? first("repeat", REPEATS, repeatOf) : undefined;
  if (!repeat) {
    for (const match of REPEATS.flatMap((shape) => [...text.matchAll(shape)])) {
      blocked.push({ start: match.index, end: match.index + match[0].length });
    }
  }

  let date = repeat ? undefined : first("date", DATES, (match) => dateOf(match, today));
  const day = spans[0];
  const evening = day !== undefined && /[今明]晚|tonight/i.test(day.text);
  const time = first("time", TIMES, (match, start, end) => {
    const afterDay = day !== undefined && start >= day.end && !text.slice(day.end, start).trim();
    const alone = !text[start - 1]?.trim() && !text[end]?.trim();
    const { meridiem, part } = match.groups ?? {};
    return part || meridiem || afterDay || alone ? timeOf(match, evening && afterDay) : undefined;
  });
  if (!repeat && !date) {
    date = first("date", SHORT_DATES, (match, _start, end) =>
      isBlankAfter(end) ? dateOf(match, today) : undefined,
    );
  }

  return {
    ...(date ? { date } : {}),
    ...(time ? { time } : {}),
    ...(repeat ? { repeat } : {}),
    spans: spans.sort((a, b) => a.start - b.start),
  };

  function isBlankAfter(from: number): boolean {
    const rest = text.split("");
    for (const part of [...spans, ...taken]) rest.fill(" ", part.start, part.end);
    return !rest.slice(from).join("").replace(/[，,、：:；;。]/g, "").trim();
  }
}
