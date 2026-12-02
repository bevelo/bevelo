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
// that calendar in, exactly where the view-based component appended the child
// instance.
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
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  bindDatePickerInput,
  bindDatePickerTrigger,
  focusDatePickerField,
  focusDatePickerOpener,
} from "../bindings/collection-behavior";
import { addMonths, formatISODate, parseDate, startOfMonth } from "@bevelo/date";
import type { CivilDate } from "@bevelo/date";
import { DEFAULT_TODAY } from "./calendar-logic";
import { dateFieldText, isDateInRange } from "./date-input-logic";
import { formValueCarrier } from "../foundation/forms";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKey, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";
import { dateTextInvalid } from "./date-input";

/** A quick choice in the panel, like "Last 7 days". */
export interface PrimitiveDatePickerPreset {
  readonly label: string;
  readonly value: CivilDate;
}

const NO_PRESETS: readonly PrimitiveDatePickerPreset[] = [];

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
  /** Reports a committed date. */
  onChange?: ((date: CivilDate | undefined) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per change. */
  onValueChange?: ((date: CivilDate | undefined) => void) | undefined;
  /** Controlled panel state; leave out for the picker to own it. */
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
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
  /** Parses the typed text; a value outside the bounds is left in place. */
  commitField(): void;
  /** The month the panel is showing. */
  visibleMonth(): CivilDate;
  /** Whether the panel is open (and not vetoed by `disabled`). */
  isOpen(): boolean;
  /** Opens the panel, as the field's keys do. */
  open(): void;
  /** Closes the panel. */
  close(): void;
  /** The disclosure button toggled the panel. */
  toggleFromButton(): void;
  /** Runs the field's key grammar; true when the key was handled. */
  fieldKey(key: string): boolean;
  /** Which control opened the panel, for the adapter's focus return. */
  openedFrom(): "field" | "button";
  /** Selects a calendar day, then closes the panel. */
  choose(date: CivilDate): void;
  /** Selects a preset by position, then closes the panel. */
  choosePreset(index: number): void;
  /** Empties the field. */
  clearDate(): void;
  /** Moves the visible month by whole months. */
  stepMonth(delta: number): void;
  /** The bounds plus the host's predicate, as the panel's calendar needs it. */
  calendarDisabled(date: CivilDate): boolean;
  /** The panel calendar's accessible name. */
  calendarLabel(): string;
  /** The hint element's id (and the field's `aria-describedby`). */
  hintId(): string;
  /** Whether the text currently shown would be refused at a commit. */
  isInvalid(): boolean;
};

let instanceCounter = 0;

const panelHeadingFormatters = new Map<string, Intl.DateTimeFormat | null>();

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

export const datePickerPrimitive = definePrimitive<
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
    label: "Date",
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
    onValueChange: "callback",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
    idSeed: "string",
  },
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => {
    const initial = options.value ?? options.defaultValue;
    const text = dateFieldText(initial);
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
      instanceId:
        (options.idSeed ?? "") !== ""
          ? (options.idSeed as string)
          : `date-picker-${(instanceCounter += 1)}`,
    };
  },
  sync: (options, state) => {
    const partial: Partial<PrimitiveDatePickerState> = {};
    const value = options.value ?? state.internal;
    const next = dateFieldText(value);
    if (next !== state.synced) {
      partial.text = next;
      partial.synced = next;
    }
    if (options.open !== undefined) {
      // A controlled open enters the state the same way the internal toggle
      // moves it, so api/state agree with the prop (bug #37) and dropping host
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

    /** Writes a value into the field and reports it when it changed. */
    const writeValue = (next: CivilDate | undefined): void => {
      const current = options();
      // Read-only refuses the write, not the render: the field keeps showing the
      // date the host gave it, and no change is reported.
      if (current.readOnly === true) {
        return;
      }
      const changed = dateFieldText(readValue()) !== dateFieldText(next);
      const copy = next === undefined ? undefined : { ...next };
      const text = dateFieldText(copy);
      set({
        text,
        synced: text,
        ...(current.value === undefined ? { internal: copy } : {}),
      });
      if (changed) {
        emit("onChange", copy);
      }
    };

    /** Parses the typed text; a value outside the bounds is left in place. */
    const commitField = (): void => {
      const current = options();
      if (current.disabled === true || current.readOnly === true) {
        return;
      }
      const raw = get().text;
      if (raw.trim() === "") {
        writeValue(undefined);
        return;
      }
      const parsed = parseDate(raw, { locale: current.locale ?? "en-US" });
      if (parsed === undefined || !isDateInRange(parsed, current.min, current.max)) {
        return;
      }
      writeValue(parsed);
    };

    const setOpen = (next: boolean): void => {
      const current = options();
      if (next && current.disabled === true) {
        return;
      }
      if (isOpen() === next) {
        return;
      }
      set({ internalOpen: next });
      emit("onOpenChange", next);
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
      open() {
        // The imperative open has no trigger; closing returns to the field.
        openedFrom = "field";
        setOpen(true);
      },
      close() {
        setOpen(false);
      },
      toggleFromButton() {
        if (options().disabled === true) {
          return;
        }
        if (isOpen()) {
          setOpen(false);
          return;
        }
        openedFrom = "button";
        setOpen(true);
      },
      fieldKey(key) {
        if (key === "Enter") {
          // Commit first, then open, so the panel shows the committed month.
          commitField();
          openedFrom = "field";
          setOpen(true);
          return true;
        }
        if (key === " " || key === "Spacebar" || key === "ArrowDown") {
          openedFrom = "field";
          setOpen(true);
          return true;
        }
        return false;
      },
      openedFrom: () => openedFrom,
      choose(date) {
        writeValue(date);
        set({ visibleMonth: startOfMonth(date) });
        // Choosing a day continues in the field, whichever control opened the
        // panel: that is where the value now lives.
        openedFrom = "field";
        setOpen(false);
        focusDatePickerField(apiObj);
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
        writeValue({ ...preset.value });
        set({ visibleMonth: startOfMonth(preset.value) });
        openedFrom = "field";
        setOpen(false);
        focusDatePickerField(apiObj);
      },
      clearDate() {
        if (options().disabled === true) {
          return;
        }
        writeValue(undefined);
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
      isInvalid: () => dateTextInvalid(get().text, options()),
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
    const invalid = dateTextInvalid(text, options);
    const value = options.value ?? state.internal;
    const hintId = `${state.instanceId}-hint`;

    /** A host override wins; otherwise the field's own label names the button. */
    const pickerName =
      label === "" ? "Choose date" : `Choose date, ${label}`;
    const panelLabel = label === "" ? "Choose date" : `${label} calendar`;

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
            ctx.api.close();
            focusDatePickerOpener(ctx.api, ctx.api.openedFrom());
          },
        }),
      },
      input: {
        tag: "input",
        selects: (current, currentOptions) => [
          current.text,
          currentOptions.disabled === true ? false : (currentOptions.open ?? current.internalOpen),
          currentOptions.disabled,
          currentOptions.label,
          currentOptions.hint,
        ],
        state: () => pickerState,
        attrs: (): Record<string, AttrValue> => ({
          type: "text",
          inputmode: "numeric",
          autocomplete: "off",
          value: text,
          disabled: disabled ? true : undefined,
          "aria-label": label === "" ? "Date" : label,
          "aria-haspopup": "dialog",
          "aria-expanded": open ? "true" : "false",
          "aria-invalid": invalid ? "true" : undefined,
          "aria-describedby": hint === "" ? undefined : hintId,
          "data-invalid": invalid ? "" : undefined,
          "data-slot": "date-picker-input",
        }),
        bind: bindDatePickerInput,
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const next = (event.target as { value?: unknown } | null)?.value;
            if (typeof next === "string") {
              ctx.api.setText(next);
            }
          },
          keydown: (event) => {
            const key = inputKey(event);
            if (key !== undefined && ctx.api.fieldKey(key)) {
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
          return {
            ...(carrier ?? {}),
            required: options.required === true ? true : undefined,
          };
        },
      },
      panel: {
        tag: "div",
        role: "dialog",
        selects: (current, currentOptions) => [
          currentOptions.disabled === true ? false : (currentOptions.open ?? current.internalOpen),
          currentOptions.label,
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
            ctx.api.close();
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
      // The panel's own content slot: the view-based component's `panelSlot`, a
      // `display: contents` div the host's markup goes into.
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
            value !== undefined && dateFieldText(value) === dateFieldText(preset.value);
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
            value !== undefined && dateFieldText(value) === dateFieldText(preset.value);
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
    actions: ["open", "close", "toggleFromButton", "setText", "commitField", "choosePreset", "clearDate", "stepMonth"],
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
