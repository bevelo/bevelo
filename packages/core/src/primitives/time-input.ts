// A time input primitive: two spinbuttons for a wall-clock time, or one text
// field that spells it. No DOM, no focus, no element writes.
//
// The text belongs to the instance, not the time: "0" in the hour spinbutton is
// a half-typed "09", and snapping it to "00" under the caret is how time inputs
// get their reputation. `hourText`/`minuteText`/`singleText` are therefore state,
// and a value is reported only when both fields parse; blur and Enter settle
// whatever was typed. Sixty minutes and twenty-four hours wrap while stepping,
// because a time of day is a circle.
//
// The legacy component wrote the field elements in an effect to keep the caret
// still. A headless part carries `value` instead, and both adapters write it only
// when it changed, so the caret stays still for the same reason: the field's text
// and its state agree after every keystroke.
//
// The pure helpers below (`parseField`, `parseSingle`, `fieldTexts`, `syncKey`,
// `sameTime`, `clampField`) mirror the ones in components/time-input.ts, which
// stays until Vue/Svelte/Web migrate. `displayHour`, `MINUTE_STEPS` and
// `TimeValue` are imported from it, so the two halves cannot disagree about the
// clock; a behaviour test pins the derived field text against the component's.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  displayHour,
  MINUTE_STEPS,
  type TimeValue,
} from "./time-input-logic";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKey, inputKeyStroke, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

export type PrimitiveTimeInputOptions = {
  /** Controlled time. Left out, the field keeps its own copy. */
  value?: TimeValue;
  /** Starting time when uncontrolled. */
  defaultValue?: TimeValue;
  /** Spinbutton increment for minutes: 1, 5 or 15. Anything else is 1. */
  minuteStep?: number;
  disabled?: boolean;
  readOnly?: boolean;
  /** Accessible name of the time, used on the group and the single field. */
  label?: string;
  /** Show the hour as 1..12 with an AM/PM value text. */
  hour12?: boolean;
  /** Render one "HH:MM" text field instead of two spinbuttons. */
  singleField?: boolean;
  /** Reports the time each time it becomes reportable. */
  onChange?: (value: TimeValue | undefined) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: TimeValue | undefined) => void;
};

export type PrimitiveTimeInputState = {
  /** The time in effect: the host's when controlled, the instance's otherwise. */
  value: TimeValue | undefined;
  /** The text the hour spinbutton shows. */
  hourText: string;
  /** The text the minute spinbutton shows. */
  minuteText: string;
  /** The text the single field shows. */
  singleText: string;
  /**
   * The value/cycle the fields were last written for. It is what keeps a
   * re-render from rewriting "09" as "9" for the same time.
   */
  syncedKey: string;
  disabled: boolean;
  readOnly: boolean;
  hour12: boolean;
  singleField: boolean;
  /** The sanitised minute increment: 1, 5 or 15. */
  minuteStep: number;
};

export type PrimitiveTimeInputApi = {
  /**
   * The time the fields currently spell, or undefined while either field is
   * invalid. Reads the fields, not the last committed value — the view-based
   * component's contract.
   */
  value(): TimeValue | undefined;
  /** Settles whatever the fields spell: blur and Enter take this path. */
  commit(): void;
  /** Steps one spinbutton; the field names which one. */
  stepFromField(field: "hour" | "minute", direction: 1 | -1): void;
  /** Steps the single field; `hours` moves the hour instead of the minute. */
  stepSingle(direction: 1 | -1, hours: boolean): void;
  /** Records the text one spinbutton shows; index 0 is the hour. */
  setFieldText(index: number, text: string): void;
  /** Records the text the single field shows. */
  setSingleText(text: string): void;
  /** Toggles between AM and PM in 12-hour mode. */
  togglePeriod(): void;
};

const pad = (value: number): string => String(value).padStart(2, "0");

/** Wraps an integer into 0..modulus-1, including negatives. */
function wrap(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/** A whole number 0..max, or undefined for anything else. */
function parseField(value: string, max: number): number | undefined {
  const trimmed = value.trim();
  if (!/^\d{1,2}$/u.test(trimmed)) {
    return undefined;
  }
  const number = Number(trimmed);
  return number <= max ? number : undefined;
}

function clampField(value: string, min: number, max: number): number {
  const number = Number(value.trim());
  if (!Number.isFinite(number)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

/** Parses the single field's "H:MM" text, with an optional AM/PM suffix. */
function parseSingle(text: string): TimeValue | undefined {
  const match = /^(\d{1,2}):(\d{1,2})(?:\s*([ap])\.?m?\.?)?$/iu.exec(text.trim());
  if (match === null) {
    return undefined;
  }
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const suffix = (match[3] ?? "").toLowerCase();
  if (minute > 59 || !Number.isInteger(hour) || !Number.isInteger(minute)) {
    return undefined;
  }
  if (suffix !== "") {
    if (hour > 12) {
      return undefined;
    }
    hour = suffix === "a" ? (hour === 12 ? 0 : hour) : hour === 12 ? 12 : hour + 12;
  }
  return hour > 23 ? undefined : { hour, minute };
}

/** The identity of a value for "did the host change it" checks. */
function syncKey(hour12: boolean, value: TimeValue | undefined): string {
  const time = value === undefined ? "" : `${value.hour}:${value.minute}`;
  return `${hour12 ? "12h" : "24h"}:${time}`;
}

function sameTime(a: TimeValue | undefined, b: TimeValue | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return a.hour === b.hour && a.minute === b.minute;
}

function copyTime(value: TimeValue | undefined): TimeValue | undefined {
  return value === undefined ? undefined : { hour: value.hour, minute: value.minute };
}

/** The text one field shows for the whole value. */
function fieldTexts(
  value: TimeValue | undefined,
  hour12: boolean,
): { hour: string; minute: string; single: string } {
  if (value === undefined) {
    return { hour: "", minute: "", single: "" };
  }
  const hour = displayHour(value.hour, hour12);
  return {
    hour: String(hour),
    minute: pad(value.minute),
    single: hour12
      ? `${hour}:${pad(value.minute)} ${value.hour < 12 ? "AM" : "PM"}`
      : `${hour}:${pad(value.minute)}`,
  };
}

function sanitiseStep(value: number | undefined): number {
  return value !== undefined && MINUTE_STEPS.includes(value as 1 | 5 | 15) ? value : 1;
}

/** The hour a field spells, in 24-hour form, or undefined while invalid. */
function fieldHourOf(state: PrimitiveTimeInputState): number | undefined {
  const raw = state.hourText.trim();
  const value = parseField(raw, state.hour12 ? 12 : 23);
  if (value === undefined) {
    return undefined;
  }
  if (!state.hour12) {
    return value;
  }
  const period = state.value?.hour ?? 0;
  return value === 12 ? (period >= 12 ? 12 : 0) : value + (period >= 12 ? 12 : 0);
}

function fieldMinuteOf(state: PrimitiveTimeInputState): number | undefined {
  return parseField(state.minuteText, 59);
}

function readSingleOf(state: PrimitiveTimeInputState): TimeValue | undefined {
  return parseSingle(state.singleText);
}

export const timeInputPrimitive = definePrimitive<
  PrimitiveTimeInputOptions,
  PrimitiveTimeInputState,
  PrimitiveTimeInputApi
>({
  name: "time-input",
  defaults: {
    minuteStep: 1,
    disabled: false,
    readOnly: false,
    label: "Time",
    hour12: false,
    singleField: false,
  },
  options: {
    value: "value",
    defaultValue: "value",
    minuteStep: "number",
    disabled: "boolean",
    readOnly: "boolean",
    label: "string",
    hour12: "boolean",
    singleField: "boolean",
    onChange: "callback",
    onValueChange: "callback",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => {
    const initial = options.value ?? options.defaultValue;
    const hour12 = options.hour12 === true;
    const texts = fieldTexts(initial, hour12);
    return {
      value: copyTime(initial),
      hourText: texts.hour,
      minuteText: texts.minute,
      singleText: texts.single,
      syncedKey: syncKey(hour12, initial),
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      hour12,
      singleField: options.singleField === true,
      minuteStep: sanitiseStep(options.minuteStep),
    };
  },
  sync: (options, state) => {
    const hour12 = options.hour12 === true;
    // The controlled fold applies `value` after this; read the new option here so
    // the texts and the value it lands on are the same time.
    const value = options.value ?? state.value;
    const key = syncKey(hour12, value);
    const synced = {
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      hour12,
      singleField: options.singleField === true,
      minuteStep: sanitiseStep(options.minuteStep),
    };
    if (key === state.syncedKey) {
      return synced;
    }
    // A new time (or a new hour cycle) rewrites the fields. The same time does
    // not: rewriting it would move the caret mid-entry.
    const texts = fieldTexts(value, hour12);
    return {
      ...synced,
      hourText: texts.hour,
      minuteText: texts.minute,
      singleText: texts.single,
      syncedKey: key,
    };
  },
  api: ({ get, set, emit }) => {
    /** Writes a time: the fields are new text, the host hears it for a change. */
    const write = (next: TimeValue | undefined): void => {
      const current = get();
      const changed = !sameTime(current.value, next);
      const texts = fieldTexts(next, current.hour12);
      set({
        value: copyTime(next),
        hourText: texts.hour,
        minuteText: texts.minute,
        singleText: texts.single,
        // The fields now show `next`; the sync must not rewrite them for it.
        syncedKey: syncKey(current.hour12, next),
      });
      if (changed) {
        emit("onChange", copyTime(next));
      }
    };

    const editable = (): boolean => !get().disabled && !get().readOnly;

    /** Reports the time once both spinbutton fields parse. */
    const reportFromFields = (): void => {
      if (!editable()) {
        return;
      }
      const current = get();
      const hour = fieldHourOf(current);
      const minute = fieldMinuteOf(current);
      if (hour === undefined || minute === undefined) {
        return;
      }
      const next = { hour, minute };
      if (sameTime(current.value, next)) {
        return;
      }
      // The typed text is already on screen; marking it synchronised keeps a
      // re-render from rewriting "09" as "9" under the caret.
      set({
        value: copyTime(next),
        syncedKey: syncKey(current.hour12, next),
      });
      emit("onChange", { ...next });
    };

    const commit = (): void => {
      const current = get();
      if (current.disabled || current.readOnly) {
        return;
      }
      if (current.singleField) {
        const raw = current.singleText;
        if (raw.trim() === "") {
          write(undefined);
          return;
        }
        const parsed = readSingleOf(current);
        if (parsed === undefined) {
          // Unparseable text settles back to the value in effect instead of
          // reporting a time the user did not mean.
          write(current.value);
          return;
        }
        write(parsed);
        return;
      }
      const hourRaw = current.hourText.trim();
      const minuteRaw = current.minuteText.trim();
      if (hourRaw === "" && minuteRaw === "") {
        write(undefined);
        return;
      }
      const period = current.value?.hour ?? 0;
      const hour =
        fieldHourOf(current) ??
        (current.hour12
          ? (clampField(hourRaw, 1, 12) % 12) + (period >= 12 ? 12 : 0)
          : clampField(hourRaw, 0, 23));
      const minute = fieldMinuteOf(current) ?? clampField(minuteRaw, 0, 59);
      write({ hour, minute });
    };

    const stepHour = (direction: 1 | -1): void => {
      if (!editable()) {
        return;
      }
      const current = get();
      write({
        hour: wrap((fieldHourOf(current) ?? current.value?.hour ?? 0) + direction, 24),
        minute: fieldMinuteOf(current) ?? current.value?.minute ?? 0,
      });
    };

    const stepMinute = (direction: 1 | -1): void => {
      if (!editable()) {
        return;
      }
      const current = get();
      const minute = fieldMinuteOf(current) ?? current.value?.minute ?? 0;
      write({
        hour: fieldHourOf(current) ?? current.value?.hour ?? 0,
        minute: wrap(minute + direction * current.minuteStep, 60),
      });
    };

    const stepSingle = (direction: 1 | -1, hours: boolean): void => {
      if (!editable()) {
        return;
      }
      const current = get();
      const base = readSingleOf(current) ?? current.value ?? { hour: 0, minute: 0 };
      if (hours) {
        write({ hour: wrap(base.hour + direction, 24), minute: base.minute });
        return;
      }
      write({
        hour: base.hour,
        minute: wrap(base.minute + direction * current.minuteStep, 60),
      });
    };

    /** The text the listener wrote into one spinbutton, keyed by position. */
    const setFieldText = (index: number, text: string): void => {
      const current = get();
      if (current.disabled || current.readOnly) {
        return;
      }
      if (index === 0) {
        set({ hourText: text });
        reportFromFields();
        return;
      }
      set({ minuteText: text });
      reportFromFields();
    };

    return {
      value() {
        const current = get();
        if (current.singleField) {
          return readSingleOf(current);
        }
        const hour = fieldHourOf(current);
        const minute = fieldMinuteOf(current);
        return hour === undefined || minute === undefined ? undefined : { hour, minute };
      },
      // The listeners and the adapters below use these; they are on the api so
      // the slot table does not need a second closure per part.
      commit,
      stepFromField(field, direction) {
        if (field === "hour") {
          stepHour(direction);
        } else {
          stepMinute(direction);
        }
      },
      stepSingle,
      setFieldText,
      setSingleText(text: string) {
        if (!editable()) {
          return;
        }
        set({ singleText: text });
      },
      togglePeriod() {
        if (!editable()) {
          return;
        }
        const current = get();
        const hour = fieldHourOf(current) ?? current.value?.hour ?? 0;
        const minute = fieldMinuteOf(current) ?? current.value?.minute ?? 0;
        const nextHour = hour >= 12 ? hour - 12 : hour + 12;
        write({ hour: nextHour, minute });
      },
    };
  },
  slots: (_state, options): Record<string, SlotDefinition<
    PrimitiveTimeInputOptions,
    PrimitiveTimeInputState,
    PrimitiveTimeInputApi
  >> => {
    return {
      root: {
        tag: "div",
        selects: (current, currentOptions) => [
          current.singleField,
          current.disabled,
          current.readOnly,
          current.hour12,
          current.minuteStep,
          current.hourText === "" && current.minuteText === "" && current.singleText === "",
          currentOptions.label,
        ],
        state: (current) => ({
          value: current.value,
          empty:
            current.hourText === "" && current.minuteText === "" && current.singleText === "",
          disabled: current.disabled,
          readOnly: current.readOnly,
          hour12: current.hour12,
          singleField: current.singleField,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          // The single field has one accessible name; the pair is a group whose
          // members are named Hour and Minute.
          role: current.singleField ? undefined : "group",
          "data-slot": "time-input",
          "data-part": "input",
          "aria-label": current.singleField ? undefined : (options.label ?? ""),
          "aria-disabled": current.disabled ? "true" : undefined,
          "data-state":
            current.hourText === "" && current.minuteText === "" && current.singleText === ""
              ? "empty"
              : "filled",
          "data-disabled": current.disabled ? "" : undefined,
          "data-readonly": current.readOnly ? "" : undefined,
          "data-hour12": current.hour12 ? "" : undefined,
          "data-single": current.singleField ? "" : undefined,
          "data-step": current.minuteStep,
        }),
      },
      // The two spinbuttons. The address picks which one: 0 is the hour, 1 the
      // minute. Position rather than two names, so a host maps over them.
      "input-segment": {
        tag: "input",
        role: "spinbutton",
        selects: (current, _opts, address) => [
          (address.index ?? 0) === 0 ? current.hourText : current.minuteText,
          current.hour12,
          current.disabled,
          current.readOnly,
        ],
        when: (current) => !current.singleField,
        state: (current, _options, address) => {
          const hour = (address.index ?? 0) === 0;
          const typed = hour ? fieldHourOf(current) : fieldMinuteOf(current);
          return {
            field: hour ? "hour" : "minute",
            text: hour ? current.hourText : current.minuteText,
            valid: typed !== undefined,
            value: typed,
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const hour = (address.index ?? 0) === 0;
          const typed = hour ? fieldHourOf(current) : fieldMinuteOf(current);
          const text = hour ? current.hourText : current.minuteText;
          const now =
            typed === undefined
              ? undefined
              : hour
                ? displayHour(typed, current.hour12)
                : typed;
          const valueText =
            hour && current.hour12 && typed !== undefined
              ? `${displayHour(typed, current.hour12)} ${typed < 12 ? "AM" : "PM"}`
              : undefined;
          return {
            type: "text",
            inputmode: "numeric",
            autocomplete: "off",
            role: "spinbutton",
            "data-slot": "time-input-segment",
            "data-part": "input-segment",
            value: text,
            "aria-label": hour ? "Hour" : "Minute",
            "aria-valuemin": hour ? (current.hour12 ? 1 : 0) : 0,
            "aria-valuemax": hour ? (current.hour12 ? 12 : 23) : 59,
            "aria-valuenow": now,
            "aria-valuetext": valueText,
            disabled: current.disabled ? true : undefined,
            readonly: current.readOnly ? true : undefined,
            "data-invalid": typed === undefined && text.trim() !== "" ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address) => {
          const which = (address.index ?? 0) === 0 ? "hour" : "minute";
          return {
            input: (event) => {
              const target = event.target as { value?: unknown } | null;
              if (target === null || typeof target.value !== "string") {
                return;
              }
              ctx.api.setFieldText(which === "hour" ? 0 : 1, target.value);
              const nextState =
                which === "hour"
                  ? ({ ...ctx.state, hourText: target.value } as PrimitiveTimeInputState)
                  : ({ ...ctx.state, minuteText: target.value } as PrimitiveTimeInputState);
              if (
                fieldHourOf(nextState) !== undefined &&
                fieldMinuteOf(nextState) !== undefined &&
                ctx.options.value !== undefined
              ) {
                const expected =
                  which === "hour"
                    ? String(
                        ctx.options.hour12 === true
                          ? displayHour(ctx.options.value.hour, true)
                          : ctx.options.value.hour,
                      )
                    : String(ctx.options.value.minute).padStart(2, "0");
                if (target.value !== expected) {
                  target.value = expected;
                }
              }
            },
            keydown: (event) => {
              const key = inputKey(event);
              if (key === "ArrowUp" || key === "ArrowDown") {
                preventInputDefault(event);
                ctx.api.stepFromField(which, key === "ArrowUp" ? 1 : -1);
                return;
              }
              if (key === "Enter") {
                ctx.api.commit();
              }
            },
            blur: () => {
              ctx.api.commit();
            },
          };
        },
      },
      // The separator between the spinbuttons: decoration, hidden from the tree.
      separator: {
        tag: "span",
        when: (current) => !current.singleField,
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-separator": "",
        }),
      },
      // AM / PM toggle button shown in 12-hour segmented mode.
      period: {
        tag: "button",
        when: (current) => !current.singleField && current.hour12,
        selects: (current) => [
          current.value?.hour,
          current.hourText,
          current.hour12,
          current.singleField,
          current.disabled,
          current.readOnly,
        ],
        state: (current) => {
          const hour = fieldHourOf(current) ?? current.value?.hour ?? 0;
          const pm = hour >= 12;
          return { period: pm ? "PM" : "AM", pm };
        },
        attrs: (current): Record<string, AttrValue> => {
          const hour = fieldHourOf(current) ?? current.value?.hour ?? 0;
          const pm = hour >= 12;
          return {
            type: "button",
            "aria-label": "AM/PM",
            "aria-pressed": pm ? "true" : "false",
            "data-part": "period",
            "data-slot": "time-input-period",
            "data-period": pm ? "pm" : "am",
            disabled: current.disabled || current.readOnly ? true : undefined,
          };
        },
        on: (_current, _options, ctx) => ({
          click: () => {
            ctx.api.togglePeriod();
          },
        }),
      },
      // The one-field shape: "HH:MM", with an optional AM/PM suffix.
      input: {
        tag: "input",
        selects: (current, currentOptions) => [
          current.singleField,
          current.singleText,
          current.disabled,
          current.readOnly,
          currentOptions.label,
        ],
        when: (current) => current.singleField,
        state: (current) => ({
          text: current.singleText,
          value: readSingleOf(current),
        }),
        attrs: (current): Record<string, AttrValue> => ({
          type: "text",
          inputmode: "numeric",
          autocomplete: "off",
          value: current.singleText,
          "aria-label": options.label ?? "",
          "data-invalid":
            current.singleText.trim() !== "" && readSingleOf(current) === undefined
              ? ""
              : undefined,
          disabled: current.disabled ? true : undefined,
          readonly: current.readOnly ? true : undefined,
        }),
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const target = event.target as { value?: unknown } | null;
            if (target === null || typeof target.value !== "string") {
              return;
            }
            ctx.api.setSingleText(target.value);
          },
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke !== undefined && (stroke.key === "ArrowUp" || stroke.key === "ArrowDown")) {
              preventInputDefault(event);
              ctx.api.stepSingle(stroke.key === "ArrowUp" ? 1 : -1, stroke.shiftKey);
              return;
            }
            if (stroke?.key === "Enter") {
              ctx.api.commit();
            }
          },
          blur: () => {
            ctx.api.commit();
          },
        }),
      },
    };
  },
});
