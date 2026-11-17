// Two spinbuttons for a wall-clock time, or one text field that spells it.
//
// The component owns the *text* in its fields, not the time: "0" in the hour
// spinbutton is a half-typed "09", and snapping it to "00" under the caret is
// how time inputs get their reputation. A value is reported only when both
// fields parse, and blur settles whatever was typed. Sixty minutes and
// twenty-four hours wrap while stepping, because a time of day is a circle.
//
// A time has no date, so there is no clock here either: nothing is initialised
// from Date, and an absent value renders as two empty spinbuttons.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

/** A wall-clock time of day. */
export type TimeValue = {
  hour: number;
  minute: number;
};

/** The minute increments the spinbuttons step through. */
export const MINUTE_STEPS = [1, 5, 15] as const;

const pad = (value: number): string => String(value).padStart(2, "0");

/** The number a 12-hour clock shows for an hour. */
export function displayHour(hour: number, hour12: boolean): number {
  if (!hour12) {
    return hour;
  }
  return ((hour + 11) % 12) + 1;
}

/** Wraps an integer into 0..modulus-1, including negatives. */
function wrap(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/** A whole number 0..max, or undefined for anything else. */
function parseField(value: string, max: number): number | undefined {
  const trimmed = value.trim();
  if (!/^\d{1,2}$/.test(trimmed)) {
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

function sanitiseStep(value: number): number {
  return value === 5 || value === 15 ? value : 1;
}

/** Parses the single field's "H:MM" text, with an optional AM/PM suffix. */
function parseSingle(text: string): TimeValue | undefined {
  const match = /^(\d{1,2}):(\d{1,2})(?:\s*([ap])\.?m?\.?)?$/i.exec(text.trim());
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

/** The identity of a value for "did the host change it" checks. The hour cycle is
 * part of it because a presentation-only change still rewrites the fields. */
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
    minute: String(value.minute),
    single: hour12
      ? `${hour}:${pad(value.minute)} ${value.hour < 12 ? "AM" : "PM"}`
      : `${hour}:${pad(value.minute)}`,
  };
}

export const timeInput = defineComponent({
  name: "time-input",
  props: {
    /** Controlled time. When left out, the field keeps its own copy. */
    value: prop.data<TimeValue>(),
    /** Starting time when uncontrolled. */
    defaultValue: prop.data<TimeValue>(),
    /** Spinbutton increment for minutes: 1, 5 or 15. Anything else is 1. */
    minuteStep: prop.number(1),
    disabled: prop.boolean(false),
    readOnly: prop.boolean(false),
    /** Accessible name of the time, used on the group and the single field. */
    label: prop.text("Time"),
    /** Show the hour as 1..12 with an AM/PM value text. */
    hour12: prop.boolean(false),
    /** Render one "HH:MM" text field instead of two spinbuttons. */
    singleField: prop.boolean(false),
    onChange: prop.fn<(value: TimeValue | undefined) => void>().aliasedAs("onValueChange"),
  },
  setup({ props, scope, signal }) {
    let hourControl: HTMLInputElement | undefined;
    let minuteControl: HTMLInputElement | undefined;
    let singleControl: HTMLInputElement | undefined;

    const initial = props.peek().value ?? props.peek().defaultValue;
    const startTexts = fieldTexts(initial, props.peek().hour12);
    const internal = signal<TimeValue | undefined>(initial === undefined ? undefined : { ...initial });
    const hourText = signal(startTexts.hour);
    const minuteText = signal(startTexts.minute);
    const singleText = signal(startTexts.single);
    let synced = syncKey(props.peek().hour12, initial);

    const readValue = (): TimeValue | undefined => props.peek().value ?? internal.peek();

    const period = (): number => readValue()?.hour ?? 0;

    /** The hour a field spells, in 24-hour form, or undefined while invalid. */
    const fieldHour = (): number | undefined => {
      const p = props.peek();
      const raw = hourText.peek().trim();
      const value = parseField(raw, p.hour12 ? 12 : 23);
      if (value === undefined) {
        return undefined;
      }
      if (!p.hour12) {
        return value;
      }
      return value === 12 ? (period() >= 12 ? 12 : 0) : value + (period() >= 12 ? 12 : 0);
    };

    const fieldMinute = (): number | undefined => parseField(minuteText.peek(), 59);

    const readSingle = (): TimeValue | undefined => parseSingle(singleText.peek());

    /** Reports a value as soon as both fields parse; one half-typed field is not
     * a time, so it reports nothing until the other one is complete too. */
    const reportFromFields = (): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      const hour = fieldHour();
      const minute = fieldMinute();
      if (hour === undefined || minute === undefined) {
        return;
      }
      const next = { hour, minute };
      if (sameTime(readValue(), next)) {
        return;
      }
      if (p.value === undefined) {
        internal.set(next);
        // The typed text is already on screen; marking it synchronised keeps the
        // effect from rewriting "09" as "9" under the caret.
        synced = syncKey(p.hour12, next);
      }
      p.onChange?.({ ...next });
    };

    const write = (next: TimeValue | undefined): void => {
      const p = props.peek();
      const changed = !sameTime(readValue(), next);
      const copy = next === undefined ? undefined : { ...next };
      const texts = fieldTexts(copy, p.hour12);
      hourText.set(texts.hour);
      minuteText.set(texts.minute);
      singleText.set(texts.single);
      synced = syncKey(p.hour12, copy);
      if (hourControl && hourControl.value !== texts.hour) {
        hourControl.value = texts.hour;
      }
      if (minuteControl && minuteControl.value !== texts.minute) {
        minuteControl.value = texts.minute;
      }
      if (singleControl && singleControl.value !== texts.single) {
        singleControl.value = texts.single;
      }
      if (p.value === undefined) {
        internal.set(copy);
      }
      if (changed) {
        p.onChange?.(copy);
      }
    };

    const commit = (): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      if (p.singleField) {
        const raw = singleText.peek();
        if (raw.trim() === "") {
          write(undefined);
          return;
        }
        const parsed = readSingle();
        if (parsed === undefined) {
          // Unparseable text settles back to the value in effect instead of
          // reporting a time the user did not mean.
          write(readValue());
          return;
        }
        write(parsed);
        return;
      }
      const hourRaw = hourText.peek().trim();
      const minuteRaw = minuteText.peek().trim();
      if (hourRaw === "" && minuteRaw === "") {
        write(undefined);
        return;
      }
      const hour =
        fieldHour() ??
        (p.hour12
          ? (clampField(hourRaw, 1, 12) % 12) + (period() >= 12 ? 12 : 0)
          : clampField(hourRaw, 0, 23));
      const minute = fieldMinute() ?? clampField(minuteRaw, 0, 59);
      write({ hour, minute });
    };

    const stepHour = (direction: 1 | -1): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      const current = readValue();
      write({
        hour: wrap((fieldHour() ?? current?.hour ?? 0) + direction, 24),
        minute: fieldMinute() ?? current?.minute ?? 0,
      });
    };

    const stepMinute = (direction: 1 | -1): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      const current = readValue();
      const minute = fieldMinute() ?? current?.minute ?? 0;
      write({
        hour: fieldHour() ?? current?.hour ?? 0,
        minute: wrap(minute + direction * sanitiseStep(p.minuteStep), 60),
      });
    };

    /** Steps whichever representation is on screen. */
    const stepFromField = (field: "hour" | "minute", direction: 1 | -1): void => {
      if (field === "hour") {
        stepHour(direction);
      } else {
        stepMinute(direction);
      }
    };

    const stepSingle = (direction: 1 | -1, hours: boolean): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      const current = readSingle() ?? readValue() ?? { hour: 0, minute: 0 };
      if (hours) {
        write({ hour: wrap(current.hour + direction, 24), minute: current.minute });
        return;
      }
      write({
        hour: current.hour,
        minute: wrap(current.minute + direction * sanitiseStep(p.minuteStep), 60),
      });
    };

    // A controlled value (or our own commit) writes the fields, but only when
    // it changed: rewriting the same time would move the caret mid-typing.
    scope.effect(() => {
      const p = props();
      const value = p.value ?? internal();
      const key = syncKey(p.hour12, value);
      if (key === synced) {
        return;
      }
      synced = key;
      const texts = fieldTexts(value, p.hour12);
      hourText.set(texts.hour);
      minuteText.set(texts.minute);
      singleText.set(texts.single);
      if (hourControl && hourControl.value !== texts.hour) {
        hourControl.value = texts.hour;
      }
      if (minuteControl && minuteControl.value !== texts.minute) {
        minuteControl.value = texts.minute;
      }
      if (singleControl && singleControl.value !== texts.single) {
        singleControl.value = texts.single;
      }
    });

    const spinbutton = (
      which: "hour" | "minute",
      value: number | undefined,
      controlText: string,
      onInput: (text: string) => void,
    ): Description => {
      const p = props.peek();
      const hour = which === "hour";
      const min = hour ? (p.hour12 ? 1 : 0) : 0;
      const max = hour ? (p.hour12 ? 12 : 23) : 59;
      const now = value === undefined ? undefined : hour ? displayHour(value, p.hour12) : value;
      const valueText =
        hour && p.hour12 && value !== undefined
          ? `${displayHour(value, p.hour12)} ${value < 12 ? "AM" : "PM"}`
          : undefined;
      return {
        tag: "input",
        attrs: {
          type: "text",
          inputmode: "numeric",
          autocomplete: "off",
          role: "spinbutton",
          "data-slot": "time-input-segment",
          "data-part": "input-segment",
          value: controlText,
          "aria-label": hour ? "Hour" : "Minute",
          "aria-valuemin": min,
          "aria-valuemax": max,
          "aria-valuenow": now,
          "aria-valuetext": valueText,
          disabled: p.disabled ? true : undefined,
          readonly: p.readOnly ? true : undefined,
          "data-invalid": value === undefined && controlText.trim() !== "" ? "" : undefined,
        },
        on: {
          input: (event) => {
            if (event.target instanceof HTMLInputElement) {
              onInput(event.target.value);
            }
          },
          keydown: (event) => {
            if (!(event instanceof KeyboardEvent)) {
              return;
            }
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              stepFromField(which, event.key === "ArrowUp" ? 1 : -1);
              return;
            }
            if (event.key === "Enter") {
              commit();
            }
          },
          blur: () => {
            commit();
          },
        },
      };
    };

    return {
      api: {
        /** The time currently in effect, or undefined while a field is invalid. */
        value(): TimeValue | undefined {
          if (props.peek().singleField) {
            return readSingle() ?? undefined;
          }
          const hour = fieldHour();
          const minute = fieldMinute();
          return hour === undefined || minute === undefined ? undefined : { hour, minute };
        },
        focus() {
          (props.peek().singleField ? singleControl : hourControl)?.focus();
        },
      },
      mount(element) {
        const inputs = [...element.querySelectorAll<HTMLInputElement>("input")];
        if (props.peek().singleField) {
          singleControl = inputs[0];
        } else {
          hourControl = inputs[0];
          minuteControl = inputs[1];
        }
        return () => {
          hourControl = undefined;
          minuteControl = undefined;
          singleControl = undefined;
        };
      },
      view() {
        const p = props();
        const value = readValue();
        const step = sanitiseStep(p.minuteStep);
        const texts = fieldTexts(value, p.hour12);
        const empty = texts.hour === "" && texts.minute === "" && texts.single === "";
        const hourNow = fieldHour();
        const minuteNow = fieldMinute();

        const children: Description[] = p.singleField
          ? [
              {
                tag: "input",
                attrs: {
                  type: "text",
                  inputmode: "numeric",
                  autocomplete: "off",
                  value: singleText(),
                  "aria-label": p.label,
                  "data-invalid":
                    singleText().trim() !== "" && readSingle() === undefined ? "" : undefined,
                  disabled: p.disabled ? true : undefined,
                  readonly: p.readOnly ? true : undefined,
                },
                on: {
                  input: (event) => {
                    if (event.target instanceof HTMLInputElement) {
                      singleText.set(event.target.value);
                    }
                  },
                  keydown: (event) => {
                    if (!(event instanceof KeyboardEvent)) {
                      return;
                    }
                    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                      event.preventDefault();
                      stepSingle(event.key === "ArrowUp" ? 1 : -1, event.shiftKey);
                      return;
                    }
                    if (event.key === "Enter") {
                      commit();
                    }
                  },
                  blur: () => {
                    commit();
                  },
                },
              },
            ]
          : [
              spinbutton("hour", hourNow, hourText(), (next) => {
                hourText.set(next);
                reportFromFields();
              }),
              {
                tag: "span",
                attrs: { "aria-hidden": "true", "data-separator": "" },
                children: [":"],
              },
              spinbutton("minute", minuteNow, minuteText(), (next) => {
                minuteText.set(next);
                reportFromFields();
              }),
            ];

        return {
          tag: "div",
          attrs: {
            role: p.singleField ? undefined : "group",
            "data-slot": "time-input",
            "data-part": "input",
            "aria-label": p.singleField ? undefined : p.label,
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-state": empty ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-hour12": p.hour12 ? "" : undefined,
            "data-single": p.singleField ? "" : undefined,
            "data-step": step,
          },
          children,
        };
      },
    };
  },
});