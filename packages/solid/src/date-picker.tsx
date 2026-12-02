// The Solid adapter for the date-picker primitive.
//
// The primitive owns the date, the raw text, the open/close contract, the visible
// month, the bounds, the presets and every attribute; Solid owns the elements, the
// inline calendar in the panel and the focus return a DOM-free kernel cannot do.
//
// The panel mounts the real `Calendar` component — `Show` keeps it mounted only
// while the panel is open, so its roving tabindex and keyboard contract are the
// same ones a standalone calendar has. A chosen day calls `api.choose()`, which
// writes the value and closes the panel; focus then continues in the field.
//
// Escape and the trigger return focus to the control that opened the panel: the
// wrapper's own handler is merged after the primitive's, and the primitive's
// `preventDefault` is what says the key closed an open panel.
//
// @stable — follows semver.

import { Index, Show, createEffect, createMemo, createSignal, onCleanup, splitProps } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { calendarSelection, datePickerPrimitive, matchesDate, selectCalendarDay, toCivilDate } from "@bevelo/core";
import type {
  CalendarMode,
  DateMatcher,
  DatePickerPartState,
  PrimitiveDatePickerApi,
  PrimitiveDatePickerOptions,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { DatePickerScopeContext } from "./date-picker-compound";
import type { DatePickerPlacement, DatePickerScope } from "./date-picker-compound";
import { Calendar } from "./calendar";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** One quick choice in the panel, like "Last 7 days". */
interface DatePickerPresetItem {
  readonly label: string;
  readonly value: CivilDate;
}

/**
 * A civil date. `@bevelo/date` is not a Solid dependency, so the wrapper names
 * the shape structurally; a host's `CivilDate` from that package is the same type.
 */
interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

type DayInput = CivilDate | string;
type PickerValue = DayInput | null | readonly DayInput[] | { start?: DayInput; end?: DayInput };

/** The kernel api plus the methods that need the elements Solid owns. */
export interface DatePickerApi extends PrimitiveDatePickerApi {
  focus(): void;
  setValue(next: PickerValue | undefined): void;
}

/** A controller for a `DatePicker`: its api, once the field is mounted. */
export function createDatePickerController(): Controller<DatePickerApi> {
  return createController<DatePickerApi>();
}

export type DatePickerProps = DatePickerPlacement & {
  /** A day (`CivilDate` or ISO text), or in range mode `[start, end]`. */
  value?: PickerValue | undefined;
  defaultValue?: PickerValue | undefined;
  min?: DayInput;
  max?: DayInput;
  /** `"range"` holds a start and an end, each with its own field. */
  mode?: CalendarMode | undefined;
  /** Days that cannot be chosen and that a range cannot span. */
  unavailable?: DateMatcher | readonly DateMatcher[] | undefined;
  allowUnavailable?: boolean | undefined;
  /** Pressing the selected day clears it. */
  deselectable?: boolean | undefined;
  minDays?: number | undefined;
  maxDays?: number | undefined;
  /** Close the panel after a day press (default true). */
  closeOnSelect?: boolean | undefined;
  /** Close the panel on a press outside the picker and its panel (default true). */
  dismissible?: boolean | undefined;
  months?: number | undefined;
  pageBy?: "month" | "page" | undefined;
  monthFormat?: "long" | "short" | "numeric" | undefined;
  weekdayFormat?: "narrow" | "short" | "long" | undefined;
  /** A range's start carrier name (default `name`). */
  startName?: string | undefined;
  /** A range's end carrier name (default `name`). */
  endName?: string | undefined;
  /** Where the panel portals. */
  container?: HTMLElement | (() => HTMLElement | undefined) | undefined;
  /** Receives the picker's api while it is mounted. */
  controller?: Controller<DatePickerApi> | undefined;
  disabled?: boolean;
  /** Keeps the field focusable and the panel openable, but refuses a change. */
  readOnly?: boolean;
  /** Form field name: a named picker renders a hidden ISO carrier. */
  name?: string;
  /** Marks the carrier for the browser's own validation. */
  required?: boolean;
  /** Accessible name of the field and the panel. */
  label?: string;
  /** BCP 47 tag for parsing and for the calendar's weekday names. */
  locale?: string;
  /** First column of the calendar grid. */
  weekStartsOn?: number;
  /** What the calendar marks as today; never read from the clock. */
  today?: CivilDate;
  /** Called for every calendar day so a host can block dates (bounds always apply). */
  isDateDisabled?: (date: CivilDate) => boolean;
  /** A format hint under the field, referenced by its `aria-describedby`. */
  hint?: string;
  /** Renders the clear button beside the field. */
  clearable?: boolean;
  /** Buttons at the bottom of the panel that select a value they hold. */
  presets?: readonly DatePickerPresetItem[];
  /** Reports the value (text for text values, a tuple in range mode) and why it changed. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the value follows the shape the host passed
  onChange?: (date: any, details: { reason: string }) => void;
  /** Controlled panel state; leave out for the picker to own it. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Host markup for the panel's content slot (the view's `panelSlot`). */
  children?: JSX.Element;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<DatePickerPartState>;
  /** The root element. */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "min",
  "max",
  "disabled",
  "readOnly",
  "name",
  "required",
  "label",
  "locale",
  "weekStartsOn",
  "today",
  "isDateDisabled",
  "hint",
  "clearable",
  "presets",
  "onChange",
  "open",
  "defaultOpen",
  "onOpenChange",
  "id",
  "children",
  "render",
  "ref",
] as const;

type LooseHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One shared empty list: the kernel compares options by identity, so a fresh
 * `[]` per read would look like a change. */
const NO_PRESETS: readonly DatePickerPresetItem[] = [];

/** A reactive text node: Solid re-runs the read, unlike a plain function child. */
function reactiveText(read: () => string): JSX.Element {
  return <>{((): JSX.Element => read()) as unknown as JSX.Element}</>;
}

/** One preset button, addressed by its position in the list. */
function DatePickerPresetRow(props: {
  readonly handle: LooseHandle;
  readonly index: number;
  readonly preset: Accessor<DatePickerPresetItem>;
}): JSX.Element {
  const content = (): JSX.Element => reactiveText(() => props.preset().label);
  return usePart(
    props.handle,
    "preset",
    () => ({ children: content }),
    undefined,
    { index: props.index },
  );
}

const COMPOSED_KEYS = [
  "mode",
  "unavailable",
  "allowUnavailable",
  "deselectable",
  "minDays",
  "maxDays",
  "closeOnSelect",
  "dismissible",
  "months",
  "pageBy",
  "monthFormat",
  "weekdayFormat",
  "startName",
  "endName",
  "container",
  "controller",
  "placement",
  "side",
  "align",
  "offset",
  "alignOffset",
  "padding",
  "boundary",
  "arrow",
  "arrowPadding",
] as const;

/**
 * The date picker. Children that hold the picker's parts
 * (./date-picker-compound) compose it: the host places the field(s), the
 * trigger, the hint and the panel with the calendar parts. That shape carries a
 * range, unavailable days, deselecting, range limits, `closeOnSelect`, several
 * months and the formats. Other children land in the panel.
 */
export function DatePicker(props: DatePickerProps): JSX.Element {
  const [local, composed, element] = splitProps(props, OPTION_KEYS, COMPOSED_KEYS);
  const range = (): boolean => composed.mode === "range";
  const iso = (date: CivilDate | undefined): string =>
    date === undefined
      ? ""
      : `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
  const pairOf = (input: PickerValue | undefined) => {
    const selection = calendarSelection(input as never, "range");
    return { start: toCivilDate(selection.start), end: toCivilDate(selection.end) };
  };
  const [ownRange, setOwnRange] = createSignal(pairOf(local.defaultValue));
  const pair = () => (local.value !== undefined ? pairOf(local.value) : ownRange());
  const [startText, setStartText] = createSignal(iso(pair().start));
  const [endText, setEndText] = createSignal(iso(pair().end));
  createEffect(() => {
    if (!range() || local.value === undefined) return;
    setStartText(iso(pair().start));
    setEndText(iso(pair().end));
  });
  const [visible, setVisible] = createSignal<CivilDate | undefined>(undefined);
  let used = false;
  const textMode = (): boolean =>
    typeof local.value === "string" ||
    local.value === null ||
    typeof local.defaultValue === "string" ||
    (used && local.value === undefined && local.defaultValue === undefined);
  let reason = "change";
  // React's rule: the details argument goes only to a callback that declares it.
  const report = (value: unknown, why: string): void => {
    const callback = local.onChange;
    if (callback === undefined) return;
    if (callback.length >= 2) callback(value, { reason: why });
    else (callback as (value: unknown) => void)(value);
  };

  const options = (): Partial<PrimitiveDatePickerOptions> => ({
    ...(range()
      ? pair().start === undefined
        ? {}
        : { value: pair().start }
      : toCivilDate(local.value as DayInput | undefined) === undefined
        ? {}
        : { value: toCivilDate(local.value as DayInput) }),
    ...(range() || toCivilDate(local.defaultValue as DayInput | undefined) === undefined
      ? range() && pairOf(local.defaultValue).start !== undefined
        ? { defaultValue: pairOf(local.defaultValue).start }
        : {}
      : { defaultValue: toCivilDate(local.defaultValue as DayInput) }),
    ...(toCivilDate(local.min) === undefined ? {} : { min: toCivilDate(local.min) }),
    ...(toCivilDate(local.max) === undefined ? {} : { max: toCivilDate(local.max) }),
    ...(local.today === undefined ? {} : { today: local.today }),
    ...(local.isDateDisabled === undefined ? {} : { isDateDisabled: local.isDateDisabled }),
    ...(local.open === undefined ? {} : { open: local.open }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    name: range() ? "" : (local.name ?? ""),
    required: local.required === true,
    label: local.label ?? "Date",
    locale: local.locale ?? "en-US",
    weekStartsOn: local.weekStartsOn ?? 0,
    hint: local.hint ?? "",
    clearable: local.clearable === true,
    presets: local.presets ?? NO_PRESETS,
    defaultOpen: local.defaultOpen === true,
    onChange: (next: CivilDate | undefined) => {
      const textual = textMode() && (typeof local.value !== "object" || local.value === null);
      const why = reason;
      reason = "change";
      report(textual ? (next === undefined ? null : iso(next)) : next, why);
    },
    ...(local.onOpenChange === undefined ? {} : { onOpenChange: local.onOpenChange }),
  });

  const handle = usePrimitive(datePickerPrimitive, options);
  const api = handle.api;
  const kernel = api as unknown as PrimitiveDatePickerApi;
  const state = (): DatePickerPartState => handle.state() as unknown as DatePickerPartState;
  const isOpen = (): boolean => state().open === true;

  const [field, setField] = createSignal<HTMLInputElement | null>(null);
  const [trigger, setTrigger] = createSignal<HTMLButtonElement | null>(null);
  let panelNode: HTMLElement | null = null;
  let rootNode: HTMLElement | null = null;
  const single = (): CivilDate | undefined => {
    handle.revision();
    return kernel.value();
  };
  const selection = createMemo(() =>
    range()
      ? calendarSelection([iso(pair().start), iso(pair().end)].filter(Boolean), "range")
      : calendarSelection(single() === undefined ? undefined : iso(single()), "single"),
  );
  const isUnavailable = (date: CivilDate): boolean => matchesDate(date, composed.unavailable);
  const emitRange = (start: CivilDate | undefined, end: CivilDate | undefined, why: string): void => {
    if (local.value === undefined) setOwnRange({ start, end });
    setStartText(iso(start));
    setEndText(iso(end));
    kernel.setText(iso(start));
    report(start && end ? [iso(start), iso(end)] : start ? [iso(start)] : null, why);
  };
  const closeOnSelect = (): boolean => composed.closeOnSelect !== false;
  const selectDay = (date: CivilDate): void => {
    if (local.disabled === true || local.readOnly === true) return;
    const outcome = selectCalendarDay(selection(), date, {
      mode: range() ? "range" : "single",
      deselectable: composed.deselectable,
      allowUnavailable: composed.allowUnavailable,
      minDays: composed.minDays,
      maxDays: composed.maxDays,
      isUnavailable,
      isDisabled: (day) => kernel.calendarDisabled(day),
    });
    if (outcome === undefined || kernel.calendarDisabled(date)) return;
    if (range()) {
      const [start, end] = (outcome.value as readonly string[]).map((day) => toCivilDate(day));
      emitRange(start, end, "day-press");
      if (end !== undefined && closeOnSelect()) {
        kernel.close();
        field()?.focus();
      }
      return;
    }
    reason = "day-press";
    if (outcome.value === undefined) {
      kernel.clearDate();
      if (closeOnSelect()) kernel.close();
      return;
    }
    if (closeOnSelect()) kernel.choose(date);
    else {
      kernel.setText(iso(date));
      kernel.commitField();
    }
    setVisible({ year: date.year, month: date.month, day: 1 });
  };
  const compare = (a: CivilDate, b: CivilDate): number => iso(a).localeCompare(iso(b));
  const commitText = (end: boolean): void => {
    if (!range()) return;
    const text = end ? endText() : startText();
    const parsed = toCivilDate(text);
    const { start: s, end: e } = pair();
    if (parsed !== undefined) {
      if (end) {
        if (s && compare(parsed, s) < 0) emitRange(parsed, s, "input");
        else emitRange(s, parsed, "input");
      } else {
        if (e && compare(parsed, e) > 0) emitRange(e, parsed, "input");
        else emitRange(parsed, e, "input");
        setVisible({ year: parsed.year, month: parsed.month, day: 1 });
      }
    } else if (text.trim() === "") {
      if (end) emitRange(s, undefined, "input");
      else emitRange(undefined, e, "input");
    }
  };
  const choosePreset = (value: DayInput | readonly DayInput[]): void => {
    if (local.disabled === true || local.readOnly === true) return;
    if (Array.isArray(value)) {
      const start = toCivilDate(value[0]);
      if (start !== undefined) {
        emitRange(start, toCivilDate(value[1]), "preset");
        setVisible({ year: start.year, month: start.month, day: 1 });
      }
      if (closeOnSelect()) kernel.close();
      return;
    }
    const day = toCivilDate(value as DayInput);
    if (day === undefined) return;
    reason = "preset";
    kernel.choose(day);
    setVisible({ year: day.year, month: day.month, day: 1 });
  };
  const clearValue = (): void => {
    if (local.disabled === true || local.readOnly === true) return;
    if (range()) emitRange(undefined, undefined, "clear");
    else {
      reason = "clear";
      kernel.clearDate();
    }
    field()?.focus();
  };
  useControllerAttach(composed.controller, {
    ...kernel,
    close: () => {
      kernel.close();
      field()?.focus();
    },
    focus: () => field()?.focus(),
    setValue: (next: PickerValue | undefined) => {
      if (range()) {
        const { start, end } = pairOf(next);
        emitRange(start, end, "imperative");
        if (start) setVisible({ year: start.year, month: start.month, day: 1 });
        return;
      }
      reason = "imperative";
      const day = toCivilDate(next as DayInput | null | undefined);
      if (day !== undefined) {
        kernel.choose(day);
        setVisible({ year: day.year, month: day.month, day: 1 });
      } else kernel.clearDate();
    },
  });
  createEffect(() => {
    if (!isOpen() || composed.dismissible === false) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootNode?.contains(target) || panelNode?.contains(target)) return;
      kernel.close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    onCleanup(() => document.removeEventListener("pointerdown", onPointerDown, true));
  });
  const scope: DatePickerScope = {
    handle: handle as unknown as LooseHandle,
    kernel,
    use: () => {
      used = true;
    },
    mode: () => (range() ? "range" : "single"),
    open: isOpen,
    disabled: () => local.disabled === true,
    readOnly: () => local.readOnly === true,
    id: () => local.id,
    hint: () => local.hint ?? "",
    locale: () => local.locale ?? "en-US",
    weekStartsOn: () => local.weekStartsOn ?? 0,
    count: () => Math.max(1, Math.floor(composed.months ?? 1) || 1),
    pageBy: () => composed.pageBy ?? "month",
    monthFormat: () => composed.monthFormat ?? "long",
    weekdayFormat: () => composed.weekdayFormat ?? "short",
    today: () => toCivilDate(local.today),
    min: () => toCivilDate(local.min),
    max: () => toCivilDate(local.max),
    allowUnavailable: () => composed.allowUnavailable === true,
    isUnavailable,
    selection,
    single,
    empty: () => (range() ? pair().start === undefined && pair().end === undefined : single() === undefined),
    startText,
    endText,
    setText: (end, text) => (end ? setEndText(text) : setStartText(text)),
    commitText,
    selectDay,
    choosePreset,
    clear: clearValue,
    visibleMonth: () => {
      handle.revision();
      return visible() ?? kernel.visibleMonth();
    },
    setVisibleMonth: (month) => setVisible({ year: month.year, month: month.month, day: 1 }),
    placement: () => ({
      placement: composed.placement,
      side: composed.side,
      align: composed.align,
      offset: composed.offset,
      alignOffset: composed.alignOffset,
      padding: composed.padding,
      boundary: composed.boundary,
      arrow: composed.arrow,
      arrowPadding: composed.arrowPadding,
    }),
    container: () => (typeof composed.container === "function" ? composed.container() : composed.container),
    setField,
    field,
    setTrigger,
    trigger,
    setPanel: (node) => {
      panelNode = node;
    },
  };
  const tree = <DatePickerScopeContext.Provider value={scope}>{local.children}</DatePickerScopeContext.Provider>;
  if (used) {
    const carrier = (name: () => string, value: () => CivilDate | undefined): JSX.Element => (
      <Show when={name() !== ""}>
        <input
          type="hidden"
          name={name()}
          required={local.required === true || undefined}
          disabled={local.disabled === true || undefined}
          value={iso(value())}
        />
      </Show>
    );
    return usePart<DatePickerPartState>(
      handle,
      "root",
      () => ({
        ...element,
        ref: (node: HTMLElement) => {
          rootNode = node;
        },
        children: (
          <>
            {tree}
            {carrier(
              () => (range() ? (composed.startName ?? local.name ?? "") : (local.name ?? "")),
              () => (range() ? pair().start : single()),
            )}
            {carrier(
              () => (range() ? (composed.endName ?? local.name ?? "") : ""),
              () => pair().end,
            )}
          </>
        ),
      }),
      local.render,
    );
  }

  const hostRef = local.ref as
    | ((node: HTMLElement | null) => void)
    | { current: HTMLElement | null }
    | null
    | undefined;
  const setRoot = (node: HTMLElement | null): void => {
    rootNode = node;
    if (typeof hostRef === "function") {
      hostRef(node);
    } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
      hostRef.current = node;
    }
  };

  // The field, the clear button, the trigger and the hint, in the view's order.
  const fieldNode = usePart<DatePickerPartState>(handle, "input", () => ({
    id: local.id,
    ref: (node: HTMLInputElement) => setField(node),
  }));
  const clearIcon = usePart(handle, "clear-icon", () => ({ children: "\u00d7" }));
  const clear = usePart(handle, "clear", () => ({ children: clearIcon }));
  const triggerIcon = usePart(handle, "trigger-icon", () => ({ children: "\u25be" }));
  const triggerNode = usePart(handle, "trigger", () => ({
    children: triggerIcon,
  }));
  const hintText = (): JSX.Element => reactiveText(() => local.hint ?? "");
  const hintNode = usePart(handle, "hint", () => ({ children: hintText }));

  // The inline panel. Every part is `when`-gated on `open` in the primitive, so
  // reading them unconditionally renders nothing while closed.
  const previous = usePart(handle, "previous", () => ({
    children: <span aria-hidden="true">{"\u2039"}</span>,
  }));
  const next = usePart(handle, "next", () => ({
    children: <span aria-hidden="true">{"\u203a"}</span>,
  }));
  const nav = usePart(handle, "panel-nav", () => ({ children: [previous, next] }));

  // The panel's month and value are read through memos that track the instance's
  // revision: a Solid component body runs once, so a bare `api.visibleMonth()`
  // would freeze the month the panel opened on.
  const visibleMonth = createMemo(() => {
    handle.revision();
    return api.visibleMonth();
  });
  const selectedDate = createMemo(() => {
    handle.revision();
    return api.value();
  });

  const calendar = (
    <Show when={state().open}>
      <Calendar
        month={visibleMonth()}
        selected={selectedDate()}
        today={local.today}
        weekStartsOn={local.weekStartsOn ?? 0}
        locale={local.locale ?? "en-US"}
        label={api.calendarLabel()}
        isDateDisabled={(date: CivilDate) => api.calendarDisabled(date)}
        onSelect={(date: CivilDate) => api.choose(date)}
      />
    </Show>
  );
  const calendarHost = usePart(handle, "calendar-host", () => ({ children: calendar }));

  const presetContent = (): JSX.Element => (
    <Index each={local.presets ?? NO_PRESETS}>
      {(preset, index) => (
        <DatePickerPresetRow
          handle={handle as unknown as LooseHandle}
          index={index}
          preset={preset}
        />
      )}
    </Index>
  );
  const panelContent = usePart(handle, "panel-content", () => ({ children: tree }));
  const panel = usePart(handle, "panel", () => ({
    ref: (node: HTMLElement) => {
      panelNode = node;
    },
    children: [nav, calendarHost, presetContent(), panelContent],
  }));
  const carrier = usePart(handle, "carrier", () => ({}));

  return usePart<DatePickerPartState>(
    handle,
    "root",
    () => ({
      ...element,
      ref: setRoot,
      children: [fieldNode, clear, triggerNode, hintNode, panel, carrier],
    }),
    local.render,
  );
}
