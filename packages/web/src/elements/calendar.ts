// <bevelo-calendar> — strict custom element: a month grid with weekday headers and
// roving focus across days; with `header`, a heading and month and year
// selects above it. `bevelo-select` reports a chosen date and `bevelo-month-change`
// the visible month.
//
// @experimental — the distribution's shape may change in any minor release.

import { calendarPrimitive } from "@bevelo/core/primitives/calendar";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

interface CivilDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const iso = (date: CivilDay): string =>
  `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;

export const UiCalendarElement = defineStrictElement(calendarPrimitive, {
  tag: "bevelo-calendar",
  events: {
    onMonthChange: "bevelo-month-change",
    onSelect: "bevelo-select",
  },
  compose: ({ part, instance, options }) => {
    const api = instance.api as {
      grid(): { weeks: readonly (readonly { date: CivilDay }[])[] };
      months(): readonly { value: number; label: string; disabled?: boolean }[];
      years(): readonly number[];
    };
    const stateOf = (name: string, address?: { index: number }): Record<string, unknown> =>
      (instance.part(name, address)?.state ?? {}) as Record<string, unknown>;
    const weekdays = part(
      "weekdays",
      Array.from({ length: 7 }, (_, index) => part("weekday", [String(stateOf("weekday", { index }).name ?? "")], { key: index }, { index })),
    );
    let offset = 0;
    const weeks = api.grid().weeks.map((week, index) => {
      const start = offset;
      offset += week.length;
      const days = week.map((cell, position) => part("day", [String(cell.date.day)], { key: iso(cell.date) }, { index: start + position }));
      return part("week", days, { key: `week:${week[0] === undefined ? index : iso(week[0].date)}` }, { index });
    });
    const grid = part("root", [weekdays, ...weeks]);
    if (options.header !== true) return [grid];
    const months: Child[] = api.months().map((choice) => ({
      tag: "option",
      key: choice.value,
      attrs: { value: String(choice.value), disabled: choice.disabled === true ? true : undefined },
      children: [choice.label],
    }));
    const years: Child[] = api.years().map((year) => ({ tag: "option", key: year, attrs: { value: String(year) }, children: [String(year)] }));
    const header = part("header", [part("heading", [String(stateOf("heading").text ?? "")]), part("month", months), part("year", years)]);
    return [part("frame", [header, grid])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-calendar": InstanceType<typeof UiCalendarElement>;
  }
}
