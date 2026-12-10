// <bevelo-calendar> — strict custom element: a month grid with weekday headers and
// roving focus across days; with `header`, a heading and month and year
// selects above it. `bevelo-select` reports a chosen date and `bevelo-month-change`
// the visible month.
//
// A `mode`, a `value`/`default-value`, `unavailable` days, `months`, the
// formats or the selection rules switch to the composed calendar: previous,
// heading and next, then one grid per shown month, over a selection checked by
// `selectCalendarDay`. It reports `bevelo-change` with `{ value, reason }`,
// previews an open range under the pointer and restores the last closed range
// on Escape. `renderDay`, `renderHeading` and `renderWeekday` replace the
// content of a day, the heading and a weekday header.
//
// @stable — follows semver.

import { calendarPrimitive } from "@bevelo/core/primitives/calendar";
import {
  calendarDayMarks,
  calendarHeadingText,
  calendarMonthWeeks,
  calendarSelection,
  calendarStepBounds,
  calendarWeekdayLabels,
  matchesDate,
  selectCalendarDay,
  toCivilDate,
} from "@bevelo/core";
import type {
  CalendarMode,
  CalendarSelectValue,
  CalendarValueInput,
  CalendarWeekdayLabel,
  DateMatcher,
  PrimitiveCalendarApi,
} from "@bevelo/core";
import { createHostState, defineStrictElement } from "../strict/element";
import type { StrictElementContext } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

interface CivilDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** `bevelo-change`'s detail on the composed calendar. */
export interface CalendarChangeDetail {
  readonly value: CalendarSelectValue;
  readonly reason: string;
}

/** What `renderDay` receives. */
export interface CalendarDayRender {
  readonly date: string;
  readonly label: string;
  readonly outside: boolean;
  readonly disabled: boolean;
  readonly selected: boolean;
  readonly unavailable: boolean;
  readonly today: boolean;
  readonly rangeStart: boolean;
  readonly rangeMiddle: boolean;
  readonly rangeEnd: boolean;
}

/** The kernel api plus value and month control. */
export interface CalendarControllerApi extends PrimitiveCalendarApi {
  setValue(next: CalendarValueInput): void;
  focus(target: CivilDay | string): void;
  setMonth(target: CivilDay | string): void;
}

interface Composed {
  own: CalendarValueInput;
  committed: CalendarValueInput;
  hovered: string | undefined;
}

type Host = HTMLElement & {
  value?: CalendarValueInput;
  defaultValue?: CalendarValueInput;
  unavailable?: DateMatcher | readonly DateMatcher[];
  renderDay?: (state: CalendarDayRender) => StrictTreeChild;
  renderHeading?: (heading: { label: string; month: number; year: number }) => StrictTreeChild;
  renderWeekday?: (weekday: CalendarWeekdayLabel) => StrictTreeChild;
  renderNow(): void;
  instance: StrictElementContext["instance"];
};

const iso = (date: CivilDay): string =>
  `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;

const COMPOSED_OPTIONS = ["mode", "months", "monthFormat", "weekdayFormat", "deselectable", "minDays", "maxDays"] as const;

function isComposed(host: Host, options: Record<string, unknown>): boolean {
  return (
    COMPOSED_OPTIONS.some((key) => options[key] !== undefined && options[key] !== false) ||
    host.value !== undefined ||
    host.defaultValue !== undefined ||
    host.unavailable !== undefined
  );
}

const stateOf = createHostState<Host, Composed>((host) => ({
  own: host.defaultValue,
  committed: host.defaultValue,
  hovered: undefined,
}));

function modeOf(options: Record<string, unknown>): CalendarMode {
  const mode = options.mode;
  return mode === "range" || mode === "multiple" ? mode : "single";
}

function selectionOf(host: Host, options: Record<string, unknown>) {
  return calendarSelection(host.value !== undefined ? host.value : stateOf(host).own, modeOf(options));
}

function emitValue(host: Host, next: CalendarValueInput, reason: string): void {
  const state = stateOf(host);
  const options = host.instance.options() as Record<string, unknown>;
  if (host.value === undefined) state.own = next;
  const after = calendarSelection(next, modeOf(options));
  if (modeOf(options) !== "range" || after.start === undefined || after.end !== undefined) state.committed = next;
  host.renderNow();
  host.dispatchEvent(
    new CustomEvent<CalendarChangeDetail>("bevelo-change", {
      detail: { value: next as CalendarSelectValue, reason },
      bubbles: false,
      composed: true,
    }),
  );
}

function selectDay(host: Host, date: CivilDay, report: ((date: CivilDay) => void) | undefined): void {
  const options = host.instance.options() as Record<string, unknown>;
  if (options.disabled === true || options.readOnly === true) return;
  const api = host.instance.api as PrimitiveCalendarApi;
  const outcome = selectCalendarDay(selectionOf(host, options), date, {
    mode: modeOf(options),
    deselectable: options.deselectable === true,
    allowUnavailable: options.allowUnavailable === true,
    minDays: options.minDays as number | undefined,
    maxDays: options.maxDays as number | undefined,
    isUnavailable: (day) => matchesDate(day, host.unavailable),
    isDisabled: (day) => api.isDisabled(day),
  });
  if (outcome === undefined) return;
  stateOf(host).hovered = undefined;
  report?.(date);
  emitValue(host, outcome.value, "day-press");
}

function addMonths(date: CivilDay, delta: number): CivilDay {
  const total = date.year * 12 + date.month - 1 + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1, day: 1 };
}

function composeCalendar({ part, instance, options, host }: StrictElementContext): readonly StrictTreeChild[] {
  const element = host as Host | undefined;
  if (element === undefined) return [];
  const api = instance.api as PrimitiveCalendarApi;
  const state = stateOf(element);
  const mode = modeOf(options);
  const selection = selectionOf(element, options);
  const locale = (options.locale as string | undefined) ?? "en-US";
  const weekStart = (options.weekStartsOn as number | undefined) ?? 0;
  const count = Math.max(1, Math.floor((options.months as number | undefined) ?? 1) || 1);
  const shownRaw = api.month();
  const shown = { year: shownRaw.year, month: shownRaw.month, day: 1 };
  const step = (options.pageBy === "page" ? count : 1) as number;
  const bounds = calendarStepBounds({
    month: shown,
    months: count,
    min: options.min as CivilDay | undefined,
    max: options.max as CivilDay | undefined,
    disabled: options.disabled === true,
  });
  const labels = calendarWeekdayLabels(locale, weekStart, (options.weekdayFormat as "short" | undefined) ?? "short");
  const today = options.today as CivilDay | undefined;
  const headingLabel = calendarHeadingText(shown, count, locale, (options.monthFormat as "long" | undefined) ?? "long");

  const dayContent = (date: CivilDay, outside: boolean): { attrs: Record<string, unknown>; content: StrictTreeChild } => {
    const dayIso = iso(date);
    const marks = calendarDayMarks(dayIso, selection, mode, state.hovered);
    const unavailable = matchesDate(date, element.unavailable);
    const isToday = today !== undefined && iso(today) === dayIso;
    const render: CalendarDayRender = {
      date: dayIso,
      label: String(date.day),
      outside,
      disabled: api.isDisabled(date),
      selected: marks.selected,
      unavailable,
      today: isToday,
      rangeStart: marks.rangeStart,
      rangeMiddle: marks.rangeMiddle,
      rangeEnd: marks.rangeEnd,
    };
    return {
      attrs: {
        "data-selected": marks.selected ? "" : undefined,
        "aria-selected": marks.selected ? "true" : undefined,
        "data-range-start": marks.rangeStart ? "" : undefined,
        "data-range-end": marks.rangeEnd ? "" : undefined,
        "data-in-range": marks.rangeMiddle ? "" : undefined,
        "data-range-middle": marks.rangeMiddle ? "" : undefined,
        "data-unavailable": unavailable ? "" : undefined,
        "data-today": isToday ? "" : undefined,
        "aria-current": isToday ? "date" : undefined,
      },
      content: element.renderDay?.(render) ?? String(date.day),
    };
  };
  const weekdayContent = (label: CalendarWeekdayLabel): StrictTreeChild =>
    element.renderWeekday?.(label) ?? { tag: "abbr", attrs: { title: label.name }, children: [label.label] };

  const weekdays = part(
    "weekdays",
    labels.map((label, index) => part("weekday", [weekdayContent(label)], { key: index }, { index })),
  );
  let offset = 0;
  const weeks = api.grid().weeks.map((week, index) => {
    const start = offset;
    offset += week.length;
    const days = week.map((cell, position) => {
      const { attrs, content } = dayContent(cell.date, !cell.inMonth);
      return part("day", [content], { key: iso(cell.date), ...attrs }, { index: start + position });
    });
    return part("week", days, { key: `week:${week[0] === undefined ? index : iso(week[0].date)}` }, { index });
  });
  const grids: StrictTreeChild[] = [part("root", [weekdays, ...weeks])];
  for (let at = 1; at < count; at += 1) {
    const target = addMonths(shown, at);
    grids.push({
      tag: "div",
      key: `grid:${at}`,
      attrs: { role: "grid", "aria-label": calendarHeadingText(target, 1, locale), "data-part": "grid", "data-slot": "calendar-grid" },
      children: [
        { tag: "div", attrs: { role: "row", "data-part": "weekdays" }, children: labels.map((label) => ({ tag: "div", key: label.weekday, attrs: { role: "columnheader", "data-part": "weekday" }, children: [weekdayContent(label)] })) },
        ...calendarMonthWeeks(target, weekStart).map((row) => ({
          tag: "div",
          key: row[0]!.iso,
          attrs: { role: "row", "data-part": "week" },
          children: row.map((cell) => {
            const { attrs, content } = dayContent(cell.date, !cell.inMonth);
            const disabled = api.isDisabled(cell.date);
            return {
              tag: "div",
              key: cell.iso,
              attrs: {
                role: "gridcell",
                tabindex: -1,
                "data-part": "day",
                "data-slot": "calendar-day",
                "data-date": cell.iso,
                "data-outside": cell.inMonth ? undefined : "",
                "data-disabled": disabled ? "" : undefined,
                "aria-disabled": disabled ? "true" : undefined,
                ...attrs,
              },
              on: { click: () => api.select(cell.date) },
              children: [content],
            };
          }),
        })),
      ],
    });
  }
  const stepButton = (delta: number, name: "previous" | "next"): StrictTreeChild => {
    const off = delta < 0 ? !bounds.backward : !bounds.forward;
    return {
      tag: "button",
      key: name,
      attrs: {
        type: "button",
        "aria-label": name === "previous" ? "Previous month" : "Next month",
        "data-part": name,
        "data-slot": `calendar-${name}`,
        disabled: off ? true : undefined,
      },
      on: { click: () => api.pickMonth(addMonths(shown, delta)) },
      children: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: [delta < 0 ? "‹" : "›"] }],
    };
  };
  const heading =
    element.renderHeading?.({ label: headingLabel, month: shown.month, year: shown.year }) ?? headingLabel;
  return [
    {
      tag: "div",
      key: "composed",
      attrs: { "data-slot": "calendar", "data-disabled": options.disabled === true ? "" : undefined },
      on: {
        mouseover: (event) => {
          if (mode !== "range") return;
          const cell = (event.target as Element).closest?.("[data-date]");
          const date = toCivilDate(cell?.getAttribute("data-date") ?? undefined);
          if (date === undefined) return;
          const blocked = api.isDisabled(date) || (options.allowUnavailable !== true && matchesDate(date, element.unavailable));
          const next = blocked ? undefined : iso(date);
          if (next !== state.hovered) {
            state.hovered = next;
            element.renderNow();
          }
        },
        mouseleave: () => {
          if (state.hovered === undefined) return;
          state.hovered = undefined;
          element.renderNow();
        },
        keydown: (event) => {
          const key = (event as KeyboardEvent).key;
          if (key !== "Escape" || mode !== "range" || selection.start === undefined || selection.end !== undefined) return;
          event.preventDefault();
          state.hovered = undefined;
          emitValue(element, state.committed, "escape");
        },
      },
      children: [
        { tag: "div", key: "nav", attrs: { "data-slot": "row" }, children: [stepButton(-step, "previous"), part("heading", [heading], { key: "heading" }), stepButton(step, "next")] },
        { tag: "div", key: "grids", attrs: { "data-slot": "row" }, children: grids },
      ],
    },
  ];
}

export const UiCalendarElement = defineStrictElement(calendarPrimitive, {
  tag: "bevelo-calendar",
  bindings: {
    mode: "text",
    allowUnavailable: "boolean",
    deselectable: "boolean",
    minDays: "number",
    maxDays: "number",
    months: "number",
    pageBy: "text",
    monthFormat: "text",
    weekdayFormat: "text",
  },
  properties: ["value", "defaultValue", "unavailable", "renderDay", "renderHeading", "renderWeekday"],
  events: {
    onMonthChange: "bevelo-month-change",
    onSelect: "bevelo-select",
  },
  mapOptions: (options, host) => {
    const element = host as Host | undefined;
    if (element === undefined || !isComposed(element, options)) return options;
    const selection = selectionOf(element, options);
    const report = options.onSelect as ((date: CivilDay) => void) | undefined;
    return {
      ...options,
      composed: true,
      header: true,
      selected: modeOf(options) === "single" ? selection.primary : undefined,
      defaultMonth: options.defaultMonth ?? calendarSelection(element.defaultValue ?? element.value, modeOf(options)).primary,
      onSelect: (date: CivilDay) => selectDay(element, date, report),
    };
  },
  extendApi: (base, host): CalendarControllerApi => {
    const kernel = base as PrimitiveCalendarApi;
    return {
      ...kernel,
      setValue: (next) => emitValue(host as Host, next, "imperative"),
      focus: (target) => {
        const date = toCivilDate(target);
        if (date === undefined) return;
        kernel.pickMonth({ year: date.year, month: date.month, day: 1 });
        kernel.moveTo(date);
      },
      setMonth: (target) => {
        const date = toCivilDate(target);
        if (date !== undefined) kernel.pickMonth({ year: date.year, month: date.month, day: 1 });
      },
    };
  },
  compose: (context) => {
    const { part, instance, options } = context;
    if (options.composed === true) return composeCalendar(context);
    const api = instance.api as {
      grid(): { weeks: readonly (readonly { date: CivilDay }[])[] };
      months(): readonly { value: number; label: string; disabled?: boolean }[];
      years(): readonly number[];
    };
    const stateOfPart = (name: string, address?: { index: number }): Record<string, unknown> =>
      (instance.part(name, address)?.state ?? {}) as Record<string, unknown>;
    const weekdays = part(
      "weekdays",
      Array.from({ length: 7 }, (_, index) => part("weekday", [String(stateOfPart("weekday", { index }).name ?? "")], { key: index }, { index })),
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
    const months: StrictTreeChild[] = api.months().map((choice) => ({
      tag: "option",
      key: choice.value,
      attrs: { value: String(choice.value), disabled: choice.disabled === true ? true : undefined },
      children: [choice.label],
    }));
    const years: StrictTreeChild[] = api.years().map((year) => ({ tag: "option", key: year, attrs: { value: String(year) }, children: [String(year)] }));
    const header = part("header", [part("heading", [String(stateOfPart("heading").text ?? "")]), part("month", months), part("year", years)]);
    return [part("frame", [header, grid])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-calendar": InstanceType<typeof UiCalendarElement>;
  }
}
