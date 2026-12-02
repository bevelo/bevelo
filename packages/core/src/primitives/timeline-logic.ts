// The pure logic of the `timeline` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

import type { Child } from "../description";

// A timeline: an ordered list of events, presentational by design.
//
// It owns no interaction and no clock. A time is text plus an optional ISO
// datetime for machines, and a status is both a data attribute for the
// stylesheet and a word in the item's content: colour alone would leave the
// state invisible to anyone who cannot see it.


export type TimelineStatus = "complete" | "active" | "pending" | "error";
export type TimelineOrientation = "vertical" | "horizontal";

/** One event on the timeline. */
export interface TimelineItem {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  /** A display string; when it is ISO 8601 it also becomes the datetime value. */
  readonly time?: string | undefined;
  readonly status?: TimelineStatus | undefined;
  /** Decorative content in the item's icon slot. */
  readonly icon?: readonly Child[] | undefined;
}

// ISO 8601 forms the <time> element understands: a calendar date, a local or
// zoned date-time, and a time of day. Anything else stays display text.
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/u;
const TIME_OF_DAY = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/u;

/** Whether a timeline time can be written to datetime as well as shown. */
export function isISOTime(value: string): boolean {
  const text = value.trim();
  if (DATE.test(text) || DATE_TIME.test(text)) {
    // A shape test alone accepts 2024-13-45; Date.parse is the calendar check.
    return !Number.isNaN(Date.parse(text));
  }
  const time = TIME_OF_DAY.exec(text);
  if (!time) {
    return false;
  }
  // A time of day has no date for Date.parse to check, so the ranges are.
  const hours = Number(time[1]);
  const minutes = Number(time[2]);
  const seconds = time[3] === undefined ? 0 : Number(time[3]);
  return hours < 24 && minutes < 60 && seconds < 60;
}

