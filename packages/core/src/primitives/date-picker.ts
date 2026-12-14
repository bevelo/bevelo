// The date picker, on the headless kernel.
//
// A date field with an inline calendar panel. The panel is not portalled, so a
// host that needs a popover gets one from the overlay layer; this primitive is
// the non-floating variant and says so with `role=dialog` plus
// `aria-modal=false`. The kernel owns the date, the raw text, the open state
// machine, the visible month, the bounds, the presets and every attribute; the
// adapter owns the elements and the one thing a DOM-free kernel cannot do —
// moving focus after a close.
//
// The calendar in the panel is not reimplemented here. The adapter mounts the
// real `Calendar` component and feeds it `api.visibleMonth()`, the value, the
// bounds and `api.calendarDisabled`, so the grid, its keyboard contract and its
// roving tabindex have one implementation. That is also why the panel is a set
// of parts rather than one element: `calendar-host` is the node the adapter puts
// that calendar in.
//
// Opening has two paths, and the kernel records which one started it
// (`api.openedFrom()`): Enter/Space on the field, or a press on the disclosure
// button. The adapter returns focus to that control after a close. The kernel
// reports the close through `onOpenChange`; when `open` is supplied the host
// decides whether the panel actually goes away, and the kernel still reports the
// request — a controlled picker whose host ignores it stays open.
//
// The form carrier is a part (`carrier`): a hidden input with the value as ISO
// text, present only when the host names the field, plus `required` so the
// browser's own validation reports an empty field. `formValueCarrier` is the
// same foundation helper the switch uses, so a form sees one shape from both.
//
// @stable

import { listen } from "@bevelo/runtime/events";
import {
  bindDatePickerInput,
  bindDatePickerTrigger,
  focusDatePickerField,
  focusDatePickerOpener,
} from "../bindings/collection-behavior";
import { addMonths, formatDateInput, formatISODate, parseTypedDate, startOfMonth } from "@bevelo/date";
import type { CivilDate } from "@bevelo/date";
import { DEFAULT_TODAY } from "./calendar-logic";
import { isDateInRange } from "./date-input-logic";
import { formValueCarrier } from "../foundation/forms";
import { setComponentValidity } from "../bindings/component-validity";
import { definePrimitive } from "../primitive";
import type { PrimitiveBoundContext, SlotDefinition } from "../primitive";
import { inputKey, inputKeyStroke, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

/** A quick choice in the panel, like "Last 7 days". */
export interface PrimitiveDatePickerPreset {
  readonly label: string;
  readonly value: CivilDate;
}

const NO_PRESETS: readonly PrimitiveDatePickerPreset[] = [];

/** Why a date picker's value changed. */
export type DatePickerValueChangeReason =
  | "item-press"
  | "input-commit"
  | "preset-press"
  | "clear-press"
  | "reset"
  | "imperative";

/** Why a date picker's panel opened or closed. */
export type DatePickerOpenChangeReason =
  | "trigger-press"
  | "item-press"
  | "preset-press"
  | "outside-press"
  | "escape-key"
  | "imperative";

/** The message an input whose text is not a date that can be picked reports. */
export const INVALID_DATE_MESSAGE = "Enter a valid date.";

/** A date as its field shows it: the locale's numeric date, like "10/20/2026". */
export function datePickerText(date: CivilDate | null | undefined, locale: string): string {
  if (date === undefined || date === null) {
    return "";
  }
  return formatDateInput(date, locale) ?? formatISODate(date);
}

const fullDateFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat | null>();

/** A date in words, like "Tuesday, October 20, 2026", as a calendar day's name reads. */
export function datePickerDateName(date: CivilDate, locale: string): string {
  let formatter = fullDateFormatters.get(locale);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat(locale, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      });
    } catch {
      formatter = null;
    }
    fullDateFormatters.set(locale, formatter);
  }
  return formatter === null
    ? formatISODate(date)
    : formatter.format(new Date(Date.UTC(date.year, date.month - 1, date.day)));
}

export type PrimitiveDatePickerOptions = {
  /** Controlled date. When left out, the picker keeps its own copy. */
  value?: CivilDate | undefined;
  /** Starting date when uncontrolled. */
  defaultValue?: CivilDate | undefined;
  /** Earliest selectable day. */
  min?: CivilDate | undefined;
  /** Latest selectable day. */
  max?: CivilDate | undefined;
  disabled?: boolean | undefined;
  /** Keeps the field focusable and the panel openable, but refuses a change. */
  readOnly?: boolean | undefined;
  /** Form field name: a named picker renders a hidden ISO carrier. */
  name?: string | undefined;
  /** Marks the carrier for the browser's own validation. */
  required?: boolean | undefined;
  /** Accessible name of the field and the panel. */
  label?: string | undefined;
  /** BCP 47 tag for parsing and for the calendar's weekday names. */
  locale?: string | undefined;
  /** First column of the calendar grid. */
  weekStartsOn?: number | undefined;
  /** What the calendar marks as today; never read from the clock. */
  today?: CivilDate | undefined;
  /** Called for every calendar day so a host can block dates (bounds always apply). */
  isDateDisabled?: ((date: CivilDate) => boolean) | undefined;
  /** A format hint under the field, referenced by its `aria-describedby`. */
  hint?: string | undefined;
  /** Renders the clear button beside the field. */
  clearable?: boolean | undefined;
  /** Buttons at the bottom of the panel that select a value they hold. */
  presets?: readonly PrimitiveDatePickerPreset[] | undefined;
  /** Reports a committed date, and why it changed. */
  onChange?:
    | ((date: CivilDate | undefined, details: { readonly reason: DatePickerValueChangeReason }) => void)
    | undefined;
  /** Controlled panel state; leave out for the picker to own it. */
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?:
    | ((open: boolean, details: { readonly reason: DatePickerOpenChangeReason }) => void)
    | undefined;
  /** The adapter's stable id seed for the hint's generated id. */
  idSeed?: string | undefined;
};

export type PrimitiveDatePickerState = {
  internal: CivilDate | undefined;
  text: string;
  synced: string;
  /** The panel state when the host does not control `open`. */
  internalOpen: boolean;
  /** The month the panel's calendar shows. */
  visibleMonth: CivilDate;
  /** The text was committed and is not a date that can be picked. */
  invalid: boolean;
  /**
   * The instance's id seed: the adapter's stable seed when it gave one, else a
   * creation counter. Only an id is generated from it (the hint's), so the value
   * never reaches the markup by itself.
   */
  instanceId: string;
};

/** What a render function receives for the picker's root and field. */
export type DatePickerPartState = {
  readonly text: string;
  readonly value: CivilDate | undefined;
  readonly open: boolean;
  readonly empty: boolean;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly state: "closed" | "open";
};

export type PrimitiveDatePickerApi = {
  /** The date currently in effect. */
  value(): CivilDate | undefined;
  /** The raw text the field shows. */
  text(): string;
  /** Replaces the raw text, as typing does. */
  setText(text: string): void;
  /** Reads the typed text: a date that can be picked becomes the value, anything else marks the field invalid. */
  commitField(): void;
  /** The month the panel is showing. */
  visibleMonth(): CivilDate;
  /** Whether the panel is open (and not vetoed by `disabled`). */
  isOpen(): boolean;
  /** Opens the panel, as the field's keys do. */
  open(reason?: DatePickerOpenChangeReason): void;
  /** Closes the panel. */
  close(reason?: DatePickerOpenChangeReason): void;
  /** The disclosure button toggled the panel. */
  toggleFromButton(): void;
  /** Runs the field's key grammar; true when the key was handled. */
  fieldKey(key: string, modifiers?: { readonly altKey?: boolean }): boolean;
  /** Which control opened the panel, for the adapter's focus return. */
  openedFrom(): "field" | "button";
  /** Selects a calendar day, then closes the panel. */
  choose(date: CivilDate, options?: { readonly close?: boolean }): void;
  /** Selects a preset by position, then closes the panel. */
  choosePreset(index: number): void;
  /** Empties the field. */
  clearDate(reason?: DatePickerValueChangeReason): void;
  /** Puts the starting value back, as a form reset does. */
  reset(): void;
  /** Moves the visible month by whole months. */
  stepMonth(delta: number): void;
  /** The bounds plus the host's predicate, as the panel's calendar needs it. */
  calendarDisabled(date: CivilDate): boolean;
  /** The panel calendar's accessible name. */
  calendarLabel(): string;
  /** The hint element's id (and the field's `aria-describedby`). */
  hintId(): string;
  /** Whether the committed text is not a date that can be picked. */
  isInvalid(): boolean;
};

let instanceCounter = 0;

const panelHeadingFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat | null>();

function formatPanelHeading(month: CivilDate, locale: string): string {
  let formatter = panelHeadingFormatters.get(locale);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
    } catch {
      formatter = null;
    }
    panelHeadingFormatters.set(locale, formatter);
  }
  if (formatter === null) {
    return `${String(month.year).padStart(4, "0")}-${String(month.month).padStart(2, "0")}`;
  }
  return formatter.format(new Date(Date.UTC(month.year, month.month - 1, 1)));
}

/**
 * The field's binding: it registers the input for focus return, reports text
 * that is not a date as the input's own validity, so it blocks its form until
 * fixed, and puts the starting value back when its form resets.
 */
function bindPickerInput(
  el: Element,
  ctx: PrimitiveBoundContext<PrimitiveDatePickerOptions, PrimitiveDatePickerState, PrimitiveDatePickerApi>,
): () => void {
  const unregister = bindDatePickerInput(el, ctx);
  if (typeof HTMLInputElement !== "function" || !(el instanceof HTMLInputElement)) {
    return unregister;
  }
  const input = el;
  const report = (): void => {
    setComponentValidity(input, ctx.get().invalid ? INVALID_DATE_MESSAGE : "");
  };
  const onReset = (event: Event): void => {
    if (event.target !== input.form) {
      return;
    }
    ctx.api.reset();
    // The browser writes the input's default text after this event; the value goes back over it.
    setTimeout(() => {
      if (input.isConnected) {
        input.value = ctx.api.text();
      }
    });
  };
  report();
  const unsubscribe = ctx.subscribe(report);
  const stopReset = listen(input.ownerDocument, "reset", onReset, true);
  return () => {
    unsubscribe();
    stopReset();
    unregister();
    if (!input.isConnected) {
      setComponentValidity(input, "");
    }
  };
}

export const datePickerPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveDatePickerOptions,
  PrimitiveDatePickerState,
  PrimitiveDatePickerApi
>({
  name: "date-picker",
  defaults: {
    disabled: false,
    readOnly: false,
    name: "",
    required: false,
    label: "",
    locale: "en-US",
    weekStartsOn: 0,
    today: DEFAULT_TODAY,
    hint: "",
    clearable: false,
    presets: NO_PRESETS,
    defaultOpen: false,
  },
  options: {
    value: "value",
    defaultValue: "value",
    min: "value",
    max: "value",
    disabled: "boolean",
    readOnly: "boolean",
    name: "string",
    required: "boolean",
    label: "string",
    locale: "string",
    weekStartsOn: "number",
    today: "value",
    isDateDisabled: "callback",
    hint: "string",
    clearable: "boolean",
    presets: "list",
    onChange: "callback",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
    idSeed: "string",
  },
  state: (options) => {
    const initial = options.value ?? options.defaultValue ?? undefined;
    const text = datePickerText(initial, options.locale ?? "en-US");
    return {
      internal: initial === undefined ? undefined : { ...initial },
      text,
      synced: text,
      // A disabled picker starts closed even when a controlled open says
      // otherwise: the veto outranks the prop.
      internalOpen:
        options.disabled !== true &&
        (options.open ?? (options.defaultOpen === true)) === true,
      visibleMonth: startOfMonth(initial ?? options.today ?? DEFAULT_TODAY),
      invalid: false,
      instanceId:
        (options.idSeed ?? "") !== ""
          ? (options.idSeed as string)
          : `date-picker-${(instanceCounter += 1)}`,
    };
  },
  sync: (options, state) => {
    const partial: Partial<PrimitiveDatePickerState> = {};
    const value = options.value ?? state.internal;
    const next = datePickerText(value, options.locale ?? "en-US");
    if (next !== state.synced) {
      partial.text = next;
      partial.synced = next;
      partial.invalid = false;
    }
    if (options.open !== undefined) {
      // A controlled open enters the state the same way the internal toggle
      // moves it, so api/state agree with the prop and dropping host
      // control later leaves the panel where the user sees it.
      partial.internalOpen = options.open === true && options.disabled !== true;
    }
    return Object.keys(partial).length === 0 ? undefined : partial;
  },
  api: ({ get, set, options, emit }) => {
    let openedFrom: "field" | "button" = "field";

    const readValue = (): CivilDate | undefined => options().value ?? get().internal;

    const isOpen = (): boolean => {
      const current = options();
      if (current.disabled === true) {
        return false;
      }
      return current.open ?? get().internalOpen;
    };

    const isoOf = (date: CivilDate | undefined): string =>
      date === undefined ? "" : formatISODate(date);

    /** Writes a value into the field and reports it when it changed. */
    const writeValue = (next: CivilDate | undefined, reason: DatePickerValueChangeReason): void => {
      const current = options();
      // Read-only refuses the write, not the render: the field keeps showing the
      // date the host gave it, and no change is reported.
      if (current.readOnly === true) {
        return;
      }
      const changed = isoOf(readValue()) !== isoOf(next);
      const copy = next === undefined ? undefined : { ...next };
      const text = datePickerText(copy, current.locale ?? "en-US");
      set({
        text,
        synced: text,
        invalid: false,
        ...(current.value === undefined ? { internal: copy } : {}),
      });
      if (changed) {
        emit("onChange", copy, { reason });
      }
    };

    const blocked = (date: CivilDate): boolean => {
      const current = options();
      return (
        !isDateInRange(date, current.min, current.max) || current.isDateDisabled?.(date) === true
      );
    };

    const commitField = (): void => {
      const current = options();
      if (current.disabled === true || current.readOnly === true) {
        return;
      }
      const raw = get().text;
      if (raw === get().synced && !get().invalid) {
        return;
      }
      if (raw.trim() === "") {
        writeValue(undefined, "input-commit");
        return;
      }
      const parsed = parseTypedDate(raw, current.locale ?? "en-US", {
        referenceDate: current.today ?? DEFAULT_TODAY,
      });
      if (parsed === undefined || blocked(parsed)) {
        set({ invalid: true });
        return;
      }
      writeValue(parsed, "input-commit");
      set({ visibleMonth: startOfMonth(parsed) });
    };

    const setOpen = (next: boolean, reason: DatePickerOpenChangeReason): void => {
      const current = options();
      if (next && current.disabled === true) {
        return;
      }
      if (isOpen() === next) {
        return;
      }
      set({ internalOpen: next });
      emit("onOpenChange", next, { reason });
      if (next) {
        const value = readValue();
        if (value !== undefined) {
          set({ visibleMonth: startOfMonth(value) });
        }
      }
    };

    const apiObj: PrimitiveDatePickerApi = {
      value: readValue,
      text: () => get().text,
      setText(text) {
        set({ text });
      },
      commitField,
      visibleMonth: () => get().visibleMonth,
      isOpen,
      open(reason = "imperative") {
        // The imperative open has no trigger; closing returns to the field.
        openedFrom = "field";
        setOpen(true, reason);
      },
      close(reason = "imperative") {
        setOpen(false, reason);
      },
      toggleFromButton() {
        if (options().disabled === true) {
          return;
        }
        if (isOpen()) {
          setOpen(false, "trigger-press");
          return;
        }
        openedFrom = "button";
        setOpen(true, "trigger-press");
      },
      fieldKey(key, modifiers) {
        if (key === "Enter") {
          commitField();
          return true;
        }
        if (key === "ArrowDown" && modifiers?.altKey === true && !isOpen()) {
          openedFrom = "field";
          setOpen(true, "trigger-press");
          return true;
        }
        return false;
      },
      openedFrom: () => openedFrom,
      choose(date, chooseOptions) {
        writeValue(date, "item-press");
        set({ visibleMonth: startOfMonth(date) });
        if (chooseOptions?.close === false) {
          return;
        }
        setOpen(false, "item-press");
        focusDatePickerOpener(apiObj, openedFrom);
      },
      choosePreset(index) {
        const current = options();
        const preset = (current.presets ?? NO_PRESETS)[index];
        if (preset === undefined) {
          return;
        }
        if (current.disabled === true || !isDateInRange(preset.value, current.min, current.max)) {
          return;
        }
        writeValue({ ...preset.value }, "preset-press");
        set({ visibleMonth: startOfMonth(preset.value) });
        setOpen(false, "preset-press");
        focusDatePickerOpener(apiObj, openedFrom);
      },
      clearDate(reason = "clear-press") {
        if (options().disabled === true) {
          return;
        }
        writeValue(undefined, reason);
      },
      reset() {
        const current = options();
        if (current.value !== undefined) {
          return;
        }
        writeValue(current.defaultValue, "reset");
      },
      stepMonth(delta) {
        set({ visibleMonth: addMonths(get().visibleMonth, delta) });
      },
      calendarDisabled(date) {
        const current = options();
        return (
          !isDateInRange(date, current.min, current.max) ||
          current.isDateDisabled?.(date) === true
        );
      },
      calendarLabel() {
        const label = options().label ?? "";
        return label === "" ? "Calendar" : `${label} calendar`;
      },
      hintId: () => `${get().instanceId}-hint`,
      isInvalid: () => get().invalid,
    };
    return apiObj;
  },
  slots: (state, options): Record<
    string,
    SlotDefinition<
      PrimitiveDatePickerOptions,
      PrimitiveDatePickerState,
      PrimitiveDatePickerApi
    >
  > => {
    const label = options.label ?? "";
    const disabled = options.disabled === true;
    const readOnly = options.readOnly === true;
    const hint = options.hint ?? "";
    const clearable = options.clearable === true;
    const presets = options.presets ?? NO_PRESETS;
    const open =
      !disabled && (options.open === undefined ? state.internalOpen : options.open);
    const text = state.text;
    const empty = text === "";
    const invalid = state.invalid;
    const value = options.value ?? state.internal;
    const hintId = `${state.instanceId}-hint`;

    // English by default, like the calendar's Previous and Next; a host passes
    // `aria-label` in another language.
    const pickerName =
      value === undefined
        ? "Choose date"
        : `Choose date, ${datePickerDateName(value, options.locale ?? "en-US")}`;
    const panelLabel = "Choose date";

    const pickerState: DatePickerPartState = {
      text,
      value,
      open,
      empty,
      invalid,
      disabled,
      readOnly,
      state: open ? "open" : "closed",
    };

    return {
      root: {
        tag: "div",
        selects: (current, currentOptions) => [
          current.text,
          current.invalid,
          currentOptions.disabled === true ? false : (currentOptions.open ?? current.internalOpen),
          currentOptions.disabled,
        ],
        state: () => pickerState,
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "date-picker",
          "data-state": open ? "open" : "closed",
          "data-open": open ? "" : undefined,
          "data-disabled": disabled ? "" : undefined,
          "data-readonly": readOnly ? "" : undefined,
          "data-invalid": invalid ? "" : undefined,
          "data-empty": empty ? "" : undefined,
        }),
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            if (inputKey(event) !== "Escape") {
              return;
            }
            if (!ctx.api.isOpen()) {
              return;
            }
            preventInputDefault(event);
            ctx.api.close("escape-key");
            focusDatePickerOpener(ctx.api, ctx.api.openedFrom());
          },
        }),
      },
      input: {
        tag: "input",
        selects: (current, currentOptions) => [
          current.text,
          current.invalid,
          currentOptions.disabled === true ? false : (currentOptions.open ?? current.internalOpen),
          currentOptions.disabled,
          currentOptions.label,
          currentOptions.hint,
          currentOptions.required,
        ],
        state: () => pickerState,
        attrs: (): Record<string, AttrValue> => ({
          type: "text",
          inputmode: "numeric",
          autocomplete: "off",
          value: text,
          disabled: disabled ? true : undefined,
          readonly: readOnly ? true : undefined,
          required: options.required === true ? true : undefined,
          "aria-label": label === "" ? undefined : label,
          "aria-haspopup": "dialog",
          "aria-expanded": open ? "true" : "false",
          "aria-invalid": invalid ? "true" : undefined,
          "aria-describedby": hint === "" ? undefined : hintId,
          "data-invalid": invalid ? "" : undefined,
          "data-slot": "date-picker-input",
        }),
        bind: bindPickerInput,
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const next = (event.target as { value?: unknown } | null)?.value;
            if (typeof next === "string") {
              ctx.api.setText(next);
            }
          },
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke !== undefined && ctx.api.fieldKey(stroke.key, { altKey: stroke.altKey })) {
              preventInputDefault(event);
            }
          },
          blur: () => {
            ctx.api.commitField();
          },
        }),
      },
      trigger: {
        tag: "button",
        state: () => ({ label: pickerName, open }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": pickerName,
          "aria-haspopup": "dialog",
          "aria-expanded": open ? "true" : "false",
          "data-picker-toggle": "",
          "data-slot": "date-picker-trigger",
          "data-open": open ? "" : undefined,
          disabled: disabled ? true : undefined,
        }),
        bind: bindDatePickerTrigger,
        on: (_current, _options, ctx) => ({
          click: (event) => {
            preventInputDefault(event);
            ctx.api.toggleFromButton();
            if (!ctx.api.isOpen()) {
              focusDatePickerOpener(ctx.api, ctx.api.openedFrom());
            }
          },
        }),
      },
      "trigger-icon": {
        tag: "span",
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-picker-icon": "",
        }),
      },
      clear: {
        tag: "button",
        when: () => clearable,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Clear date",
          disabled: disabled ? true : undefined,
          "data-part": "clear",
          "data-slot": "date-picker-clear",
          "data-empty": empty ? "" : undefined,
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => {
            preventInputDefault(event);
            ctx.api.clearDate();
            focusDatePickerField(ctx.api);
          },
        }),
      },
      "clear-icon": {
        tag: "span",
        when: () => clearable,
        attrs: (): Record<string, AttrValue> => ({ "aria-hidden": "true" }),
      },
      hint: {
        tag: "span",
        when: () => hint !== "",
        state: () => ({ text: hint }),
        attrs: (): Record<string, AttrValue> => ({
          id: hintId,
          "data-part": "hint",
          "data-slot": "date-picker-hint",
        }),
      },
      carrier: {
        tag: "input",
        when: () => (options.name ?? "") !== "",
        attrs: (): Record<string, AttrValue> => {
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "hidden",
            value: value === undefined ? "" : formatISODate(value),
            disabled,
            slot: "date-picker-input",
          });
          return carrier ?? {};
        },
      },
      panel: {
        tag: "div",
        role: "dialog",
        selects: (current, currentOptions) => [
          currentOptions.disabled === true ? false : (currentOptions.open ?? current.internalOpen),
        ],
        when: () => open,
        state: () => ({ label: panelLabel, open }),
        attrs: (): Record<string, AttrValue> => ({
          role: "dialog",
          "aria-modal": "false",
          "aria-label": panelLabel,
          "data-calendar-panel": "",
          "data-slot": "date-picker-content",
          "data-open": open ? "" : undefined,
        }),
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            if (inputKey(event) !== "Escape") {
              return;
            }
            if (!ctx.api.isOpen()) {
              return;
            }
            preventInputDefault(event);
            ctx.api.close("escape-key");
            focusDatePickerOpener(ctx.api, ctx.api.openedFrom());
          },
        }),
      },
      "panel-nav": {
        tag: "div",
        when: () => open,
        attrs: (): Record<string, AttrValue> => ({ "data-calendar-nav": "" }),
      },
      "panel-heading": {
        tag: "span",
        selects: (current, currentOptions) => [current.visibleMonth, currentOptions.locale],
        when: () => open,
        state: (current, currentOptions) => ({
          text: formatPanelHeading(current.visibleMonth, currentOptions.locale ?? "en-US"),
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "heading",
          "data-slot": "calendar-heading",
        }),
      },
      previous: {
        tag: "button",
        when: () => open,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Previous month",
          "data-slot": "calendar-previous",
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => {
            preventInputDefault(event);
            ctx.api.stepMonth(-1);
          },
        }),
      },
      next: {
        tag: "button",
        when: () => open,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Next month",
          "data-slot": "calendar-next",
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => {
            preventInputDefault(event);
            ctx.api.stepMonth(1);
          },
        }),
      },
      "calendar-host": {
        tag: "div",
        when: () => open,
        attrs: (): Record<string, AttrValue> => ({ "data-calendar-host": "" }),
      },
      // The panel's own content slot: a `display: contents` div the host's
      // markup goes into.
      "panel-content": {
        tag: "div",
        when: () => open,
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "panel-content",
          style: "display: contents",
        }),
      },
      preset: {
        tag: "button",
        when: (_current, _options, address) =>
          open && typeof address.index === "number" && address.index < presets.length,
        state: (_current, _options, address) => {
          const preset = presets[address.index ?? 0];
          if (preset === undefined) {
            return {};
          }
          const selected =
            value !== undefined && formatISODate(value) === formatISODate(preset.value);
          return {
            index: address.index ?? 0,
            label: preset.label,
            value: { ...preset.value },
            selected,
            disabled: !isDateInRange(preset.value, options.min, options.max),
          };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const preset = presets[address.index ?? 0];
          if (preset === undefined) {
            return {};
          }
          const selected =
            value !== undefined && formatISODate(value) === formatISODate(preset.value);
          const blocked = !isDateInRange(preset.value, options.min, options.max);
          return {
            type: "button",
            "aria-pressed": selected ? "true" : "false",
            "data-part": "preset",
            "data-slot": "date-picker-preset",
            "data-selected": selected ? "" : undefined,
            disabled: blocked ? true : undefined,
          };
        },
        on: (_current, _options, ctx, address) => ({
          click: () => {
            ctx.api.choosePreset(address.index ?? 0);
          },
        }),
      },
    };
  },
  agent: {
    actions: {
      open: {},
      close: {},
      setText: { args: { text: "string" } },
      commitField: {},
      choose: { args: { date: "date" } },
      choosePreset: { args: { index: "number" } },
      clearDate: {},
      stepMonth: { args: { delta: "number" } },
    },
    contract: ({ api }) => ({
      state: () => api.text(),
      restore: (value) => {
        if (value === "") {
          api.clearDate();
          return true;
        }
        api.setText(value);
        api.commitField();
        return true;
      },
    }),
  },
});
