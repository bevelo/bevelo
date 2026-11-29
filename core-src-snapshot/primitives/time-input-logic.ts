// The pure logic of the `time-input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// Two spinbuttons for a wall-clock time, or one text field that spells it.
//
// The component owns the *text* in its fields, not the time: "0" in the hour
// spinbutton is a half-typed "09", and snapping it to "00" under the caret is
// how time inputs get their reputation. A value is reported only when both
// fields parse, and blur settles whatever was typed. Sixty minutes and
// twenty-four hours wrap while stepping, because a time of day is a circle.
//
// A time has no date, so there is no clock here either: nothing is initialised
// from Date, and an absent value renders as two empty spinbuttons.
//
// @stable — follows semver.


/** A wall-clock time of day. */
export type TimeValue = {
  hour: number;
  minute: number;
};

/** The minute increments the spinbuttons step through. */
export const MINUTE_STEPS = [1, 5, 15] as const;

const pad = (value: number): string => String(value).padStart(2, "0");

/** The number a 12-hour clock shows for an hour. */
export function displayHour(hour: number, hour12: boolean): number {
  if (!hour12) {
    return hour;
  }
  return ((hour + 11) % 12) + 1;
}

/** Wraps an integer into 0..modulus-1, including negatives. */
function wrap(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/** A whole number 0..max, or undefined for anything else. */
function parseField(value: string, max: number): number | undefined {
  const trimmed = value.trim();
  if (!/^\d{1,2}$/.test(trimmed)) {
    return undefined;
  }
  const number = Number(trimmed);
  return number <= max ? number : undefined;
}

function clampField(value: string, min: number, max: number): number {
  const number = Number(value.trim());
  if (!Number.isFinite(number)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

function sanitiseStep(value: number): number {
  return value === 5 || value === 15 ? value : 1;
}

/** Parses the single field's "H:MM" text, with an optional AM/PM suffix. */
function parseSingle(text: string): TimeValue | undefined {
  const match = /^(\d{1,2}):(\d{1,2})(?:\s*([ap])\.?m?\.?)?$/i.exec(text.trim());
  if (match === null) {
    return undefined;
  }
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const suffix = (match[3] ?? "").toLowerCase();
  if (minute > 59 || !Number.isInteger(hour) || !Number.isInteger(minute)) {
    return undefined;
  }
  if (suffix !== "") {
    if (hour > 12) {
      return undefined;
    }
    hour = suffix === "a" ? (hour === 12 ? 0 : hour) : hour === 12 ? 12 : hour + 12;
  }
  return hour > 23 ? undefined : { hour, minute };
}

/** The identity of a value for "did the host change it" checks. The hour cycle is
 * part of it because a presentation-only change still rewrites the fields. */
function syncKey(hour12: boolean, value: TimeValue | undefined): string {
  const time = value === undefined ? "" : `${value.hour}:${value.minute}`;
  return `${hour12 ? "12h" : "24h"}:${time}`;
}

function sameTime(a: TimeValue | undefined, b: TimeValue | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return a.hour === b.hour && a.minute === b.minute;
}

/** The text one field shows for the whole value. */
function fieldTexts(
  value: TimeValue | undefined,
  hour12: boolean,
): { hour: string; minute: string; single: string } {
  if (value === undefined) {
    return { hour: "", minute: "", single: "" };
  }
  const hour = displayHour(value.hour, hour12);
  return {
    hour: String(hour),
    minute: String(value.minute),
    single: hour12
      ? `${hour}:${pad(value.minute)} ${value.hour < 12 ? "AM" : "PM"}`
      : `${hour}:${pad(value.minute)}`,
  };
}

