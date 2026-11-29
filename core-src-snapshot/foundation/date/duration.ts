// 740 seconds is "12m 20s": a duration is read at a glance, so the decisions are
// how many units to show, whether to round up or down, and singular versus plural.
// The input is milliseconds because that is the platform's unit — a deadline, a
// timer and a timestamp difference all arrive in it, and converting at every call
// site puts a 1000 in two places to get one of them wrong.
//
// Rounding is truncation by default: an elapsed time may understate but must not
// overstate, and a 59.9-second wait is not "1m". A countdown passes
// `rounding: "up"` for the opposite reason — it must not read "0s" while time
// remains. Both are stated here rather than left to whichever subtraction the
// caller happened to write, which is how two widgets in one product end up
// disagreeing about the last second.
//
// Zero units are dropped from the end and never from the middle: an hour is "1h",
// not "1h 0m 0s", while an hour and two minutes keeps both. The sign is printed
// once, at the front, and a duration that rounds to nothing has no sign at all —
// "-0s" is a worse answer than "0s" to a question whose answer is nothing.
//
// A non-finite duration is a measurement bug, not a value; it formats as zero,
// because NaN in a label is a label the reader cannot act on.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

/**
 * Which way a fractional second goes. `"truncate"` (the default) never overstates
 * an elapsed time; `"up"` never reads zero while time remains.
 * @experimental
 */
export type DurationRounding = "truncate" | "up";

/**
 * `"short"` is "12m 20s", the form a chip or a toast uses; `"long"` is
 * "12 minutes 20 seconds", the form a sentence uses.
 * @experimental
 */
export type DurationStyle = "short" | "long";

/**
 * A duration broken into its parts.
 * @experimental
 */
export interface DurationParts {
  /** -1, 0 or 1; zero for a duration that rounds to nothing. */
  readonly sign: -1 | 0 | 1;
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
}

/**
 * What {@link durationParts} may be told.
 * @experimental
 */
export interface DurationPartsOptions {
  readonly rounding?: DurationRounding;
}

/**
 * What {@link formatDuration} may be told.
 * @experimental
 */
export interface DurationOptions {
  /** How a fractional second goes; defaults to `"truncate"`. */
  readonly rounding?: DurationRounding;
  /** How many units to show at most, 1 through 4; defaults to 2. */
  readonly units?: number;
  /** Defaults to `"short"`. */
  readonly style?: DurationStyle;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The units in display order, with the two spellings the short form never needs. */
interface DurationUnit {
  readonly key: "days" | "hours" | "minutes" | "seconds";
  readonly short: string;
  readonly one: string;
  readonly many: string;
}

// Named apart from the millisecond constants above, which are lengths rather
// than units: two things called MINUTE in one file is how a factor of sixty
// ends up in a label.
const DAY_UNIT: DurationUnit = { key: "days", short: "d", one: "day", many: "days" };
const HOUR_UNIT: DurationUnit = { key: "hours", short: "h", one: "hour", many: "hours" };
const MINUTE_UNIT: DurationUnit = { key: "minutes", short: "m", one: "minute", many: "minutes" };
const SECOND_UNIT: DurationUnit = { key: "seconds", short: "s", one: "second", many: "seconds" };

const UNITS: readonly DurationUnit[] = [DAY_UNIT, HOUR_UNIT, MINUTE_UNIT, SECOND_UNIT];

/** A magnitude in whole seconds under the rounding rule; junk counts as nothing. */
function secondsOf(milliseconds: number, rounding: DurationRounding): number {
  if (!Number.isFinite(milliseconds)) {
    return 0;
  }
  const magnitude = Math.abs(milliseconds);
  return rounding === "up" ? Math.ceil(magnitude / SECOND) : Math.floor(magnitude / SECOND);
}

/**
 * A duration broken into days, hours, minutes and seconds.
 *
 * Decomposed from whole seconds rather than from milliseconds so `parts.seconds`
 * is the number a label prints; the sub-second remainder is what the rounding
 * decision is about, and keeping it in the parts would make "seconds" mean two
 * things depending on who read it. The sign belongs to the duration, not to each
 * part: -90 seconds is {`minutes: 1, seconds: 30, sign: -1`}, which is the only
 * shape a renderer can print without re-deriving the sign.
 * @experimental
 */
export function durationParts(
  milliseconds: number,
  options: DurationPartsOptions = {},
): DurationParts {
  const rounding = options.rounding ?? "truncate";
  const total = secondsOf(milliseconds, rounding);
  const sign: -1 | 0 | 1 = total === 0 ? 0 : milliseconds < 0 ? -1 : 1;
  return {
    sign,
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
    seconds: total % 60,
  };
}

/** A unit limit as 1..4; a missing or fractional one means two. */
function unitsOf(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 2;
  }
  return Math.min(4, Math.max(1, Math.trunc(value)));
}

/** One unit's text, in the requested style. */
function renderUnit(unit: DurationUnit, value: number, style: DurationStyle): string {
  if (style === "short") {
    return `${String(value)}${unit.short}`;
  }
  return `${String(value)} ${value === 1 ? unit.one : unit.many}`;
}

/**
 * A duration as a label: "12m 20s", "1h 2m", "12 minutes 20 seconds".
 *
 * The unit count is a maximum, not a promise: units after the last non-zero one
 * are dropped ({"1h"} rather than "1h 0m"), because the zero adds a word and no
 * information. A duration of nothing prints as "0s" / "0 seconds" rather than as
 * an empty string, which a host would render as a missing label.
 * @experimental
 */
export function formatDuration(milliseconds: number, options: DurationOptions = {}): string {
  const rounding = options.rounding ?? "truncate";
  const style = options.style ?? "short";
  const parts = durationParts(milliseconds, { rounding });
  const limit = unitsOf(options.units);
  const shown: DurationUnit[] = [];
  let started = false;
  for (const unit of UNITS) {
    const value = parts[unit.key];
    if (!started) {
      if (value === 0) {
        continue;
      }
      started = true;
    }
    if (shown.length === limit) {
      break;
    }
    shown.push(unit);
  }
  // Trailing zero units carry no information: the first selected unit is never
  // zero, so popping while the length allows always leaves at least one.
  while (shown.length > 1) {
    const last = shown[shown.length - 1];
    if (last === undefined || parts[last.key] !== 0) {
      break;
    }
    shown.pop();
  }
  const text =
    shown.length === 0
      ? renderUnit(SECOND_UNIT, 0, style)
      : shown.map((unit) => renderUnit(unit, parts[unit.key], style)).join(" ");
  return parts.sign < 0 ? `-${text}` : text;
}