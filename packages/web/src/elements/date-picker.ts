// <bevelo-date-picker> — strict custom element: a date field with clear and
// trigger buttons in the host, and a panel portalled to the layer root that
// holds month navigation, a <bevelo-calendar>, the presets and any light-DOM
// children. The panel is positioned against the field while open (`placement`,
// `side`, `align`, `offset`, `align-offset`, `padding`, and the `boundary`,
// `arrow` and `arrowPadding` properties). Form-associated: the date is
// submitted as `YYYY-MM-DD`.
//
// A `mode`, `unavailable` days, the selection rules, `close-on-select="false"`,
// `months`, the formats, ISO text values or a render property switch to the
// composed picker: the panel's calendar is the composed `<bevelo-calendar>`
// (its marks, range preview and rules), `mode="range"` shows a start and an end
// field with `start-name`/`end-name` carriers, and `bevelo-change` reports
// `{ value, reason }` with ISO text (a tuple in range mode). A press outside the
// picker closes the panel unless `dismissible="false"`.
//
// @stable — follows semver.

import { datePickerPrimitive } from "@bevelo/core/primitives/date-picker";
import { calendarSelection, datePlaceholder, longDateText, PLACEMENTS, positionElement, resolvePlacement, toCivilDate } from "@bevelo/core";
import type {
  Alignment,
  CalendarSelectValue,
  CalendarValueInput,
  LogicalSide,
  PopupPlacement,
  PositionBinding,
  PositionOffset,
  PrimitiveDatePickerApi,
  Rect,
  Side,
} from "@bevelo/core";
import { createHostState, defineStrictElement, portalContainerOf, portalled } from "../strict/element";
import type { FormAssociation } from "../strict/element";
import { toFormValue } from "../strict/form-value";
import "./calendar";
import type { StrictTreeChild } from "../strict/element";

interface CivilDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** `bevelo-change`'s detail on the composed picker. */
export interface DatePickerChangeDetail {
  readonly value: string | readonly string[] | null;
  readonly reason: string;
}

/** The kernel api plus the methods that need the element. */
export interface DatePickerApi extends PrimitiveDatePickerApi {
  focus(): void;
  setValue(next: CivilDay | string | readonly string[] | null | undefined): void;
}

interface Composed {
  start: CivilDay | undefined;
  end: CivilDay | undefined;
  startText: string;
  endText: string;
  visible: CivilDay | undefined;
  reason: string;
}

type DateInputValue = CivilDay | string | null | undefined;

function isCivilDay(value: unknown): value is CivilDay {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const candidate = value as { year?: unknown; month?: unknown; day?: unknown };
  return typeof candidate.year === "number" && typeof candidate.month === "number" && typeof candidate.day === "number";
}

function dateInputValue(value: unknown): DateInputValue {
  if (value === null || value === undefined || typeof value === "string") return value;
  return isCivilDay(value) ? value : undefined;
}

const LOGICAL_SIDES = ["inline-start", "inline-end"] as const;
const SIDE_VALUES: readonly (Side | LogicalSide)[] = ["top", "bottom", "left", "right", ...LOGICAL_SIDES];
const ALIGN_VALUES: readonly Alignment[] = ["start", "center", "end"];
const PLACEMENT_VALUES: readonly PopupPlacement[] = [
  ...PLACEMENTS,
  ...LOGICAL_SIDES.flatMap((side): readonly PopupPlacement[] => [side, `${side}-start`, `${side}-end`]),
];

function stringAmong<T extends string>(value: unknown, values: readonly T[]): T | undefined {
  return typeof value === "string" ? values.find((candidate) => candidate === value) : undefined;
}

function positionOffset(value: unknown): PositionOffset | undefined {
  if (typeof value === "number") return value;
  if (typeof value === "function") return value as PositionOffset;
  return undefined;
}

type Host = HTMLElement & {
  instance: { api: PrimitiveDatePickerApi; options(): Record<string, unknown> };
  renderNow(): void;
  value?: CalendarValueInput;
  defaultValue?: CalendarValueInput;
  boundary?: (() => Rect | undefined) | undefined;
  arrow?: (() => Element | undefined) | undefined;
  arrowPadding?: number | undefined;
  [key: string]: unknown;
};

const PANEL_STYLE = "position: fixed; left: 0; top: 0;";
const COMPOSED_KEYS = ["mode", "unavailable", "deselectable", "minDays", "maxDays", "months", "monthFormat", "weekdayFormat", "renderDay", "renderHeading", "renderWeekday", "renderHint"];
const bindings = new WeakMap<HTMLElement, { panel: Element; key: string; binding: PositionBinding }>();
const dismissers = new WeakMap<HTMLElement, (event: Event) => void>();

const iso = (date: CivilDay | undefined): string =>
  date === undefined
    ? ""
    : `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;

function release(host: HTMLElement): void {
  bindings.get(host)?.binding.destroy();
  bindings.delete(host);
}

function composedOf(host: Host, options: Record<string, unknown>): boolean {
  return (
    COMPOSED_KEYS.some((key) => options[key] !== undefined || host[key] !== undefined) ||
    options.closeOnSelect === false ||
    typeof options.rawValue === "string" ||
    typeof options.rawDefault === "string" ||
    Array.isArray(host.value) ||
    Array.isArray(host.defaultValue)
  );
}

const stateOf = createHostState<Host, Composed>((host) => {
  const initial = calendarSelection(host.value ?? host.defaultValue ?? host.getAttribute("default-value"), "range");
  const start = toCivilDate(initial.start);
  const end = toCivilDate(initial.end);
  return { start, end, startText: iso(start), endText: iso(end), visible: undefined, reason: "change" };
});

function report(host: Host, value: DatePickerChangeDetail["value"], reason: string): void {
  host.dispatchEvent(new CustomEvent<DatePickerChangeDetail>("bevelo-change", { detail: { value, reason }, composed: true }));
}

function emitRange(host: Host, start: CivilDay | undefined, end: CivilDay | undefined, reason: string): void {
  const state = stateOf(host);
  Object.assign(state, { start, end, startText: iso(start), endText: iso(end) });
  host.instance.api.setText(iso(start));
  host.renderNow();
  report(host, start && end ? [iso(start), iso(end)] : start ? [iso(start)] : null, reason);
}

function commitText(host: Host, end: boolean): void {
  const state = stateOf(host);
  const text = end ? state.endText : state.startText;
  const parsed = toCivilDate(text);
  if (parsed !== undefined) {
    if (end) {
      if (state.start && iso(parsed) < iso(state.start)) emitRange(host, parsed, state.start, "input");
      else emitRange(host, state.start, parsed, "input");
    } else {
      if (state.end && iso(parsed) > iso(state.end)) emitRange(host, state.end, parsed, "input");
      else emitRange(host, parsed, state.end, "input");
      state.visible = { year: parsed.year, month: parsed.month, day: 1 };
    }
  } else if (text.trim() === "") {
    if (end) emitRange(host, state.start, undefined, "input");
    else emitRange(host, undefined, state.end, "input");
  }
}

function onCalendarChange(host: Host, detail: { value: CalendarSelectValue; reason: string }): void {
  if (detail.reason !== "day-press") return;
  const options = host.instance.options();
  const api = host.instance.api;
  const close = options.closeOnSelect !== false;
  if (options.mode === "range") {
    const [start, end] = ((detail.value ?? []) as readonly string[]).map((day) => toCivilDate(day));
    emitRange(host, start, end, "day-press");
    if (end !== undefined && close) {
      api.close();
      host.querySelector("input")?.focus();
    }
    return;
  }
  const state = stateOf(host);
  state.reason = "day-press";
  const day = toCivilDate(detail.value as string | undefined);
  if (day === undefined) {
    api.clearDate();
    if (close) api.close();
    return;
  }
  if (close) api.choose(day);
  else {
    api.setText(iso(day));
    api.commitField();
  }
  state.visible = { year: day.year, month: day.month, day: 1 };
  host.renderNow();
}

function rangeField(host: Host, end: boolean, options: Record<string, unknown>, open: boolean): StrictTreeChild {
  const state = stateOf(host);
  return {
    tag: "input",
    key: end ? "end" : "start",
    attrs: {
      type: "text",
      inputmode: "numeric",
      autocomplete: "off",
      "data-slot": "date-picker-input",
      "data-end": end ? "" : undefined,
      "aria-haspopup": "dialog",
      "aria-expanded": open ? "true" : "false",
      placeholder: datePlaceholder((options.locale as string | undefined) ?? "en-US"),
      value: end ? state.endText : state.startText,
      disabled: options.disabled === true ? true : undefined,
    },
    on: {
      input: (event) => {
        const text = (event.currentTarget as HTMLInputElement).value;
        if (end) state.endText = text;
        else state.startText = text;
      },
      blur: () => commitText(host, end),
      keydown: (event) => {
        const key = (event as KeyboardEvent).key;
        if (key === "Enter") {
          event.preventDefault();
          commitText(host, end);
          host.instance.api.open();
        } else if (key === "ArrowDown") {
          event.preventDefault();
          host.instance.api.open();
        } else if (key === "Escape") {
          event.preventDefault();
          host.instance.api.close();
        }
      },
    },
  };
}

const pickerField: FormAssociation = {
  value: (instance) => {
    const options = instance.options() as Record<string, unknown>;
    if (options.mode === "range") return null;
    const raw = options.value !== undefined ? options.value : (instance.get() as { internal?: unknown }).internal;
    return toFormValue(raw);
  },
};

export const UiDatePickerElement = defineStrictElement(datePickerPrimitive, {
  tag: "bevelo-date-picker",
  form: pickerField,
  bindings: {
    value: "text",
    defaultValue: "text",
    mode: "text",
    allowUnavailable: "boolean",
    deselectable: "boolean",
    minDays: "number",
    maxDays: "number",
    closeOnSelect: "boolean",
    dismissible: "boolean",
    months: "number",
    pageBy: "text",
    monthFormat: "text",
    weekdayFormat: "text",
    startName: "text",
    endName: "text",
    placement: "text",
    side: "text",
    align: "text",
    offset: "number",
    alignOffset: "number",
    padding: "number",
  },
  properties: ["unavailable", "renderDay", "renderHeading", "renderWeekday", "renderHint", "boundary", "arrow", "arrowPadding"],
  events: {
    onChange: "bevelo-change",
    onOpenChange: "bevelo-open-change",
  },
  mapOptions: (options, host) => {
    if (host === undefined) return { ...options, value: toCivilDate(dateInputValue(options.value)), defaultValue: toCivilDate(dateInputValue(options.defaultValue)) };
    const element = host as Host;
    const mapped: Record<string, unknown> = {
      ...options,
      rawValue: options.value,
      rawDefault: options.defaultValue,
      value: toCivilDate(dateInputValue(options.value)),
      defaultValue: toCivilDate(dateInputValue(options.defaultValue)),
      closeOnSelect: host.hasAttribute("close-on-select") ? host.getAttribute("close-on-select") !== "false" : undefined,
      dismissible: host.hasAttribute("dismissible") ? host.getAttribute("dismissible") !== "false" : undefined,
    };
    if (!composedOf(element, mapped)) return mapped;
    const range = options.mode === "range";
    const state = stateOf(element);
    return {
      ...mapped,
      composed: true,
      name: range ? undefined : mapped.name,
      value: range ? state.start : mapped.value,
      defaultValue: range ? state.start : mapped.defaultValue,
      onChange: (next: CivilDay | undefined) => {
        if (range) return;
        const why = state.reason;
        state.reason = "change";
        report(element, next === undefined ? null : iso(next), why);
      },
    };
  },
  compose: ({ part, slot, instance, options, host }) => {
    const element = host as Host | undefined;
    const open = (instance.get() as { open?: boolean }).open === true || (instance.api as { isOpen?(): boolean }).isOpen?.() === true;
    const composed = options.composed === true && element !== undefined;
    const presets = (options.presets ?? []) as readonly { label: string; value: CivilDay }[];
    const nav = composed
      ? null
      : part("panel-nav", [
          part("previous", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["‹"] }]),
          part("next", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["›"] }]),
        ]);
    const calendar: StrictTreeChild = open ? { tag: "bevelo-calendar", key: composed ? "composed-calendar" : "calendar", attrs: {}, children: [] } : null;
    const rows = presets.map((preset, index) =>
      part("preset", [preset.label], { key: `preset:${preset.label}:${preset.value.year}-${preset.value.month}-${preset.value.day}` }, { index }),
    );
    const panel = part("panel", [nav, part("calendar-host", [calendar]), ...rows, part("panel-content", slot)], { style: PANEL_STYLE });
    const range = composed && options.mode === "range";
    let hint: StrictTreeChild[] = typeof options.hint === "string" ? [options.hint] : [];
    if (composed) {
      const value = range ? stateOf(element).start : (instance.api as PrimitiveDatePickerApi).value();
      const locale = (options.locale as string | undefined) ?? "en-US";
      const example = (options.hint as string | undefined) || datePlaceholder(locale);
      const render = element.renderHint as ((state: { example: string }) => StrictTreeChild) | undefined;
      hint = [render?.({ example }) ?? (value === undefined ? example : longDateText(value, locale))];
    }
    const state = element === undefined ? undefined : stateOf(element);
    const fields: StrictTreeChild[] = range
      ? [
          rangeField(element, false, options, open),
          rangeField(element, true, options, open),
          ...[
            [(options.startName as string | undefined) ?? (host?.getAttribute("name") ?? ""), state?.start],
            [(options.endName as string | undefined) ?? (host?.getAttribute("name") ?? ""), state?.end],
          ].map(([name, day], index) =>
            name ? ({ tag: "input", key: `carrier:${index}`, attrs: { type: "hidden", name: name as string, value: iso(day as CivilDay | undefined) } }) : null,
          ),
        ]
      : [part("input")];
    return [
      part("root", [
        ...fields,
        part("clear", [part("clear-icon", ["×"])]),
        part("trigger", [part("trigger-icon", ["▾"])]),
        composed
          ? { tag: "span", key: "hint", attrs: { "data-part": "hint", "data-slot": "date-picker-hint" }, children: hint }
          : part("hint", hint),
      ]),
      portalled(panel),
    ];
  },
  afterRender: (host, instance) => {
    const element = host as Host;
    const api = instance.api as PrimitiveDatePickerApi;
    const options = instance.options() as Record<string, unknown>;
    const open = api.isOpen();
    const dismiss = dismissers.get(host);
    if (open && options.dismissible !== false && dismiss === undefined) {
      const listener = (event: Event): void => {
        const target = event.target;
        if (!(target instanceof Node)) return;
        if (host.contains(target) || portalContainerOf(host)?.contains(target)) return;
        api.close();
      };
      dismissers.set(host, listener);
      document.addEventListener("pointerdown", listener, true);
    } else if ((!open || options.dismissible === false) && dismiss !== undefined) {
      document.removeEventListener("pointerdown", dismiss, true);
      dismissers.delete(host);
    }
    const container = portalContainerOf(host);
    const calendar = container?.querySelector("bevelo-calendar") ?? null;
    const panel = container?.firstElementChild ?? null;
    if (calendar === null || panel === null) {
      release(host);
      return;
    }
    const today = options.today as CivilDay | undefined;
    if (options.composed === true) {
      const state = stateOf(element);
      const range = options.mode === "range";
      const selected = api.value();
      if (calendar.getAttribute("mode") !== (range ? "range" : "single")) calendar.setAttribute("mode", range ? "range" : "single");
      for (const name of ["months", "page-by", "month-format", "weekday-format", "min-days", "max-days"]) {
        const value = host.getAttribute(name);
        if (value === null) calendar.removeAttribute(name);
        else if (calendar.getAttribute(name) !== value) calendar.setAttribute(name, value);
      }
      for (const name of ["deselectable", "allow-unavailable"]) {
        calendar.toggleAttribute(name, host.hasAttribute(name));
      }
      const listening = calendar as Element & { pickerListener?: boolean };
      if (listening.pickerListener !== true) {
        listening.pickerListener = true;
        calendar.addEventListener("bevelo-change", (event) => onCalendarChange(element, (event as CustomEvent).detail));
      }
      Object.assign(calendar, {
        month: state.visible ?? api.visibleMonth(),
        onMonthChange: (month: CivilDay) => {
          state.visible = { year: month.year, month: month.month, day: 1 };
          element.renderNow();
        },
        label: api.calendarLabel(),
        isDateDisabled: (date: CivilDay) => api.calendarDisabled(date),
        value: range ? [iso(state.start), iso(state.end)].filter(Boolean) : selected === undefined ? [] : iso(selected),
        today,
        unavailable: element.unavailable,
        renderDay: element.renderDay,
        renderHeading: element.renderHeading,
        renderWeekday: element.renderWeekday,
      });
    } else {
      Object.assign(calendar, {
        month: api.visibleMonth(),
        label: api.calendarLabel(),
        isDateDisabled: (date: CivilDay) => api.calendarDisabled(date),
        onSelect: (date: CivilDay) => api.choose(date),
        selected: api.value(),
        today,
      });
    }
    const anchor = host.querySelector("input") ?? host.firstElementChild;
    const resolved = resolvePlacement({
      placement: stringAmong(options.placement, PLACEMENT_VALUES),
      side: stringAmong(options.side, SIDE_VALUES),
      align: stringAmong(options.align, ALIGN_VALUES),
      offset: positionOffset(options.offset),
      alignOffset: positionOffset(options.alignOffset),
      padding: options.padding as number | undefined,
      boundary: element.boundary,
      defaultPlacement: "bottom-start",
      defaultOffset: 4,
    });
    const key = `${resolved.placement}|${String(resolved.offset)}|${String(options.alignOffset)}`;
    if (anchor === null) return;
    const current = bindings.get(host);
    if (current?.panel === panel && current.key === key) return;
    release(host);
    bindings.set(host, {
      panel,
      key,
      binding: positionElement(anchor, panel, {
        placement: resolved.placement,
        offset: resolved.offset,
        alignOffset: positionOffset(options.alignOffset),
        padding: resolved.padding,
        boundary: resolved.boundary,
        arrow: element.arrow,
        arrowPadding: element.arrowPadding as number | undefined,
      }),
    });
  },
  extendApi: (base, host): DatePickerApi => {
    const element = host as Host;
    const instance = element.instance;
    const kernel = base as PrimitiveDatePickerApi;
    return {
      ...kernel,
      close: () => {
        kernel.close();
        host.querySelector("input")?.focus();
      },
      focus: () => host.querySelector("input")?.focus(),
      setValue: (next) => {
        const options = instance.options() as Record<string, unknown>;
        if (options.mode === "range") {
          const pair = calendarSelection(next, "range");
          emitRange(element, toCivilDate(pair.start), toCivilDate(pair.end), "imperative");
          return;
        }
        stateOf(element).reason = "imperative";
        const day = toCivilDate(next as CivilDay | string | null | undefined);
        if (day !== undefined) kernel.choose(day);
        else kernel.clearDate();
      },
    };
  },
  bind: (host) => () => {
    release(host);
    const dismiss = dismissers.get(host);
    if (dismiss !== undefined) document.removeEventListener("pointerdown", dismiss, true);
    dismissers.delete(host);
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-date-picker": InstanceType<typeof UiDatePickerElement>;
  }
}
