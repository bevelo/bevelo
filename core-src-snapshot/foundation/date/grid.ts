// A month grid is a month, a week policy, and three answers a calendar cannot
// derive for itself: how many slots come before the 1st, how many rows the month
// needs (or exactly six, so a paging calendar does not jump in height), and which
// of those rows spills into the next month. The date package builds the cells;
// what it does not build is the blank before the 1st or the week number beside
// the row, which is the column half the world's calendars print.
//
// A slot is a cell that may have no day. With `outsideDays: "blank"` the adjacent
// month's days are empty while keeping their column, because a grid that repacks
// them moves February 1st out of its weekday. Rejected alternative: a nullable
// date array, where a renderer has to re-derive the date for the slots that do
// have one and the week numbers are lost between the nulls.
//
// The week number is the row's first day's number under the policy. A Sunday-start
// row spans two ISO weeks, so a caller that needs true ISO rows asks for
// `ISO_WEEK` instead of reading Sunday-start numbers as ISO ones; the numbers a
// row can be labelled with are the policy's, not the grid's.
//
// Rows are always seven cells: a calendar's columns are the week, and a short row
// would move every later day into the wrong column.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import { daysInMonth, endOfMonth, fromEpochDay, startOfMonth, toEpochDay } from "@ui-kit/date";
import type { DayKey } from "./day";
import { weekOf, weekStartOf } from "./week";
import type { WeekPolicy } from "./week";
import { SUNDAY_WEEK } from "./week";

/**
 * One slot of a month grid.
 * @experimental
 */
export interface MonthCell {
  /** The slot's day, or null for a slot outside the month rendered blank. */
  readonly day: DayKey | null;
  /** False for a slot that belongs to the previous or next month. */
  readonly inMonth: boolean;
}

/**
 * One rendered week: seven slots, the day the row starts on, and its number.
 * @experimental
 */
export interface MonthWeek {
  /** Exactly seven slots, in reading order for the policy's first column. */
  readonly cells: readonly MonthCell[];
  /** The real day of the row's first slot, even when that slot renders blank. */
  readonly first: DayKey;
  /** The row's week number under the policy. */
  readonly weekNumber: number;
  /** The week-year that number belongs to. */
  readonly weekYear: number;
  /** How many of the seven slots fall inside the month. */
  readonly inMonth: number;
}

/**
 * A month's grid: its rows, its edges and the slots around it.
 * @experimental
 */
export interface MonthGrid {
  /** The month the grid represents, as given. */
  readonly month: DayKey;
  /** The rendered weeks, top to bottom. */
  readonly weeks: readonly MonthWeek[];
  /** The day in the first slot. */
  readonly first: DayKey;
  /** The day in the last slot. */
  readonly last: DayKey;
  /** Slots before the 1st: the leading blank, from nought to six. */
  readonly leading: number;
  /** Slots after the month's last day: the trailing week that spills forward. */
  readonly trailing: number;
  /** The number of rows, 4 to 6 unless `fixedWeeks` asks for six. */
  readonly weekCount: number;
}

/**
 * What {@link monthGrid} may be told.
 * @experimental
 */
export interface MonthGridOptions {
  /** Any day of the month to render; the day itself is ignored. */
  readonly month: DayKey;
  /** First column and numbering; defaults to {@link SUNDAY_WEEK}, the package's default. */
  readonly policy?: WeekPolicy;
  /**
   * Whether days of the adjacent months are rendered. `"dates"` (the default)
   * fills them, so every cell has a day; `"blank"` leaves them empty, so a
   * caller that does not link to them cannot render one by accident.
   */
  readonly outsideDays?: "blank" | "dates";
  /**
   * Whether the grid always has six rows. A calendar that pages between months
   * wants the height to stop changing; a sheet of month grids wants the rows it
   * needs. Defaults to false. Six is enough for every month: 31 days after six
   * leading slots is 37, and five weeks fits in 35.
   */
  readonly fixedWeeks?: boolean;
}

/**
 * The grid for one month.
 *
 * The month's edges and slot counts come from the month itself rather than from
 * the rows, so a caller gets the same `first`/`last` whether the rows are
 * clipped or not, and `trailing` counts the slots a caller would otherwise have
 * to subtract by hand.
 * @experimental
 */
export function monthGrid(options: MonthGridOptions): MonthGrid {
  const policy = options.policy ?? SUNDAY_WEEK;
  const blank = (options.outsideDays ?? "dates") === "blank";
  const monthStart = startOfMonth(options.month);
  const monthEnd = endOfMonth(options.month);

  const firstEpoch = toEpochDay(weekStartOf(monthStart, policy));
  const endEpoch = toEpochDay(weekStartOf(monthEnd, policy)) + 6;
  const needed = Math.round((endEpoch - firstEpoch + 1) / 7) * 7;
  // Six rows rather than "whatever the month needs", so the calendar's height is
  // a constant: a month that needs five rows and then one that needs six moves
  // every control below the grid.
  const slots = options.fixedWeeks === true ? Math.max(needed, 42) : needed;

  const leading = toEpochDay(monthStart) - firstEpoch;
  const length = daysInMonth(monthStart.year, monthStart.month);
  const weeks: MonthWeek[] = [];
  for (let row = 0; row < slots / 7; row += 1) {
    const rowEpoch = firstEpoch + row * 7;
    const cells: MonthCell[] = [];
    let inMonth = 0;
    for (let column = 0; column < 7; column += 1) {
      const day = fromEpochDay(rowEpoch + column);
      const inside = day.year === monthStart.year && day.month === monthStart.month;
      if (inside) {
        inMonth += 1;
      }
      cells.push(blank && !inside ? { day: null, inMonth: false } : { day, inMonth: inside });
    }
    const first = fromEpochDay(rowEpoch);
    const week = weekOf(first, policy);
    weeks.push({ cells, first, weekNumber: week.week, weekYear: week.year, inMonth });
  }

  return {
    month: options.month,
    weeks,
    first: fromEpochDay(firstEpoch),
    last: fromEpochDay(firstEpoch + slots - 1),
    leading,
    trailing: slots - leading - length,
    weekCount: weeks.length,
  };
}

/**
 * How many rows a month needs at this policy, without building the grid.
 *
 * Exists because a layout asks this before it renders — a month whose row count
 * is about to change can reserve the space first — and because it is the one
 * number `monthGrid` derives that a test can check without reading every cell.
 * @experimental
 */
export function weeksInMonth(month: DayKey, policy: WeekPolicy = SUNDAY_WEEK): number {
  const monthStart = startOfMonth(month);
  const leading = toEpochDay(monthStart) - toEpochDay(weekStartOf(monthStart, policy));
  return Math.ceil((leading + daysInMonth(monthStart.year, monthStart.month)) / 7);
}