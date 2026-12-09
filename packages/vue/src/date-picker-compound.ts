// The date picker's composition parts: the field (`end` for a range's second
// field), the disclosure button, the panel (`DatePickerContent`, which hosts
// the calendar parts), the hint, the clear button and preset buttons.
//
// `DatePicker` provides a `DatePickerScope` when its default slot holds any of
// these parts. `DatePickerContent` positions the panel against the field (or
// its `anchor`) and provides the calendar scope the calendar parts read, with
// the picker's selection, so a range previews and commits inside the panel.
//
// Internal: the parts are exported from the package root; the scope is not.

import { defineComponent, h, inject, onBeforeUnmount, provide, ref, watchPostEffect } from "vue";
import type { InjectionKey, PropType, VNode } from "vue";
import {
  calendarPrimitive,
  calendarSelection,
  calendarStepBounds,
  datePlaceholder,
  longDateText,
  positionElement,
  resolvePlacement,
  toCivilDate,
} from "@bevelo/core";
import type {
  CalendarMode,
  CalendarSelection,
  PopupPlacement,
  PositionOffset,
  PositionBinding,
  PrimitiveCalendarApi,
  PrimitiveDatePickerApi,
  Rect,
} from "@bevelo/core";
import type { CivilDate } from "@bevelo/date";
import { addMonths, formatISODate, startOfMonth } from "@bevelo/date";
import type { HeadlessHandle } from "./headless";
import { renderPart, usePrimitive } from "./headless";
import { provideCalendarScope } from "./calendar-compound";
import { placementProps } from "./placement";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LooseHandle = HeadlessHandle<any, any, any>;

/** What the picker's parts read; members are getters so a render tracks them. */
export interface DatePickerScope {
  readonly handle: LooseHandle;
  readonly kernel: PrimitiveDatePickerApi;
  mode(): CalendarMode;
  open(): boolean;
  disabled(): boolean;
  readOnly(): boolean;
  id(): string | undefined;
  hint(): string;
  locale(): string;
  weekStartsOn(): number;
  count(): number;
  pageBy(): "month" | "page";
  monthFormat(): "long" | "short" | "numeric";
  weekdayFormat(): "narrow" | "short" | "long";
  today(): CivilDate | undefined;
  min(): CivilDate | undefined;
  max(): CivilDate | undefined;
  allowUnavailable(): boolean;
  isUnavailable(date: CivilDate): boolean;
  selection(): CalendarSelection;
  single(): CivilDate | undefined;
  empty(): boolean;
  startText(): string;
  endText(): string;
  setText(end: boolean, text: string): void;
  commitText(end: boolean): void;
  selectDay(date: CivilDate): void;
  choosePreset(value: CivilDate | string | readonly (CivilDate | string)[]): void;
  clear(): void;
  visibleMonth(): CivilDate;
  setVisibleMonth(month: CivilDate): void;
  placement(): {
    placement?: PopupPlacement | undefined;
    offset?: PositionOffset | undefined;
    alignOffset?: PositionOffset | undefined;
    padding?: number | undefined;
    boundary?: (() => Rect | undefined) | undefined;
    arrow?: (() => HTMLElement | undefined) | undefined;
    arrowPadding?: number | undefined;
  };
  readonly field: { value: HTMLInputElement | null };
  readonly trigger: { value: HTMLButtonElement | null };
  readonly panel: { value: HTMLElement | null };
}

export const datePickerScopeKey: InjectionKey<DatePickerScope> = Symbol("date-picker-scope");

const elementRef =
  <T extends Element>(holder: { value: T | null }, kind: { new (): T }) =>
  (node: unknown) => {
    holder.value = node instanceof kind ? node : null;
  };

/** The date field; `end` makes it a range's second field. */
export const DatePickerInput = defineComponent({
  name: "DatePickerInput",
  inheritAttrs: false,
  props: { end: { type: Boolean, default: false } },
  setup(props, { attrs }) {
    const scope = inject(datePickerScopeKey, null);
    return () => {
      if (scope === null) return h("input", { "data-part": "input", "data-slot": "date-picker-input", ...attrs });
      if (scope.mode() !== "range") {
        return renderPart(scope.handle, "input", {
          placeholder: datePlaceholder(scope.locale()),
          ...attrs,
          id: (attrs.id as string | undefined) ?? scope.id(),
          ref: elementRef(scope.field, HTMLInputElement),
        });
      }
      const end = props.end;
      return h("input", {
        type: "text",
        inputmode: "numeric",
        autocomplete: "off",
        disabled: scope.disabled() || undefined,
        readonly: scope.readOnly() || undefined,
        "aria-haspopup": "dialog",
        "aria-expanded": scope.open() ? "true" : "false",
        "data-slot": "date-picker-input",
        "data-end": end ? "" : undefined,
        placeholder: datePlaceholder(scope.locale()),
        ...attrs,
        id: end ? attrs.id : ((attrs.id as string | undefined) ?? scope.id()),
        value: end ? scope.endText() : scope.startText(),
        ...(end ? {} : { ref: elementRef(scope.field, HTMLInputElement) }),
        onInput: (event: Event) => scope.setText(end, (event.currentTarget as HTMLInputElement).value),
        onKeydown: (event: KeyboardEvent) => {
          if (event.defaultPrevented) return;
          if (event.key === "Enter") {
            event.preventDefault();
            scope.commitText(end);
            scope.kernel.open();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            scope.kernel.open();
          } else if (event.key === "Escape") {
            event.preventDefault();
            scope.kernel.close();
          }
        },
        onBlur: () => scope.commitText(end),
      });
    };
  },
});

/** The disclosure button that toggles the panel. */
export const DatePickerTrigger = defineComponent({
  name: "DatePickerTrigger",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = inject(datePickerScopeKey, null);
    return () => {
      if (scope === null) return h("button", { type: "button", "data-part": "trigger", ...attrs }, slots.default?.());
      return renderPart(
        scope.handle,
        "trigger",
        { ...attrs, ref: elementRef(scope.trigger, HTMLButtonElement) },
        slots.default?.() ?? "▾",
      );
    };
  },
});

/** The panel, positioned against the field (or `anchor`); it hosts the calendar parts. */
export const DatePickerContent = defineComponent({
  name: "DatePickerContent",
  inheritAttrs: false,
  props: {
    ...placementProps,
    anchor: { type: [Object, Function] as PropType<Element | null | (() => Element | undefined)>, default: undefined },
    arrow: { type: Function as PropType<() => HTMLElement | undefined>, default: undefined },
    arrowPadding: { type: Number, default: undefined },
  },
  setup(props, { attrs, slots }) {
    const scope = inject(datePickerScopeKey, null);
    if (scope === null) return () => null;
    const hovered = ref<string | undefined>(undefined);
    const calendar = usePrimitive(calendarPrimitive, () => {
      const single = scope.mode() === "range" ? undefined : scope.single();
      return {
        month: scope.visibleMonth(),
        ...(scope.today() === undefined ? {} : { today: scope.today() }),
        weekStartsOn: scope.weekStartsOn(),
        locale: scope.locale(),
        ...(scope.min() === undefined ? {} : { min: scope.min() }),
        ...(scope.max() === undefined ? {} : { max: scope.max() }),
        ...(single === undefined ? {} : { selected: single }),
        isDateDisabled: (date: CivilDate) => scope.kernel.calendarDisabled(date),
        onMonthChange: (month: CivilDate) => scope.setVisibleMonth(month),
        onSelect: (date: CivilDate) => {
          hovered.value = undefined;
          scope.selectDay(date);
        },
        disabled: scope.disabled(),
        readOnly: scope.readOnly(),
        header: true,
      };
    });
    const api = calendar.api as PrimitiveCalendarApi;
    const shown = () => startOfMonth(scope.visibleMonth());
    provideCalendarScope({
      handle: calendar,
      months: () => {
        void calendar.revision.value;
        return api.months();
      },
      years: () => {
        void calendar.revision.value;
        return api.years();
      },
      month: shown,
      locale: scope.locale,
      weekStartsOn: scope.weekStartsOn,
      showOutsideDays: () => true,
      fixedWeeks: () => false,
      count: scope.count,
      pageBy: scope.pageBy,
      monthFormat: scope.monthFormat,
      weekdayFormat: scope.weekdayFormat,
      mode: scope.mode,
      allowUnavailable: scope.allowUnavailable,
      selection: scope.selection,
      hovered: () => (scope.mode() === "range" && scope.selection().end === undefined ? hovered.value : undefined),
      today: scope.today,
      canStep: () =>
        calendarStepBounds({ month: shown(), months: scope.count(), min: scope.min(), max: scope.max(), disabled: scope.disabled() }),
      isUnavailable: scope.isUnavailable,
      isDisabled: (date) => scope.kernel.calendarDisabled(date),
      stepMonth: (delta) => scope.setVisibleMonth(addMonths(shown(), delta)),
      selectDay: (date) => api.select(date),
      hoverDay: (iso) => {
        hovered.value = iso;
      },
      selectMonth: (year, month) => scope.setVisibleMonth({ year, month, day: 1 }),
    });

    let binding: PositionBinding | null = null;
    watchPostEffect(() => {
      const open = scope.open();
      const panel = scope.panel.value;
      const anchorProp = props.anchor;
      const anchor =
        typeof anchorProp === "function" ? anchorProp() : (anchorProp ?? scope.field.value ?? scope.trigger.value);
      binding?.destroy();
      binding = null;
      if (!open || panel === null || anchor === null || anchor === undefined) return;
      const base = scope.placement();
      const resolved = resolvePlacement({
        placement: props.placement ?? base.placement,
        side: props.side,
        align: props.align,
        offset: props.offset ?? base.offset,
        alignOffset: props.alignOffset ?? base.alignOffset,
        padding: props.padding ?? base.padding,
        boundary: props.boundary ?? base.boundary,
        defaultPlacement: "bottom-start",
        defaultOffset: 4,
      });
      binding = positionElement(anchor, panel, {
        placement: resolved.placement,
        offset: resolved.offset,
        alignOffset: props.alignOffset ?? base.alignOffset,
        padding: resolved.padding,
        boundary: resolved.boundary,
        arrow: props.arrow ?? base.arrow,
        arrowPadding: props.arrowPadding ?? base.arrowPadding,
      } as never);
    });
    onBeforeUnmount(() => binding?.destroy());

    return () =>
      renderPart(
        scope.handle,
        "panel",
        {
          ...attrs,
          ref: (node: unknown) => {
            scope.panel.value = node instanceof HTMLElement ? node : null;
          },
          style: { position: "fixed", left: "0", top: "0", ...((attrs.style as object | undefined) ?? {}) },
          onMouseleave: () => {
            hovered.value = undefined;
          },
        },
        slots.default?.(),
        { portal: true },
      );
  },
});

/** The value spelled out, else the hint, else the locale's format; the default slot receives `{ example }`. */
export const DatePickerHint = defineComponent({
  name: "DatePickerHint",
  setup(_props, { attrs, slots }) {
    const scope = inject(datePickerScopeKey, null);
    return () => {
      if (scope === null) return h("span", { "data-part": "hint", ...attrs }, slots.default?.({ example: "" }));
      const value = scope.mode() === "range" ? toCivilDate(scope.selection().start) : scope.single();
      const placeholder = scope.hint() || datePlaceholder(scope.locale());
      const content =
        slots.default?.({ example: placeholder }) ?? (value === undefined ? placeholder : longDateText(value, scope.locale()));
      return h(
        "span",
        {
          "data-part": "hint",
          "data-slot": "date-picker-hint",
          "data-placeholder": value === undefined && !scope.hint() ? "" : undefined,
          ...attrs,
        },
        content,
      );
    };
  },
});

/** Empties the picker (both ends of a range). */
export const DatePickerClear = defineComponent({
  name: "DatePickerClear",
  setup(_props, { attrs, slots }) {
    const scope = inject(datePickerScopeKey, null);
    return () =>
      h(
        "button",
        {
          type: "button",
          "aria-label": "Clear date",
          disabled: scope?.disabled() || undefined,
          "data-part": "clear",
          "data-slot": "date-picker-clear",
          "data-empty": scope?.empty() ? "" : undefined,
          ...attrs,
          onClick: (event: MouseEvent) => {
            if (!event.defaultPrevented) scope?.clear();
          },
        },
        slots.default?.() ?? "×",
      );
  },
});

/** Selects the day (or `[start, end]`) it holds; pressed while that is the value. */
export const DatePickerPreset = defineComponent({
  name: "DatePickerPreset",
  props: {
    value: { type: [Object, String, Array] as PropType<CivilDate | string | readonly (CivilDate | string)[]>, required: true },
  },
  setup(props, { attrs, slots }) {
    const scope = inject(datePickerScopeKey, null);
    return () => {
      let selected = false;
      if (scope !== null) {
        if (Array.isArray(props.value)) {
          const range = calendarSelection(props.value as readonly string[], "range");
          const current = scope.selection();
          selected = range.start !== undefined && range.start === current.start && (range.end === undefined || range.end === current.end);
        } else {
          const day = toCivilDate(props.value as CivilDate | string);
          const single = scope.single();
          selected = day !== undefined && single !== undefined && formatISODate(day) === formatISODate(single);
        }
      }
      return h(
        "button",
        {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "data-part": "preset",
          "data-slot": "date-picker-preset",
          "data-selected": selected ? "" : undefined,
          ...attrs,
          onClick: (event: MouseEvent) => {
            if (!event.defaultPrevented) scope?.choosePreset(props.value);
          },
        },
        slots.default?.(),
      );
    };
  },
});

const PARTS = new Set<unknown>([DatePickerInput, DatePickerTrigger, DatePickerContent, DatePickerHint, DatePickerClear, DatePickerPreset]);

/** Whether slot content holds any picker part, at any depth. */
export function hasPickerParts(nodes: readonly VNode[] | undefined): boolean {
  if (nodes === undefined) return false;
  return nodes.some((node) => {
    if (PARTS.has(node.type)) return true;
    if (Array.isArray(node.children)) return hasPickerParts(node.children as VNode[]);
    return false;
  });
}

export function provideDatePickerScope(scope: DatePickerScope): void {
  provide(datePickerScopeKey, scope);
}
