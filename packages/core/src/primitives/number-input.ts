// A number input primitive: a plain text field that holds a number, two step
// buttons, any number of scrub areas, and a hidden input for the form. No DOM,
// no focus, no timers: the DOM half lives in ../bindings/number-input.
//
// The browser's own `<input type=number>` is avoided. It hides its formatting
// rules and reports "" for anything it can't parse. Here the field shows what
// was typed (`state.draft`), or the value written in the locale, and the host
// gets a number: typing follows the text while it
// reads as a number inside the bounds, and leaving the field or Enter settles
// it, clamped to the bounds, snapped to the step and written in the locale.
//
// An interaction (typing, a held key, a held button, a scrub, a wheel turn)
// reports each change through `onChange`, and once it ends, `onCommit` reports
// the value it left, when that differs from where it began.
//
// @stable

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails, ChangeSource } from "../kernel/details";
import {
  atNumberBound,
  couldBeNumber,
  numberInputMode,
  numberInputSettings,
  readNumber,
  settleNumber,
  stepNumberInput,
  topOnGrid,
  writeNumber,
} from "./number-input-logic";
import type { NumberInputFormat, NumberInputSettings, NumberInputStepSize } from "./number-input-logic";
import { decimalsOf } from "../foundation/number";
import {
  bindNumberInputButton,
  bindNumberInputControl,
  bindNumberInputRoot,
  bindNumberInputScrubArea,
  clickNumberInputButton,
} from "../bindings/number-input";

export type { NumberInputFormat, NumberInputStepSize } from "./number-input-logic";

/** Why a number input's value changed. */
export type NumberInputChangeReason =
  | "input-change"
  | "input-commit"
  | "step-key"
  | "increment-press"
  | "decrement-press"
  | "wheel"
  | "scrub"
  | "reset"
  | "imperative";

/** What `onChange` receives after the value. */
export type NumberInputChangeDetails = ChangeDetails<NumberInputChangeReason>;

/** What `onCommit` receives after the value: what changed it and the event that ended it. */
export type NumberInputCommitDetails = {
  readonly reason: NumberInputChangeReason;
  readonly event?: unknown;
  readonly source: ChangeSource;
};

/** Options for the api's write methods. */
export type NumberInputSetOptions = {
  readonly reason?: NumberInputChangeReason;
  readonly event?: unknown;
};

export type PrimitiveNumberInputOptions = {
  /** The value, or null for an empty field. Pass it to control the field. */
  value?: number | null;
  /** The value at first, when uncontrolled. A form reset returns to it. */
  defaultValue?: number | null;
  /** The lowest value; absent means unbounded. */
  min?: number;
  /** The highest value; absent means unbounded. */
  max?: number;
  /** How far one step moves. Committed values snap to steps from `min`, or from 0 without one. */
  step?: number;
  /** How far Page Up, Page Down and Shift with an arrow, a button, the wheel or a scrub move. Ten steps by default. */
  largeStep?: number;
  /** How far Alt with an arrow key, the wheel or a scrub moves. A tenth of a step by default. */
  smallStep?: number;
  /** Decimal places the default format shows; derived from `step` when absent. */
  precision?: number;
  /** How the value shows: `Intl.NumberFormat` options, or a function paired with `parse`. */
  format?: NumberInputFormat;
  /** Reads typed text when `format` is a function. Undefined is no number. */
  parse?: (text: string) => number | undefined;
  /** The locale for formatting and reading typed numbers; the page's language by default. */
  locale?: string;
  /** Lets the mouse wheel step the value while the field has focus. */
  wheel?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  /** Blocks form submission while the field is empty. */
  required?: boolean;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  /** The name the number is submitted under, as is, like `1234.5`. */
  name?: string;
  /** The id of a form elsewhere in the page that the hidden input joins. */
  form?: string;
  /** The field's id; a field around the input passes its control id. */
  controlId?: string;
  idSeed?: string;
  /** Runs on every change: as typed text becomes a valid number, and on every step. `details.cancel()` stops it. */
  onChange?(value: number | null, details: NumberInputChangeDetails): void;
  /** Runs once an interaction that changed the value ends. */
  onCommit?(value: number | null, details: NumberInputCommitDetails): void;
};

export type PrimitiveNumberInputState = {
  /** The number in effect, or null when empty. */
  value: number | null;
  /** What a form reset returns to. */
  initial: number | null;
  /** What was typed since the field last showed the value, or null while it shows the value. */
  draft: string | null;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
  /** Whether a scrub is moving the value. */
  scrubbing: boolean;
  /** Where the scrub cursor is drawn while the pointer is locked. */
  cursor: { readonly x: number; readonly y: number } | null;
  /** The page's language, read once the root binds. */
  pageLocale: string | null;
  baseId: string;
};

/** A key press as the field reads it. */
export type NumberInputKey = {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
};

/** What the DOM layer hears: a change to send `input` for, a commit to send `change` for. */
export type NumberInputNotice = "input" | "change";

export type PrimitiveNumberInputApi = {
  /** The value, or null when empty. */
  getValue(): number | null;
  /** Sets the value, clamped and snapped to the step. Returns whether it changed. */
  setValue(value: number | null, options?: NumberInputSetOptions): boolean;
  /** Steps up, by `largeStep` with `{ large: true }`. */
  increment(options?: NumberInputSetOptions & { readonly large?: boolean }): boolean;
  /** Steps down, by `largeStep` with `{ large: true }`. */
  decrement(options?: NumberInputSetOptions & { readonly large?: boolean }): boolean;
  /** Moves by `steps` steps, signed. */
  step(steps: number): boolean;
  /** The text the field shows: the agent contract's state. */
  text(): string;
  /** Sets the value from text: the agent contract's restore. */
  restore(text: string): boolean;
  /** Whether a step in `direction` can move the value now. */
  canStep(direction: number, size?: NumberInputStepSize): boolean;
  /** Whether typed text could still become a number. */
  accepts(text: string): boolean;
  /** Takes typed text: the value follows it while it reads as a number inside the bounds. */
  type(text: string, event?: unknown): void;
  /** Settles the typed text, as leaving the field or Enter does. */
  commitText(event?: unknown): void;
  /** A key press on the field. Returns whether it was the field's, to cancel its default. */
  keyDown(key: NumberInputKey, event?: unknown): boolean;
  /** A key release on the field: a held key commits once it comes up. */
  keyUp(event?: unknown): void;
  /** Steps by a gesture's step size, for a reason. Returns whether the value changed. */
  stepBy(steps: number, size: NumberInputStepSize, reason: NumberInputChangeReason, event?: unknown): boolean;
  /** Ends the interaction in progress and reports its value when it changed. */
  commit(event?: unknown): boolean;
  /** A scrub begins. */
  scrubStart(): void;
  /** Moves the drawn scrub cursor, or hides it with null. */
  scrubCursor(point: { readonly x: number; readonly y: number } | null): void;
  /** A scrub ends, and commits. */
  scrubEnd(event?: unknown): void;
  /** Returns to the default value, as a form reset does. */
  reset(): void;
  /** What the form receives, or null when nothing is submitted. */
  submitted(): string | null;
  /** The page's language, read by the root's binding. */
  setPageLocale(locale: string | null): void;
  /** Hears changes and commits; the DOM layer sends the form's events from it. */
  watch(listener: (notice: NumberInputNotice) => void): () => void;
};

const blank = (value: string | undefined): boolean => value === undefined || value.trim() === "";

const sameNumber = (a: number | null, b: number | null): boolean => Object.is(a, b) || (a === b);

function localeOf(state: Pick<PrimitiveNumberInputState, "pageLocale">, options: PrimitiveNumberInputOptions): string {
  return options.locale ?? state.pageLocale ?? "en-US";
}

function settingsOf(options: PrimitiveNumberInputOptions): NumberInputSettings {
  return numberInputSettings(options);
}

// The step whose decimals the field shows: a finer small step's, so
// Alt+Arrow's 100.1 can be seen.
function shownStepFor(options: PrimitiveNumberInputOptions): number {
  const settings = settingsOf(options);
  return decimalsOf(settings.smallStep) > decimalsOf(settings.step) ? settings.smallStep : settings.step;
}

/** A value as the field writes it. */
export function formatNumberInput(
  value: number | null,
  state: Pick<PrimitiveNumberInputState, "pageLocale">,
  options: PrimitiveNumberInputOptions,
): string {
  return writeNumber(value, localeOf(state, options), options.format, shownStepFor(options), options.precision);
}

/** What the field shows: what's typed, or the value written in the locale. */
function displayText(state: PrimitiveNumberInputState, options: PrimitiveNumberInputOptions): string {
  return state.draft ?? formatNumberInput(state.value, state, options);
}

function readText(text: string, state: PrimitiveNumberInputState, options: PrimitiveNumberInputOptions): number | null {
  if (blank(text)) {
    return null;
  }
  return readNumber(text, localeOf(state, options), options.format, options.parse);
}

const locked = (state: PrimitiveNumberInputState): boolean => state.disabled || state.readOnly;

function stepAllowed(
  state: PrimitiveNumberInputState,
  options: PrimitiveNumberInputOptions,
  direction: number,
  size: NumberInputStepSize = "step",
): boolean {
  const settings = settingsOf(options);
  return !locked(state) && !atNumberBound(state.value, direction, settings, size === "small" ? settings.smallStep : settings.step);
}

function controlIdOf(state: PrimitiveNumberInputState, options: PrimitiveNumberInputOptions): string {
  return blank(options.controlId) ? `${state.baseId}-control` : (options.controlId as string);
}

function sharedState(state: PrimitiveNumberInputState, options: PrimitiveNumberInputOptions) {
  return {
    value: state.value,
    text: displayText(state, options),
    empty: state.value === null,
    disabled: state.disabled,
    readOnly: state.readOnly,
    required: state.required,
    scrubbing: state.scrubbing,
  };
}

function dataFlags(state: PrimitiveNumberInputState): Record<string, AttrValue> {
  return {
    "data-disabled": state.disabled ? "" : undefined,
    "data-readonly": state.readOnly ? "" : undefined,
    "data-required": state.required ? "" : undefined,
    "data-scrubbing": state.scrubbing ? "" : undefined,
  };
}

const flagsKey = (state: PrimitiveNumberInputState) => [state.disabled, state.readOnly, state.required, state.scrubbing];

type Slot = SlotDefinition<PrimitiveNumberInputOptions, PrimitiveNumberInputState, PrimitiveNumberInputApi>;

function stepButton(direction: 1 | -1): Slot {
  const atBound = (state: PrimitiveNumberInputState, options: PrimitiveNumberInputOptions) =>
    atNumberBound(state.value, direction, settingsOf(options));
  return {
    tag: "button",
    selects: (state, options) => [
      ...flagsKey(state),
      state.value,
      stepAllowed(state, options, direction),
      atBound(state, options),
      controlIdOf(state, options),
    ],
    state: (state, options) => ({
      ...sharedState(state, options),
      disabled: !stepAllowed(state, options, direction),
      atBound: atBound(state, options),
    }),
    attrs: (state, options): Record<string, AttrValue> => {
      const blocked = !stepAllowed(state, options, direction);
      return {
        type: "button",
        tabindex: "-1",
        "aria-label": direction > 0 ? "Increase" : "Decrease",
        "aria-controls": controlIdOf(state, options),
        // A read-only field's buttons stay as they were, but do nothing.
        disabled: blocked && !state.readOnly ? true : undefined,
        "aria-disabled": blocked ? "true" : undefined,
        ...dataFlags(state),
        "data-disabled": blocked ? "" : undefined,
        "data-at-bound": atBound(state, options) ? "" : undefined,
        "data-step": direction > 0 ? "up" : "down",
        "data-slot": direction > 0 ? "number-input-increment" : "number-input-decrement",
        "data-part": direction > 0 ? "increment" : "decrement",
        style: "user-select:none;-webkit-user-select:none;touch-action:manipulation",
      };
    },
    bind: (el, ctx) => bindNumberInputButton(el as HTMLElement, ctx, direction),
    on: (_state, _options, ctx) => ({
      click: (event) => clickNumberInputButton(ctx.api, event, direction),
    }),
  };
}

export const numberInputPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveNumberInputOptions,
  PrimitiveNumberInputState,
  PrimitiveNumberInputApi
>({
  name: "number-input",
  defaults: {
    disabled: false,
    readOnly: false,
    required: false,
    wheel: false,
    label: "",
    name: "",
    form: "",
    controlId: "",
    idSeed: "",
  },
  options: {
    value: "value",
    defaultValue: "value",
    min: "number",
    max: "number",
    step: "number",
    largeStep: "number",
    smallStep: "number",
    precision: "number",
    format: "value",
    parse: "callback",
    locale: "string",
    wheel: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    required: "boolean",
    label: "string",
    name: "string",
    form: "string",
    controlId: "string",
    idSeed: "id",
    onChange: "callback",
    onCommit: "callback",
  },
  controlled: ["value"],
  state: (options) => {
    const value = options.value !== undefined ? options.value : (options.defaultValue ?? null);
    return {
      value,
      initial: options.defaultValue ?? value,
      draft: null,
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      required: options.required === true,
      scrubbing: false,
      cursor: null,
      pageLocale: null,
      baseId: generateId("number-input", options.idSeed),
    };
  },
  sync: (options, state) => {
    const next: Partial<PrimitiveNumberInputState> = {
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      required: options.required === true,
      ...(options.defaultValue === undefined ? {} : { initial: options.defaultValue }),
    };
    // A value from outside replaces what's typed, unless the text already reads as it.
    if (
      state.draft !== null &&
      options.value !== undefined &&
      !sameNumber(readText(state.draft, state, options), options.value)
    ) {
      next.draft = null;
    }
    return next;
  },
  api: ({ get, set, options, emit }) => {
    const listeners = new Set<(notice: NumberInputNotice) => void>();
    const notify = (notice: NumberInputNotice): void => {
      for (const listener of Array.from(listeners)) {
        listener(notice);
      }
    };
    // The interaction in progress: where it began, the value it last asked
    // for, and what changed it. A controlled value arrives after the change,
    // so the value asked for is what a commit reports.
    let pending: { reason: NumberInputChangeReason; event: unknown } | undefined;
    let start: number | null = null;
    let latest: number | null = null;

    const current = (): number | null => (pending === undefined ? get().value : latest);

    // The field shows the value again, in place of what was typed.
    const show = (): void => {
      set({ draft: null });
    };

    const change = (next: number | null, reason: NumberInputChangeReason, event: unknown): boolean => {
      const before = current();
      if (sameNumber(next, before)) {
        return false;
      }
      const details = createDetails<NumberInputChangeReason>({ reason, ...(event === undefined ? {} : { event }) });
      emit("onChange", next, details);
      if (details.canceled) {
        return false;
      }
      if (pending === undefined) {
        start = before;
      }
      pending = { reason, event };
      latest = next;
      set({ value: next });
      notify("input");
      return true;
    };

    const commit = (event?: unknown): boolean => {
      const last = pending;
      pending = undefined;
      if (last === undefined || sameNumber(start, latest)) {
        return false;
      }
      const ended = event ?? last.event;
      emit("onCommit", latest, {
        reason: last.reason,
        ...(ended === undefined ? {} : { event: ended }),
        source: resolveSource(ended),
      });
      notify("change");
      return true;
    };

    // What's typed, read, or the value when nothing was typed.
    const typed = (): number | null => {
      const state = get();
      if (state.draft === null) {
        return current();
      }
      return blank(state.draft) ? null : (readText(state.draft, state, options()) ?? current());
    };

    const stepBy = (
      steps: number,
      size: NumberInputStepSize,
      reason: NumberInputChangeReason,
      event?: unknown,
    ): boolean => {
      const state = get();
      if (!Number.isFinite(steps) || steps === 0 || !stepAllowed({ ...state, value: current() }, options(), steps, size)) {
        return false;
      }
      const next = stepNumberInput(typed() ?? 0, steps, settingsOf(options()), size);
      const done = change(next, reason, event);
      // The text follows a step, even one that lands on the same value.
      show();
      return done;
    };

    // A write from code isn't an interaction: it commits nothing and leaves
    // an interaction in progress to commit as it would.
    const fromCode = (write: () => boolean): boolean => {
      const interaction = pending;
      const began = start;
      const asked = latest;
      const done = write();
      if (interaction === undefined) {
        pending = undefined;
      } else {
        pending = interaction;
        start = began;
        latest = done ? latest : asked;
      }
      return done;
    };

    const setValue = (value: number | null, opts: NumberInputSetOptions = {}): boolean =>
      fromCode(() => {
        const next = value === null || !Number.isFinite(value) ? null : settleNumber(value, settingsOf(options()));
        const done = change(next, opts.reason ?? "imperative", opts.event);
        show();
        return done;
      });

    const stepFromCode = (steps: number, opts: NumberInputSetOptions & { readonly large?: boolean } = {}): boolean =>
      fromCode(() => stepBy(steps, opts.large === true ? "large" : "step", opts.reason ?? "imperative", opts.event));

    const commitText = (event?: unknown): void => {
      const state = get();
      if (locked(state)) {
        return;
      }
      if (state.draft === null) {
        commit(event);
        return;
      }
      const empty = blank(state.draft);
      const parsed = empty ? null : readText(state.draft, state, options());
      const next = parsed !== null ? settleNumber(parsed, settingsOf(options())) : empty ? null : current();
      if (!sameNumber(next, current())) {
        change(next, "input-commit", event);
      }
      show();
      commit(event);
    };

    return {
      getValue: () => current(),
      setValue,
      increment: (opts) => stepFromCode(1, opts),
      decrement: (opts) => stepFromCode(-1, opts),
      step: (steps) => stepFromCode(steps),
      text: () => displayText(get(), options()),
      restore(text) {
        if (locked(get())) {
          return false;
        }
        const value = blank(text) ? null : readText(text, get(), options());
        if (value === null && !blank(text)) {
          return false;
        }
        setValue(value);
        return true;
      },
      canStep: (direction, size) => stepAllowed({ ...get(), value: current() }, options(), direction, size),
      accepts: (text) =>
        couldBeNumber(text, localeOf(get(), options()), options().format, settingsOf(options()).min < 0),
      type(text, event) {
        const state = get();
        if (locked(state)) {
          return;
        }
        set({ draft: text });
        if (blank(text)) {
          change(null, "input-change", event);
          return;
        }
        const parsed = readText(text, state, options());
        const settings = settingsOf(options());
        if (parsed !== null && parsed >= settings.min && parsed <= settings.max) {
          change(parsed, "input-change", event);
        }
      },
      commitText,
      keyDown(stroke, event) {
        if (stroke.key === "Enter") {
          commitText(event);
          return false;
        }
        if (stroke.ctrlKey === true || stroke.metaKey === true) {
          return false;
        }
        const size: NumberInputStepSize = stroke.shiftKey === true ? "large" : stroke.altKey === true ? "small" : "step";
        switch (stroke.key) {
          case "ArrowUp":
            stepBy(1, size, "step-key", event);
            return true;
          case "ArrowDown":
            stepBy(-1, size, "step-key", event);
            return true;
          case "PageUp":
          case "PageDown":
            if (stroke.altKey === true) {
              return false;
            }
            stepBy(stroke.key === "PageUp" ? 1 : -1, "large", "step-key", event);
            return true;
          case "Home":
          case "End": {
            const settings = settingsOf(options());
            const bound = stroke.key === "Home" ? settings.min : topOnGrid(settings);
            // Without a bound, Home and End move the caret.
            if (stroke.altKey === true || !Number.isFinite(bound) || locked(get())) {
              return false;
            }
            change(bound, "step-key", event);
            show();
            return true;
          }
          default:
            return false;
        }
      },
      keyUp(event) {
        if (pending?.reason === "step-key") {
          commit(event);
        }
      },
      stepBy,
      commit,
      scrubStart() {
        set({ scrubbing: true });
      },
      scrubCursor(point) {
        set({ cursor: point });
      },
      scrubEnd(event) {
        set({ scrubbing: false, cursor: null });
        commit(event);
      },
      reset() {
        pending = undefined;
        const initial = get().initial;
        change(initial, "reset", undefined);
        pending = undefined;
        show();
      },
      submitted() {
        const name = options().name;
        if (blank(name) || get().disabled) {
          return null;
        }
        const value = current();
        return value === null ? "" : String(value);
      },
      setPageLocale(locale) {
        if (locale === get().pageLocale) {
          return;
        }
        set({ pageLocale: locale });
      },
      watch(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
  },
  slots: (): Record<string, Slot> => ({
    root: {
      tag: "div",
      selects: (state) => [...flagsKey(state), state.value],
      state: (state, options) => sharedState(state, options),
      attrs: (state): Record<string, AttrValue> => ({
        "data-slot": "number-input",
        "data-state": state.value === null ? "empty" : "filled",
        ...dataFlags(state),
      }),
      bind: (el, ctx) => bindNumberInputRoot(el as HTMLElement, ctx),
    },
    // The input and its buttons.
    group: {
      tag: "div",
      role: "group",
      selects: (state) => flagsKey(state),
      state: (state, options) => sharedState(state, options),
      attrs: (state): Record<string, AttrValue> => ({
        role: "group",
        ...dataFlags(state),
        "data-part": "group",
        "data-slot": "number-input-group",
      }),
    },
    control: {
      tag: "input",
      selects: (state, options) => [
        ...flagsKey(state),
        state.draft,
        state.value,
        state.pageLocale,
        options.label,
        options.format,
        options.step,
        options.smallStep,
        options.precision,
        options.locale,
        controlIdOf(state, options),
      ],
      state: (state, options) => sharedState(state, options),
      attrs: (state, options): Record<string, AttrValue> => ({
        type: "text",
        id: controlIdOf(state, options),
        value: displayText(state, options),
        inputmode: numberInputMode(options.format, settingsOf(options).step, options.precision),
        autocomplete: "off",
        autocorrect: "off",
        spellcheck: "false",
        "aria-label": blank(options.label) ? undefined : options.label,
        required: state.required ? true : undefined,
        disabled: state.disabled ? true : undefined,
        readonly: state.readOnly ? true : undefined,
        ...dataFlags(state),
        "data-part": "control",
        "data-slot": "number-input-control",
      }),
      bind: (el, ctx) => bindNumberInputControl(el as HTMLInputElement, ctx),
      on: (_state, _options, ctx) => ({
        input: (event) => {
          const target = event.target as { value?: unknown } | null;
          if (typeof target?.value === "string") {
            ctx.api.type(target.value, event);
          }
        },
        keydown: (event) => {
          if ((event as { isComposing?: boolean }).isComposing === true) {
            return;
          }
          if (ctx.api.keyDown(event as unknown as NumberInputKey, event)) {
            event.preventDefault();
          }
        },
        keyup: (event) => ctx.api.keyUp(event),
        focusout: (event) => ctx.api.commitText(event),
      }),
    },
    decrement: stepButton(-1),
    increment: stepButton(1),
    // Drag across it to change the value. Any number of them, inside the root
    // or connected from outside it, drive one input.
    "scrub-area": {
      tag: "span",
      selects: (state) => flagsKey(state),
      state: (state, options) => sharedState(state, options),
      attrs: (state): Record<string, AttrValue> => ({
        ...dataFlags(state),
        "data-orientation": "horizontal",
        "data-part": "scrub-area",
        "data-slot": "number-input-scrub-area",
        style: "touch-action:none;user-select:none;-webkit-user-select:none",
      }),
      bind: (el, ctx) => bindNumberInputScrubArea(el as HTMLElement, ctx.api),
    },
    // Stands in for the mouse cursor while the pointer is locked.
    "scrub-area-cursor": {
      tag: "span",
      when: (state) => state.scrubbing,
      selects: (state) => [...flagsKey(state), state.cursor?.x, state.cursor?.y],
      state: (state, options) => sharedState(state, options),
      attrs: (state): Record<string, AttrValue> => ({
        ...dataFlags(state),
        "data-part": "scrub-area-cursor",
        "data-slot": "number-input-scrub-area-cursor",
        style:
          state.cursor === null
            ? "position:fixed;top:0;left:0;pointer-events:none;visibility:hidden"
            : `position:fixed;top:0;left:0;pointer-events:none;translate:${String(state.cursor.x)}px ${String(state.cursor.y)}px`,
      }),
    },
    // The hidden input the form submits: the number as is, never formatted.
    input: {
      tag: "input",
      when: (_state, options) => !blank(options.name),
      selects: (state, options) => [options.name, options.form, state.value, state.disabled],
      attrs: (state, options): Record<string, AttrValue> => ({
        type: "hidden",
        name: options.name,
        value: state.value === null ? "" : String(state.value),
        form: blank(options.form) ? undefined : options.form,
        disabled: state.disabled ? true : undefined,
        "data-part": "input",
        "data-slot": "number-input-hidden-input",
      }),
    },
  }),
  agent: {
    actions: {
      setValue: { args: { value: "number" } },
      step: { args: { steps: "number" } },
    },
    contract: ({ api }) => ({
      state: () => api.text(),
      restore: (value) => api.restore(value),
    }),
  },
});
