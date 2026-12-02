// The date field, on the headless kernel.
//
// Two decisions shape this component, and both survive the move to a primitive.
// Typing is raw until the field is committed (blur or Enter): a partial date must
// stay editable instead of being normalised under the caret, so the text lives in
// state and only a commit parses it. And the panel is not here: a date field that
// owned a calendar would be a picker, so this primitive reports "the user asked
// for one" through `onOpenPicker` and leaves the panel to the date picker.
//
// The kernel owns the date value, the raw text, the validity of what is typed,
// the arrow stepping, the picker button's derived name and every attribute. The
// adapter owns the elements: `root` is the field row the view-based component
// rendered (`div[data-slot="date-input"][data-part="input"]`), `input` is the
// `input[type=text]` inside it, and `picker`/`picker-icon` are the disclosure
// affordance. The `▾` is host content, because a slot carries attributes and not
// content.
//
// The parsing, the range rule and the ISO form are the same helpers the
// view-based component uses (`dateFieldText`, `isDateInRange`,
// `clampDateToRange`), imported rather than copied so a date field and a picker
// cannot disagree about what a committed value is.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { addDays, parseDate } from "@bevelo/date";
import type { CivilDate } from "@bevelo/date";
import { DEFAULT_TODAY } from "./calendar-logic";
import {
  clampDateToRange,
  dateFieldText,
  isDateInRange,
} from "./date-input-logic";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

export type PrimitiveDateInputOptions = {
  /** Controlled date. When left out, the field keeps its own copy. */
  value?: CivilDate | undefined;
  /** Starting date when uncontrolled. */
  defaultValue?: CivilDate | undefined;
  /** Earliest selectable day. */
  min?: CivilDate | undefined;
  /** Latest selectable day. */
  max?: CivilDate | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name of the field. */
  label?: string | undefined;
  /** BCP 47 tag whose numeric field order `parseDate` uses. */
  locale?: string | undefined;
  /** What arrows step from when there is no value; never the host clock. */
  today?: CivilDate | undefined;
  /** Whether the picker button is rendered. */
  pickable?: boolean | undefined;
  /** Overrides the picker button's accessible name. */
  pickerLabel?: string | undefined;
  /** Reports a committed date. */
  onChange?: ((date: CivilDate | undefined) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per commit. */
  onValueChange?: ((date: CivilDate | undefined) => void) | undefined;
  /** Called with the raw text when a commit cannot be parsed or is out of range. */
  onInvalid?: ((text: string) => void) | undefined;
  /** The picker button's only job: say that a panel was requested. */
  onOpenPicker?: (() => void) | undefined;
};

export type PrimitiveDateInputState = {
  /** The field's own date, written when the host does not control `value`. */
  internal: CivilDate | undefined;
  /** The text the user sees; raw until a commit parses it. */
  text: string;
  /** The text the last synchronisation wrote, so an unrelated prop change does
   * not discard what the user is still typing. */
  synced: string;
};

/** What a render function receives for the field. */
export type DateInputPartState = {
  readonly text: string;
  readonly value: CivilDate | undefined;
  readonly empty: boolean;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly pickable: boolean;
  readonly state: "empty" | "filled";
};

export type PrimitiveDateInputApi = {
  /** The date currently in effect. */
  value(): CivilDate | undefined;
  /** The raw text the user sees. */
  text(): string;
  /** Replaces the raw text, as typing does. */
  setText(text: string): void;
  /** Parses and normalises the typed text, or reports it as invalid. */
  commit(): void;
  /** Moves by a day (or a week with `weeks`), clamped to the bounds. */
  step(direction: 1 | -1, weeks: boolean): void;
  /** The picker button was pressed. */
  openPicker(): void;
  /** Whether the text currently shown would be refused at a commit. */
  isInvalid(): boolean;
};

function sameDate(a: CivilDate | undefined, b: CivilDate | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** Whether the text currently shown would be refused at a commit. */
export function dateTextInvalid(
  text: string,
  options: { readonly locale?: string | undefined; readonly min?: CivilDate | undefined; readonly max?: CivilDate | undefined },
): boolean {
  if (text.trim() === "") {
    return false;
  }
  const parsed = parseDate(text, { locale: options.locale ?? "en-US" });
  if (parsed === undefined) {
    return true;
  }
  return !isDateInRange(parsed, options.min, options.max);
}

const invalidText = dateTextInvalid;

export const dateInputPrimitive = definePrimitive<
  PrimitiveDateInputOptions,
  PrimitiveDateInputState,
  PrimitiveDateInputApi
>({
  name: "date-input",
  defaults: {
    disabled: false,
    readOnly: false,
    label: "Date",
    locale: "en-US",
    today: DEFAULT_TODAY,
    pickable: true,
    pickerLabel: "",
  },
  options: {
    value: "value",
    defaultValue: "value",
    min: "value",
    max: "value",
    disabled: "boolean",
    readOnly: "boolean",
    label: "string",
    locale: "string",
    today: "value",
    pickable: "boolean",
    pickerLabel: "string",
    onChange: "callback",
    onValueChange: "callback",
    onInvalid: "callback",
    onOpenPicker: "callback",
  },
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => {
    const initial = options.value ?? options.defaultValue;
    const text = dateFieldText(initial);
    return {
      internal: initial === undefined ? undefined : { ...initial },
      text,
      synced: text,
    };
  },
  sync: (options, state) => {
    // A controlled value (or our own commit) writes the field only when the date
    // actually changed: re-writing the same date would fight the caret while the
    // user is halfway through typing.
    const value = options.value ?? state.internal;
    const next = dateFieldText(value);
    if (next === state.synced) {
      return undefined;
    }
    return { text: next, synced: next };
  },
  api: ({ get, set, options, emit }) => {
    const readValue = (): CivilDate | undefined => options().value ?? get().internal;

    const write = (next: CivilDate | undefined): void => {
      const current = options();
      const changed = !sameDate(readValue(), next);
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

    const commit = (): void => {
      const current = options();
      if (current.disabled === true || current.readOnly === true) {
        return;
      }
      const raw = get().text;
      if (raw.trim() === "") {
        write(undefined);
        return;
      }
      const parsed = parseDate(raw, { locale: current.locale ?? "en-US" });
      if (parsed === undefined || !isDateInRange(parsed, current.min, current.max)) {
        emit("onInvalid", raw);
        return;
      }
      write(parsed);
    };

    return {
      value: readValue,
      text: () => get().text,
      setText(text) {
        set({ text });
      },
      commit,
      step(direction, weeks) {
        const current = options();
        if (current.disabled === true || current.readOnly === true) {
          return;
        }
        const base = readValue() ?? current.today ?? DEFAULT_TODAY;
        write(
          clampDateToRange(
            addDays(base, direction * (weeks ? 7 : 1)),
            current.min,
            current.max,
          ),
        );
      },
      openPicker() {
        emit("onOpenPicker");
      },
      isInvalid: () => invalidText(get().text, options()),
    };
  },
  slots: (state, options): Record<
    string,
    SlotDefinition<PrimitiveDateInputOptions, PrimitiveDateInputState, PrimitiveDateInputApi>
  > => {
    const empty = state.text === "";
    const invalid = invalidText(state.text, options);
    const disabled = options.disabled === true;
    const readOnly = options.readOnly === true;
    const pickable = options.pickable !== false;

    /** A host override wins; otherwise the field's own label names the button,
     * which is what tells two date fields apart in a screen reader's list. */
    const pickerName =
      (options.pickerLabel ?? "") !== ""
        ? (options.pickerLabel as string)
        : (options.label ?? "") === ""
          ? "Choose date"
          : `Choose date, ${options.label ?? ""}`;

    const fieldState: DateInputPartState = {
      text: state.text,
      value: options.value ?? state.internal,
      empty,
      invalid,
      disabled,
      readOnly,
      pickable,
      state: empty ? "empty" : "filled",
    };

    return {
      root: {
        tag: "div",
        selects: (current, currentOptions) => [
          current.text,
          currentOptions.disabled,
          currentOptions.readOnly,
          currentOptions.pickable,
        ],
        state: () => fieldState,
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "date-input",
          "data-part": "input",
          "data-state": empty ? "empty" : "filled",
          "data-disabled": disabled ? "" : undefined,
          "data-readonly": readOnly ? "" : undefined,
          "data-invalid": invalid ? "" : undefined,
          "data-pickable": pickable ? "" : undefined,
        }),
      },
      input: {
        tag: "input",
        selects: (current, currentOptions) => [
          current.text,
          currentOptions.disabled,
          currentOptions.readOnly,
          currentOptions.label,
        ],
        state: () => fieldState,
        attrs: (): Record<string, AttrValue> => ({
          type: "text",
          inputmode: "numeric",
          autocomplete: "off",
          value: state.text,
          disabled: disabled ? true : undefined,
          readonly: readOnly ? true : undefined,
          "aria-label": options.label ?? "Date",
          "aria-invalid": invalid ? "true" : undefined,
          "data-invalid": invalid ? "" : undefined,
          "data-empty": empty ? "" : undefined,
        }),
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const value = (event.target as { value?: unknown } | null)?.value;
            if (typeof value === "string") {
              ctx.api.setText(value);
            }
          },
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke === undefined) {
              return;
            }
            if (stroke.key === "ArrowUp" || stroke.key === "ArrowDown") {
              preventInputDefault(event);
              ctx.api.step(stroke.key === "ArrowUp" ? 1 : -1, stroke.shiftKey);
              return;
            }
            if (stroke.key === "Enter") {
              ctx.api.commit();
            }
          },
          blur: () => {
            ctx.api.commit();
          },
        }),
      },
      picker: {
        tag: "button",
        when: () => pickable,
        state: () => ({ label: pickerName }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": pickerName,
          "data-picker-toggle": "",
          disabled: disabled ? true : undefined,
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => {
            preventInputDefault(event);
            ctx.api.openPicker();
          },
        }),
      },
      "picker-icon": {
        tag: "span",
        when: () => pickable,
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-picker-icon": "",
        }),
      },
    };
  },
  agent: {
    actions: ["setText", "commit", "step", "openPicker"],
    contract: ({ api }) => ({
      state: () => api.text(),
      restore: (value) => {
        api.setText(value);
        api.commit();
        return true;
      },
    }),
  },
});
