// The Vue adapter for `Calendar` on the headless path: the primitive owns the
// month machine, the grid math and the tab stop; Vue owns the cells and the
// focus follow (only a gesture sets `focusIso`, so a mount never steals focus).
//
// @stable — follows semver.

import { defineComponent, ref, h, Fragment, watchPostEffect } from "vue";
import { calendarPrimitive } from "@ui-kit/core";
import type { CivilDate } from "@ui-kit/date";
import { formatISODate } from "@ui-kit/date";
import { usePrimitive, renderPart } from "./headless";

export const Calendar = defineComponent({
  name: "Calendar",
  inheritAttrs: false,
  props: {
    month: { type: Object, required: false },
    defaultMonth: { type: Object, required: false },
    today: { type: Object, required: false },
    weekStartsOn: { type: Number, required: false },
    showOutsideDays: { type: Boolean, required: false },
    fixedWeeks: { type: Boolean, required: false },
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
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(calendarPrimitive, () => ({
      month: props.month,
      defaultMonth: props.defaultMonth,
      today: props.today,
      weekStartsOn: props.weekStartsOn,
      showOutsideDays: props.showOutsideDays,
      fixedWeeks: props.fixedWeeks,
      selected: props.selected,
      isDateDisabled: props.isDateDisabled,
      disabled: props.disabled,
      readOnly: props.readOnly,
      locale: props.locale,
      header: props.header,
      min: props.min,
      max: props.max,
      label: props.label,
      onMonthChange: attrs["onMonthChange"],
      onSelect: attrs["onSelect"],
    }));
    const api = handle.api as {
      grid(): { weeks: readonly (readonly { date: CivilDate }[])[] };
      months(): readonly { value: number; label: string; disabled?: boolean }[];
      years(): readonly number[];
    };

    const gridRef = ref<HTMLElement | null>(null);

    // Focus follows `focusIso`: only a gesture sets it, so a host re-render
    // does not steal focus, while an arrow key lands on the cell the tab stop
    // moved to.
    watchPostEffect(() => {
      void handle.revision.value;
      const focusIso = (handle.state as unknown as { focusIso?: string }).focusIso;
      if (focusIso === undefined) {
        return;
      }
      gridRef.value?.querySelector<HTMLElement>(`[data-date="${focusIso}"]`)?.focus();
    });

    const stateOf = (name: string, address?: { index: number }): Record<string, unknown> => {
      return (handle.part(name as never, address as never)?.state ?? {}) as Record<string, unknown>;
    };

    return () => {
      void handle.revision.value;
      // The weekday header row: always seven columns.
      const weekdayCells = Array.from({ length: 7 }, (_, index) =>
        renderPart(handle as never, "weekday", { key: index }, String(stateOf("weekday", { index })["name"] ?? ""), { index }),
      );
      const weekdays = renderPart(handle as never, "weekdays", { key: "weekdays" }, weekdayCells as never);

      const weeks = api.grid().weeks;
      let offset = 0;
      const weekRows = weeks.map((week, index) => {
        const rowOffset = offset;
        const cells = week.map((cell, position) =>
          renderPart(
            handle as never,
            "day",
            { key: formatISODate(cell.date) },
            String(cell.date.day),
            { index: rowOffset + position },
          ),
        );
        offset += week.length;
        return renderPart(handle as never, "week", { key: `week:${formatISODate(week[0]?.date ?? (props.month as CivilDate))}` }, cells as never, { index });
      });

      const host: Record<string, unknown> = {
        id: props.id,
        ref: (node: unknown) => {
          gridRef.value = node as HTMLElement | null;
        },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onMonthChange" || key === "onSelect" || key === "ref") continue;
        host[key] = value;
      }
      const grid = renderPart(handle as never, "root", host, [
        h(Fragment, null, [weekdays, ...(weekRows as never[])] as never),
      ]);

      if (!props.header) {
        return grid;
      }
      const heading = renderPart(handle as never, "heading", { key: "heading" }, String(stateOf("heading")["text"] ?? ""));
      const monthSelect = renderPart(handle as never, "month", { key: "month" },
        api.months().map((choice) =>
          h("option", {
            key: choice.value,
            value: String(choice.value),
            disabled: choice.disabled === true ? true : undefined,
          }, choice.label),
        ) as never);
      const yearSelect = renderPart(handle as never, "year", { key: "year" },
        api.years().map((year) =>
          h("option", { key: year, value: String(year) }, String(year)),
        ) as never);
      const headerRow = renderPart(handle as never, "header", { key: "header" }, [
        h(Fragment, null, [heading, monthSelect, yearSelect] as never),
      ]);
      return renderPart(handle as never, "frame", {}, [h(Fragment, null, [headerRow, grid] as never)]);
    };
  },
});

/** Props for `Calendar`. */
export type CalendarProps = InstanceType<typeof Calendar>["$props"];
