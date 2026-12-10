// The calendar's composition parts: previous/next, heading, the month and year
// selects, grids (one per shown month), weekday headers, week rows and days.
//
// `Calendar` and `DatePickerContent` both provide a `CalendarScope`, so the
// same parts compose a standalone calendar and the picker's panel. The grid at
// offset 0 is the primitive's own grid part (roving tab stop, keyboard
// grammar); grids at an offset are plain tables whose days select on click.
// Every day carries the selection's marks from `calendarDayMarks`.
//
// Internal: the parts are exported from the package root; the scope is not.

import { defineComponent, h, inject, provide } from "vue";
import type { InjectionKey, PropType, VNodeChild } from "vue";
import {
  calendarDayMarks,
  calendarHeadingText,
  calendarMonthWeeks,
  calendarWeekdayLabels,
  toCivilDate,
} from "@bevelo/core";
import type { CalendarMode, CalendarSelection, CalendarWeekCell } from "@bevelo/core";
import type { CivilDate } from "@bevelo/date";
import { addMonths, compare, formatISODate } from "@bevelo/date";
import type { HeadlessHandle } from "./headless";
import { renderPart } from "./headless";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LooseHandle = HeadlessHandle<any, any, any>;

/** What the parts read; every member is a getter so a render tracks it. */
export interface CalendarScope {
  readonly handle: LooseHandle;
  months(): readonly { value: number; label: string; disabled: boolean }[];
  years(): readonly number[];
  month(): CivilDate;
  locale(): string;
  weekStartsOn(): number;
  showOutsideDays(): boolean;
  fixedWeeks(): boolean;
  count(): number;
  pageBy(): "month" | "page";
  monthFormat(): "long" | "short" | "numeric";
  weekdayFormat(): "narrow" | "short" | "long";
  mode(): CalendarMode;
  allowUnavailable(): boolean;
  selection(): CalendarSelection;
  hovered(): string | undefined;
  today(): CivilDate | undefined;
  canStep(): { backward: boolean; forward: boolean };
  isUnavailable(date: CivilDate): boolean;
  isDisabled(date: CivilDate): boolean;
  stepMonth(delta: number): void;
  selectDay(date: CivilDate): void;
  hoverDay(iso: string | undefined): void;
  selectMonth(year: number, month: number): void;
}

export const calendarScopeKey: InjectionKey<CalendarScope> = Symbol("calendar-scope");
const gridOffsetKey: InjectionKey<number> = Symbol("calendar-grid-offset");
const dayKey: InjectionKey<{ cell: CalendarWeekCell; index: number; offset: number; disabled: boolean }> =
  Symbol("calendar-day");

export function provideCalendarScope(scope: CalendarScope): void {
  provide(calendarScopeKey, scope);
}

function stepLabel(scope: CalendarScope, delta: number): string {
  return calendarHeadingText(addMonths(scope.month(), delta), 1, scope.locale());
}

function stepButton(direction: -1 | 1) {
  return defineComponent({
    name: direction < 0 ? "CalendarPrevious" : "CalendarNext",
    props: { disabled: { type: Boolean, default: false } },
    setup(props, { slots, attrs }) {
      const scope = inject(calendarScopeKey, null);
      return () => {
        if (scope === null) return null;
        const step = (scope.pageBy() === "page" ? scope.count() : 1) * direction;
        const bounds = scope.canStep();
        const off = props.disabled || !(direction < 0 ? bounds.backward : bounds.forward);
        return h(
          "button",
          {
            type: "button",
            "aria-label": direction < 0 ? "Previous month" : "Next month",
            "data-part": direction < 0 ? "previous" : "next",
            "data-slot": direction < 0 ? "calendar-previous" : "calendar-next",
            ...attrs,
            disabled: off ? true : undefined,
            "data-disabled": off ? "" : undefined,
            onClick: (event: MouseEvent) => {
              if (event.defaultPrevented || off) return;
              event.preventDefault();
              scope.stepMonth(step);
            },
          },
          slots.default?.({ month: stepLabel(scope, step) }) ?? h("span", { "aria-hidden": "true" }, direction < 0 ? "‹" : "›"),
        );
      };
    },
  });
}

/** Steps back one month (or one page with `pageBy="page"`); disabled at `min`. */
export const CalendarPrevious = stepButton(-1);
/** Steps forward one month (or one page); disabled at `max`. */
export const CalendarNext = stepButton(1);

/** The shown months' heading; the default slot receives `{ label, month, year }`. */
export const CalendarHeading = defineComponent({
  name: "CalendarHeading",
  setup(_props, { slots, attrs }) {
    const scope = inject(calendarScopeKey, null);
    return () => {
      if (scope === null) return null;
      const month = scope.month();
      const label = calendarHeadingText(month, scope.count(), scope.locale(), scope.monthFormat());
      const content = slots.default?.({ label, month: month.month, year: month.year }) ?? label;
      return renderPart(scope.handle, "heading", { ...attrs, tag: "h2" }, content);
    };
  },
});

function selectPart(kind: "month" | "year") {
  return defineComponent({
    name: kind === "month" ? "CalendarMonthSelect" : "CalendarYearSelect",
    setup(_props, { slots, attrs }) {
      const scope = inject(calendarScopeKey, null);
      return () => {
        if (scope === null) return null;
        const month = scope.month();
        const options =
          kind === "month"
            ? scope.months()
            : scope.years().map((year) => ({ value: year, label: String(year), disabled: false }));
        const value = kind === "month" ? month.month : month.year;
        return h(
          "select",
          {
            "data-part": kind,
            "data-slot": kind === "month" ? "calendar-month-select" : "calendar-year-select",
            "aria-label": kind === "month" ? "Month" : "Year",
            value: String(value),
            ...attrs,
            onChange: (event: Event) => {
              const next = Number((event.currentTarget as HTMLSelectElement).value);
              if (!Number.isFinite(next)) return;
              if (kind === "month") scope.selectMonth(month.year, next);
              else scope.selectMonth(next, month.month);
            },
          },
          slots.default?.({ options, value }) ??
            options.map((choice) =>
              h("option", { key: choice.value, value: String(choice.value), disabled: choice.disabled || undefined }, choice.label),
            ),
        );
      };
    },
  });
}

/** A select over the twelve months; the default slot receives `{ options, value }`. */
export const CalendarMonthSelect = selectPart("month");
/** A select over the bounded years; the default slot receives `{ options, value }`. */
export const CalendarYearSelect = selectPart("year");

/** One month's table; `offset` shows a later month beside the first. */
export const CalendarGrid = defineComponent({
  name: "CalendarGrid",
  props: { offset: { type: Number, default: 0 } },
  setup(props, { slots, attrs }) {
    const scope = inject(calendarScopeKey, null);
    provide(gridOffsetKey, props.offset);
    return () => {
      if (scope === null) return null;
      const content = slots.default?.();
      if (props.offset === 0) return renderPart(scope.handle, "root", { ...attrs, tag: "table" }, content);
      return h(
        "table",
        {
          role: "grid",
          "aria-label": calendarHeadingText(addMonths(scope.month(), props.offset), 1, scope.locale()),
          "data-part": "grid",
          "data-slot": "calendar-grid",
          ...attrs,
        },
        content,
      );
    };
  },
});

/** The weekday header row; the default slot receives `{ index }` per column. */
export const CalendarWeekdays = defineComponent({
  name: "CalendarWeekdays",
  setup(_props, { slots, attrs }) {
    return () =>
      h("thead", attrs, [
        h(
          "tr",
          { role: "row", "data-part": "weekdays", "data-slot": "calendar-weekdays" },
          Array.from({ length: 7 }, (_, index) =>
            slots.default !== undefined ? slots.default({ index }) : h(CalendarWeekday, { key: index, index }),
          ),
        ),
      ]);
  },
});

/** One weekday header; the default slot receives `{ weekday, label, name, weekend }`. */
export const CalendarWeekday = defineComponent({
  name: "CalendarWeekday",
  props: { index: { type: Number, default: 0 } },
  setup(props, { slots, attrs }) {
    const scope = inject(calendarScopeKey, null);
    return () => {
      const labels = calendarWeekdayLabels(scope?.locale() ?? "en-US", scope?.weekStartsOn() ?? 0, scope?.weekdayFormat());
      const day = labels[props.index % 7]!;
      return h(
        "th",
        { scope: "col", role: "columnheader", "data-part": "weekday", "data-slot": "calendar-weekday", ...attrs },
        slots.default?.(day) ?? h("abbr", { title: day.name, "data-weekend": day.weekend ? "" : undefined }, day.label),
      );
    };
  },
});

const DayScope = defineComponent({
  name: "CalendarDayScope",
  props: { value: { type: Object as PropType<{ cell: CalendarWeekCell; index: number; offset: number; disabled: boolean }>, required: true } },
  setup(props, { slots }) {
    provide(dayKey, props.value);
    return () => slots.default?.();
  },
});

/** The week rows of the grid's month; the default slot renders one cell from `{ date, civilDate, label, outside, disabled }`. */
export const CalendarWeeks = defineComponent({
  name: "CalendarWeeks",
  setup(_props, { slots, attrs }) {
    const scope = inject(calendarScopeKey, null);
    const offset = inject(gridOffsetKey, 0);
    return () => {
      if (scope === null) return null;
      const weeks = calendarMonthWeeks(addMonths(scope.month(), offset), scope.weekStartsOn(), scope.fixedWeeks());
      let index = 0;
      return h(
        "tbody",
        attrs,
        weeks.map((week) =>
          h(
            "tr",
            { key: week[0]!.iso, role: "row", "data-part": "week", "data-slot": "calendar-week" },
            week.map((cell) => {
              // The primitive indexes only the days it renders.
              if (!cell.inMonth && !scope.showOutsideDays()) return h("td", { key: cell.iso });
              const at = index++;
              const disabled = scope.isDisabled(cell.date);
              const inner: VNodeChild =
                slots.default !== undefined
                  ? slots.default({ date: cell.iso, civilDate: cell.date, label: String(cell.date.day), outside: !cell.inMonth, disabled })
                  : h(CalendarDay);
              return h(DayScope, { key: cell.iso, value: { cell, index: at, offset, disabled } }, () => inner);
            }),
          ),
        ),
      );
    };
  },
});

/** One day cell; the default slot receives its state (selected, range marks, unavailable, today). */
export const CalendarDay = defineComponent({
  name: "CalendarDay",
  props: { value: { type: [Object, String] as PropType<CivilDate | string>, default: undefined } },
  setup(props, { slots, attrs }) {
    const scope = inject(calendarScopeKey, null);
    const day = inject(dayKey, null);
    return () => {
      if (scope === null) return null;
      const date = toCivilDate(props.value) ?? day?.cell.date;
      if (date === undefined) return null;
      const iso = formatISODate(date);
      const offset = day?.offset ?? 0;
      const outside = day ? !day.cell.inMonth : false;
      const disabled = day?.disabled ?? scope.isDisabled(date);
      const unavailable = scope.isUnavailable(date);
      const today = scope.today() !== undefined && compare(date, scope.today()!) === 0;
      const marks = calendarDayMarks(iso, scope.selection(), scope.mode(), scope.hovered());
      const hover = () => {
        if (scope.mode() !== "range") return;
        scope.hoverDay(disabled || (!scope.allowUnavailable() && unavailable) ? undefined : iso);
      };
      const content =
        slots.default?.({
          date: iso,
          label: String(date.day),
          outside,
          disabled,
          selected: marks.selected,
          unavailable,
          today,
          rangeStart: marks.rangeStart,
          rangeMiddle: marks.rangeMiddle,
          rangeEnd: marks.rangeEnd,
        }) ?? String(date.day);
      const markAttrs: Record<string, unknown> = {
        ...attrs,
        "data-selected": marks.selected ? "" : undefined,
        "aria-selected": marks.selected ? "true" : undefined,
        "data-range-start": marks.rangeStart ? "" : undefined,
        "data-range-end": marks.rangeEnd ? "" : undefined,
        "data-in-range": marks.rangeMiddle ? "" : undefined,
        "data-range-middle": marks.rangeMiddle ? "" : undefined,
        "data-unavailable": unavailable ? "" : undefined,
        "data-today": today ? "" : undefined,
        "aria-current": today ? "date" : undefined,
        onMouseenter: hover,
        onFocus: hover,
      };
      if (offset === 0 && day !== null) {
        return renderPart(scope.handle, "day", { ...markAttrs, tag: "td" }, content, { index: day.index });
      }
      return h(
        "td",
        {
          role: "gridcell",
          "data-part": "day",
          "data-slot": "calendar-day",
          "data-date": iso,
          "data-outside": outside ? "" : undefined,
          "data-disabled": disabled ? "" : undefined,
          "aria-disabled": disabled ? "true" : undefined,
          tabindex: -1,
          ...markAttrs,
          onClick: (event: MouseEvent) => {
            if (!event.defaultPrevented) scope.selectDay(date);
          },
        },
        content,
      );
    };
  },
});

/** The default composition: previous, heading, next, then one grid per shown month. */
export function defaultCalendarParts(count: number): VNodeChild[] {
  return [
    h("div", { key: "nav", "data-slot": "row" }, [h(CalendarPrevious), h(CalendarHeading), h(CalendarNext)]),
    h(
      "div",
      { key: "grids", "data-slot": "row" },
      Array.from({ length: count }, (_, offset) =>
        h(CalendarGrid, { key: offset, offset }, () => [h(CalendarWeekdays), h(CalendarWeeks)]),
      ),
    ),
  ];
}

