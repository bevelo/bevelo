// The Vue adapter for `Calendar`: the primitive owns the month, the roving tab
// stop, the keyboard grammar and every day attribute; Vue owns the elements.
//
// Without selection options the calendar is the primitive's grid (plus the
// header frame with `header`), driven by `selected`/`select` (`v-model`). A
// `mode`, a `value`, `unavailable` days, `months`, the formats or a default
// slot switch to the composed calendar: the parts in ./calendar-compound,
// either the host's (default slot) or the default layout. It holds a single
// day, a range or a set (`v-model:value`, `change` with `{ reason }`), checks
// every press with `selectCalendarDay`, previews an open range on hover and
// restores the last closed range on Escape.
//
// @stable — follows semver.

import { computed, defineComponent, h, Fragment, onBeforeUnmount, ref, shallowRef } from "vue";
import type { PropType } from "vue";
import {
  calendarPrimitive,
  calendarSelection,
  calendarStepBounds,
  matchesDate,
  selectCalendarDay,
  toCivilDate,
} from "@bevelo/core";
import type {
  CalendarMode,
  CalendarSelectValue,
  CalendarValueInput,
  DateMatcher,
  PrimitiveCalendarApi,
} from "@bevelo/core";
import type { CivilDate } from "@bevelo/date";
import { addMonths, formatISODate, startOfMonth } from "@bevelo/date";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { defaultCalendarParts, provideCalendarScope } from "./calendar-compound";

const schema = vueOptions(calendarPrimitive, {
  modelValue: ["selected", "onSelect"],
  selected: ["selected", "onSelect"],
  month: ["month", "onMonthChange"],
});

/** The kernel api plus value and month control. */
export interface CalendarControllerApi extends PrimitiveCalendarApi {
  setValue(next: CalendarValueInput): void;
  focus(target: CivilDate | string): void;
  setMonth(target: CivilDate | string): void;
}

/** Receives a `Calendar`'s api while it is mounted. */
export interface CalendarController {
  api?: CalendarControllerApi;
}

/** A controller for a `Calendar`: pass it as `controller`, read `api` once mounted. */
export function createCalendarController(): CalendarController {
  return {};
}

export const Calendar = defineComponent({
  name: "Calendar",
  inheritAttrs: false,
  props: {
    ...schema.props,
    month: { type: Object, required: false },
    defaultMonth: { type: Object, required: false },
    today: { type: Object, required: false },
    weekStartsOn: { type: Number, required: false },
    showOutsideDays: { type: Boolean, default: undefined },
    fixedWeeks: { type: Boolean, default: undefined },
    selected: { type: Object, required: false },
    isDateDisabled: { type: Function, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    locale: { type: String, default: "en-US" },
    header: { type: Boolean, default: false },
    min: { type: Object, required: false },
    max: { type: Object, required: false },
    label: { type: String, default: "Calendar" },
    id: { type: String, required: false },
    /** How the value holds days: one, a start/end range, or a set. */
    mode: { type: String as PropType<CalendarMode>, default: undefined },
    /** The selection (`v-model:value`): ISO text, an ISO list, or a range pair. */
    value: { type: [String, Array, Object] as PropType<CalendarValueInput>, default: undefined },
    defaultValue: { type: [String, Array, Object] as PropType<CalendarValueInput>, default: undefined },
    /** Days that cannot be chosen and that a range cannot span. */
    unavailable: {
      type: [String, Array, Object, Function] as PropType<DateMatcher | readonly DateMatcher[]>,
      default: undefined,
    },
    allowUnavailable: { type: Boolean, default: false },
    /** Single mode: pressing the selected day clears it. */
    deselectable: { type: Boolean, default: false },
    minDays: { type: Number, default: undefined },
    maxDays: { type: Number, default: undefined },
    /** How many months show side by side. */
    months: { type: Number, default: undefined },
    /** `"page"` steps by all shown months. */
    pageBy: { type: String as PropType<"month" | "page">, default: "month" },
    monthFormat: { type: String as PropType<"long" | "short" | "numeric">, default: undefined },
    weekdayFormat: { type: String as PropType<"narrow" | "short" | "long">, default: undefined },
    controller: { type: Object as PropType<CalendarController>, default: undefined },
  },
  emits: {
    ...schema.emits,
    change: (_value: CalendarSelectValue, _details: { reason: string }) => true,
    "update:value": (_value: CalendarSelectValue) => true,
  },
  setup(props, { attrs, slots, emit, expose }) {
    const compound = (): boolean =>
      slots.default !== undefined ||
      props.mode !== undefined ||
      props.value !== undefined ||
      props.defaultValue !== undefined ||
      props.unavailable !== undefined ||
      props.months !== undefined ||
      props.monthFormat !== undefined ||
      props.weekdayFormat !== undefined ||
      props.deselectable ||
      props.minDays !== undefined ||
      props.maxDays !== undefined;
    const mode = (): CalendarMode => props.mode ?? "single";
    const own = shallowRef<CalendarValueInput>(props.defaultValue);
    const hovered = ref<string | undefined>(undefined);
    const current = (): CalendarValueInput => (props.value !== undefined ? props.value : own.value);
    const selection = computed(() => calendarSelection(current(), mode()));
    let committed: CalendarValueInput = props.defaultValue;
    const emitValue = (next: CalendarValueInput, reason: string): void => {
      if (props.value === undefined) own.value = next;
      const after = calendarSelection(next, mode());
      if (mode() !== "range" || after.start === undefined || after.end !== undefined) committed = next;
      emit("change", next as CalendarSelectValue, { reason });
      emit("update:value", next as CalendarSelectValue);
    };
    const isUnavailable = (date: CivilDate): boolean => matchesDate(date, props.unavailable);
    let kernel: PrimitiveCalendarApi | undefined;
    const selectDay = (date: CivilDate): void => {
      if (props.disabled || props.readOnly) return;
      const outcome = selectCalendarDay(selection.value, date, {
        mode: mode(),
        deselectable: props.deselectable,
        allowUnavailable: props.allowUnavailable,
        minDays: props.minDays,
        maxDays: props.maxDays,
        isUnavailable,
        isDisabled: (day) => kernel?.isDisabled(day) ?? false,
      });
      if (outcome === undefined) return;
      emit("select", date as never);
      hovered.value = undefined;
      emitValue(outcome.value, "day-press");
    };

    const handle = usePrimitive(
      calendarPrimitive,
      schema.bind(props, () => {
        if (!compound()) return {};
        const primary = selection.value.primary;
        return {
          selected: mode() === "single" ? primary : undefined,
          defaultMonth: (props.defaultMonth as CivilDate | undefined) ?? primary,
          header: true,
          onSelect: selectDay,
        };
      }),
    );
    kernel = handle.api as PrimitiveCalendarApi;
    const api = kernel;
    const controllerApi: CalendarControllerApi = {
      ...api,
      setValue: (next) => emitValue(next, "imperative"),
      focus: (target) => {
        const date = toCivilDate(target);
        if (date === undefined) return;
        api.pickMonth(startOfMonth(date));
        api.moveTo(date);
      },
      setMonth: (target) => {
        const date = toCivilDate(target);
        if (date !== undefined) api.pickMonth(startOfMonth(date));
      },
    };
    if (props.controller !== undefined) props.controller.api = controllerApi;
    onBeforeUnmount(() => {
      if (props.controller?.api === controllerApi) delete props.controller.api;
    });
    expose({ api: controllerApi });

    const count = (): number => Math.max(1, Math.floor(props.months ?? 1) || 1);
    const shown = (): CivilDate => {
      void handle.revision.value;
      return startOfMonth(api.month());
    };
    provideCalendarScope({
      handle,
      months: () => {
        void handle.revision.value;
        return api.months();
      },
      years: () => {
        void handle.revision.value;
        return api.years();
      },
      month: shown,
      locale: () => props.locale,
      weekStartsOn: () => props.weekStartsOn ?? 0,
      showOutsideDays: () => props.showOutsideDays !== false,
      fixedWeeks: () => props.fixedWeeks === true,
      count,
      pageBy: () => props.pageBy,
      monthFormat: () => props.monthFormat ?? "long",
      weekdayFormat: () => props.weekdayFormat ?? "short",
      mode,
      allowUnavailable: () => props.allowUnavailable,
      selection: () => selection.value,
      hovered: () => hovered.value,
      today: () => props.today as CivilDate | undefined,
      canStep: () =>
        calendarStepBounds({
          month: shown(),
          months: count(),
          min: props.min as CivilDate | undefined,
          max: props.max as CivilDate | undefined,
          disabled: props.disabled,
        }),
      isUnavailable,
      isDisabled: (date) => api.isDisabled(date),
      stepMonth: (delta) => api.pickMonth(addMonths(shown(), delta)),
      selectDay: (date) => api.select(date),
      hoverDay: (iso) => {
        if (mode() === "range") hovered.value = iso;
      },
      selectMonth: (year, month) => api.pickMonth({ year, month, day: 1 }),
    });

    const renderCompound = () =>
      h(
        "div",
        {
          "data-slot": "calendar",
          "data-disabled": props.disabled ? "" : undefined,
          id: props.id,
          ...attrs,
          onMouseleave: () => {
            if (mode() === "range") hovered.value = undefined;
          },
          onKeydown: (event: KeyboardEvent) => {
            const open = selection.value;
            if (event.key !== "Escape" || mode() !== "range" || open.start === undefined || open.end !== undefined) {
              return;
            }
            event.preventDefault();
            hovered.value = undefined;
            emitValue(committed, "escape");
          },
        },
        (slots.default?.() ?? defaultCalendarParts(count())) as never,
      );

    const stateOf = (name: string, address?: { index: number }): Record<string, unknown> => {
      return (handle.part(name, address)?.state ?? {}) as Record<string, unknown>;
    };

    return () => {
      void handle.revision.value;
      if (compound()) return renderCompound();
      const weekdayCells = Array.from({ length: 7 }, (_, index) =>
        renderPart(handle, "weekday", { key: index }, String(stateOf("weekday", { index })["name"] ?? ""), { index }),
      );
      const weekdays = renderPart(handle, "weekdays", { key: "weekdays" }, weekdayCells);

      const weeks = api.grid().weeks;
      let offset = 0;
      const weekRows = weeks.map((week, index) => {
        const rowOffset = offset;
        const cells = week.map((cell, position) =>
          renderPart(
            handle,
            "day",
            { key: formatISODate(cell.date) },
            String(cell.date.day),
            { index: rowOffset + position },
          ),
        );
        offset += week.length;
        return renderPart(handle, "week", { key: `week:${formatISODate(week[0]?.date ?? (props.month as CivilDate))}` }, cells, { index });
      });

      const host: Record<string, unknown> = {
        id: props.id,
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      const grid = renderPart(handle, "root", host, [
        h(Fragment, null, [weekdays, ...(weekRows)]),
      ]);

      if (!props.header) {
        return grid;
      }
      const heading = renderPart(handle, "heading", { key: "heading" }, String(stateOf("heading")["text"] ?? ""));
      const monthSelect = renderPart(handle, "month", { key: "month" },
        api.months().map((choice) =>
          h("option", {
            key: choice.value,
            value: String(choice.value),
            disabled: choice.disabled === true ? true : undefined,
          }, choice.label),
        ));
      const yearSelect = renderPart(handle, "year", { key: "year" },
        api.years().map((year) =>
          h("option", { key: year, value: String(year) }, String(year)),
        ));
      const headerRow = renderPart(handle, "header", { key: "header" }, [
        h(Fragment, null, [heading, monthSelect, yearSelect]),
      ]);
      return renderPart(handle, "frame", {}, [h(Fragment, null, [headerRow, grid])]);
    };
  },
});

/** Props for `Calendar`. */
export type CalendarProps = InstanceType<typeof Calendar>["$props"];
