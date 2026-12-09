// The date picker's composition parts: the field (`end` for a range's second
// field), the disclosure button, the panel (`DatePickerContent`, which hosts
// the calendar parts), the hint, the clear button and preset buttons.
//
// `DatePicker` provides a `DatePickerScope` around its children; a part marks
// the scope as used while the children are created, which is how the picker
// knows the host composed it. `DatePickerContent` positions the panel against
// the field (or its `anchor`) and provides the calendar scope the calendar
// parts read, with the picker's selection.

import { createContext, createEffect, createSignal, onCleanup, Show, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { Portal } from "solid-js/web";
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
  Alignment,
  CalendarMode,
  CalendarSelection,
  PopupPlacement,
  LogicalSide,
  PositionOffset,
  PositionBinding,
  PrimitiveCalendarApi,
  PrimitiveDatePickerApi,
  Rect,
  Side,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { CalendarScopeContext } from "./calendar-compound";

interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LooseHandle = HeadlessHandle<any, any, any>;

/** The placement options a picker and its content take. */
export interface DatePickerPlacement {
  placement?: PopupPlacement | undefined;
  side?: Side | LogicalSide | undefined;
  align?: Alignment | undefined;
  offset?: PositionOffset | undefined;
  alignOffset?: PositionOffset | undefined;
  padding?: number | undefined;
  boundary?: (() => Rect | undefined) | undefined;
  arrow?: (() => HTMLElement | undefined) | undefined;
  arrowPadding?: number | undefined;
}

/** What the picker's parts read; members are accessors so a render tracks them. */
export interface DatePickerScope {
  readonly handle: LooseHandle;
  readonly kernel: PrimitiveDatePickerApi;
  use(): void;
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
  placement(): DatePickerPlacement;
  container(): HTMLElement | undefined;
  setField(node: HTMLInputElement | null): void;
  field(): HTMLInputElement | null;
  setTrigger(node: HTMLButtonElement | null): void;
  trigger(): HTMLButtonElement | null;
  setPanel(node: HTMLElement | null): void;
}

export const DatePickerScopeContext = createContext<DatePickerScope>();

const addMonths = (date: CivilDate, delta: number): CivilDate => {
  const total = date.year * 12 + (date.month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1, day: 1 };
};
const isoOf = (date: CivilDate): string =>
  `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;

/** The date field; `end` makes it a range's second field. */
export function DatePickerInput(props: JSX.InputHTMLAttributes<HTMLInputElement> & { end?: boolean | undefined }): JSX.Element {
  const scope = useContext(DatePickerScopeContext);
  const [local, rest] = splitProps(props, ["end"]);
  if (scope === undefined) return <input data-part="input" data-slot="date-picker-input" {...rest} />;
  scope.use();
  if (scope.mode() !== "range") {
    return usePart(scope.handle, "input", () => ({
      placeholder: datePlaceholder(scope.locale()),
      ...rest,
      id: rest.id ?? scope.id(),
      ref: (node: HTMLInputElement) => scope.setField(node),
    }));
  }
  const end = local.end === true;
  return (
    <input
      type="text"
      inputMode="numeric"
      autocomplete="off"
      disabled={scope.disabled() || undefined}
      readOnly={scope.readOnly() || undefined}
      aria-haspopup="dialog"
      aria-expanded={scope.open() ? "true" : "false"}
      data-slot="date-picker-input"
      data-end={end ? "" : undefined}
      placeholder={datePlaceholder(scope.locale())}
      {...rest}
      id={end ? rest.id : (rest.id ?? scope.id())}
      value={end ? scope.endText() : scope.startText()}
      ref={(node) => {
        if (!end) scope.setField(node);
      }}
      onInput={(event) => scope.setText(end, event.currentTarget.value)}
      onKeyDown={(event) => {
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
      }}
      onBlur={() => scope.commitText(end)}
    />
  );
}

/** The disclosure button that toggles the panel. */
export function DatePickerTrigger(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const scope = useContext(DatePickerScopeContext);
  const [local, rest] = splitProps(props, ["children"]);
  if (scope === undefined) return <button type="button" data-part="trigger" {...props} />;
  scope.use();
  return usePart(scope.handle, "trigger", () => ({
    ...rest,
    ref: (node: HTMLButtonElement) => scope.setTrigger(node),
    children: local.children ?? "▾",
  }));
}

/** The panel, positioned against the field (or `anchor`); it hosts the calendar parts. */
export function DatePickerContent(
  props: JSX.HTMLAttributes<HTMLDivElement> &
    DatePickerPlacement & { anchor?: Element | null | (() => Element | undefined) | undefined },
): JSX.Element {
  const scope = useContext(DatePickerScopeContext);
  const [local, placement, rest] = splitProps(
    props,
    ["children", "anchor", "style"],
    ["placement", "side", "align", "offset", "alignOffset", "padding", "boundary", "arrow", "arrowPadding"],
  );
  if (scope === undefined) return null;
  scope.use();
  const [hovered, setHovered] = createSignal<string | undefined>(undefined);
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
        setHovered(undefined);
        scope.selectDay(date);
      },
      disabled: scope.disabled(),
      readOnly: scope.readOnly(),
      header: true,
    };
  });
  const api = calendar.api as unknown as PrimitiveCalendarApi;
  const shown = (): CivilDate => {
    const month = scope.visibleMonth();
    return { year: month.year, month: month.month, day: 1 };
  };
  const calendarScope = {
    handle: calendar as unknown as LooseHandle,
    months: () => {
      calendar.revision();
      return api.months();
    },
    years: () => {
      calendar.revision();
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
    hovered: () => (scope.mode() === "range" && scope.selection().end === undefined ? hovered() : undefined),
    today: scope.today,
    canStep: () =>
      calendarStepBounds({ month: shown(), months: scope.count(), min: scope.min(), max: scope.max(), disabled: scope.disabled() }),
    isUnavailable: scope.isUnavailable,
    isDisabled: (date: CivilDate) => scope.kernel.calendarDisabled(date),
    stepMonth: (delta: number) => scope.setVisibleMonth(addMonths(shown(), delta)),
    selectDay: (date: CivilDate) => api.select(date),
    hoverDay: (iso: string | undefined) => setHovered(iso),
    selectMonth: (year: number, month: number) => scope.setVisibleMonth({ year, month, day: 1 }),
  };

  const [panel, setPanel] = createSignal<HTMLElement | null>(null);
  let binding: PositionBinding | null = null;
  createEffect(() => {
    const node = panel();
    const open = scope.open();
    const anchorProp = local.anchor;
    const anchor = typeof anchorProp === "function" ? anchorProp() : (anchorProp ?? scope.field() ?? scope.trigger());
    binding?.destroy();
    binding = null;
    if (!open || node === null || anchor === null || anchor === undefined) return;
    const base = scope.placement();
    const resolved = resolvePlacement({
      placement: placement.placement ?? (placement.side === undefined ? base.placement : undefined),
      side: placement.side ?? base.side,
      align: placement.align ?? base.align,
      offset: placement.offset ?? base.offset,
      alignOffset: placement.alignOffset ?? base.alignOffset,
      padding: placement.padding ?? base.padding,
      boundary: placement.boundary ?? base.boundary,
      defaultPlacement: "bottom-start",
      defaultOffset: 4,
    });
    binding = positionElement(anchor, node, {
      placement: resolved.placement,
      offset: resolved.offset,
      alignOffset: placement.alignOffset ?? base.alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
      arrow: placement.arrow ?? base.arrow,
      arrowPadding: placement.arrowPadding ?? base.arrowPadding,
    } as never);
  });
  onCleanup(() => binding?.destroy());

  const body = (): JSX.Element => (
    <CalendarScopeContext.Provider value={calendarScope}>{local.children}</CalendarScopeContext.Provider>
  );
  return (
    <Show when={scope.open()}>
      <Portal mount={scope.container() ?? document.body}>
        {usePart(scope.handle, "panel", () => ({
          ...rest,
          ref: (node: HTMLElement) => {
            setPanel(node);
            scope.setPanel(node);
          },
          style: { position: "fixed", left: "0", top: "0", ...(typeof local.style === "object" ? local.style : {}) },
          onMouseLeave: () => setHovered(undefined),
          children: body,
        }))}
      </Portal>
    </Show>
  );
}

/** The value spelled out, else the hint, else the locale's format; a function child receives `{ example }`. */
export function DatePickerHint(
  props: Omit<JSX.HTMLAttributes<HTMLSpanElement>, "children"> & {
    children?: JSX.Element | ((state: { example: string }) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(DatePickerScopeContext);
  const [local, rest] = splitProps(props, ["children"]);
  if (scope === undefined) return <span data-part="hint" {...rest} />;
  scope.use();
  const value = (): CivilDate | undefined =>
    scope.mode() === "range" ? toCivilDate(scope.selection().start) : scope.single();
  const placeholder = (): string => scope.hint() || datePlaceholder(scope.locale());
  return (
    <span
      data-part="hint"
      data-slot="date-picker-hint"
      data-placeholder={value() === undefined && !scope.hint() ? "" : undefined}
      {...rest}
    >
      {(() => {
        const children = local.children;
        if (typeof children === "function") return children({ example: placeholder() });
        if (children !== undefined) return children;
        const day = value();
        return day === undefined ? placeholder() : longDateText(day, scope.locale());
      })()}
    </span>
  );
}

/** Empties the picker (both ends of a range). */
export function DatePickerClear(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const scope = useContext(DatePickerScopeContext);
  const [local, rest] = splitProps(props, ["children"]);
  scope?.use();
  return (
    <button
      type="button"
      aria-label="Clear date"
      disabled={scope?.disabled() || undefined}
      data-part="clear"
      data-slot="date-picker-clear"
      data-empty={scope?.empty() ? "" : undefined}
      {...rest}
      onClick={(event) => {
        if (!event.defaultPrevented) scope?.clear();
      }}
    >
      {local.children ?? "×"}
    </button>
  );
}

/** Selects the day (or `[start, end]`) it holds; pressed while that is the value. */
export function DatePickerPreset(
  props: Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "value"> & {
    value: CivilDate | string | readonly (CivilDate | string)[];
  },
): JSX.Element {
  const scope = useContext(DatePickerScopeContext);
  const [local, rest] = splitProps(props, ["value", "children"]);
  scope?.use();
  const selected = (): boolean => {
    if (scope === undefined) return false;
    if (Array.isArray(local.value)) {
      const range = calendarSelection(local.value as readonly string[], "range");
      const current = scope.selection();
      return range.start !== undefined && range.start === current.start && (range.end === undefined || range.end === current.end);
    }
    const day = toCivilDate(local.value as CivilDate | string);
    const single = scope.single();
    return day !== undefined && single !== undefined && isoOf(day) === isoOf(single);
  };
  return (
    <button
      type="button"
      aria-pressed={selected() ? "true" : "false"}
      data-part="preset"
      data-slot="date-picker-preset"
      data-selected={selected() ? "" : undefined}
      {...rest}
      onClick={(event) => {
        if (!event.defaultPrevented) scope?.choosePreset(local.value);
      }}
    >
      {local.children}
    </button>
  );
}
