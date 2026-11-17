// A date field: a text input that speaks ISO dates, plus a picker affordance.
//
// Two decisions shape this component. First, typing is raw until the field is
// committed (blur or Enter): a partial date must stay editable instead of being
// normalised under the caret, so the text lives in a signal and only a commit
// parses it. Second, the panel is not here. A date field that owned a calendar
// would be a picker; this component reports "the user asked for one" through
// `onOpenPicker` and leaves the panel, the month and the overlay to the picker.
//
// The picker button is named from the field ("Choose date, Start date") because
// several date fields on one page would otherwise all announce the same "Choose
// date"; `pickerLabel` overrides it for a host with its own wording.
//
// Dates are never read from the clock and never parsed by hand: `parseDate`
// from @ui-kit/date does the locale-aware work and `formatISODate` is the form
// a committed value takes.
//
// @stable — follows semver.

import { addDays, compare, formatISODate, parseDate } from "@ui-kit/date";
import type { CivilDate } from "@ui-kit/date";
import { defineComponent, prop } from "../component";
import type { Description } from "../render";
import { DEFAULT_TODAY } from "./calendar";

/** The text a date field shows for a value; empty when there is none. */
export function dateFieldText(date: CivilDate | undefined): string {
  return date === undefined ? "" : formatISODate(date);
}

/** Whether a date is inside the optional bounds. */
export function isDateInRange(date: CivilDate, min?: CivilDate, max?: CivilDate): boolean {
  if (min !== undefined && compare(date, min) < 0) {
    return false;
  }
  if (max !== undefined && compare(date, max) > 0) {
    return false;
  }
  return true;
}

/** The nearest date inside the bounds, as a copy so the caller cannot mutate the
 * bound the host passed. */
export function clampDateToRange(
  date: CivilDate,
  min?: CivilDate,
  max?: CivilDate,
): CivilDate {
  if (min !== undefined && compare(date, min) < 0) {
    return { ...min };
  }
  if (max !== undefined && compare(date, max) > 0) {
    return { ...max };
  }
  return { ...date };
}

function sameDate(a: CivilDate | undefined, b: CivilDate | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export const dateInput = defineComponent({
  name: "date-input",
  props: {
    /** Controlled date. When left out, the field keeps its own copy. */
    value: prop.data<CivilDate>(),
    /** Starting date when uncontrolled. */
    defaultValue: prop.data<CivilDate>(),
    /** Earliest selectable day. */
    min: prop.data<CivilDate>(),
    /** Latest selectable day. */
    max: prop.data<CivilDate>(),
    disabled: prop.boolean(false),
    readOnly: prop.boolean(false),
    /** Accessible name of the field. */
    label: prop.text("Date"),
    /** BCP 47 tag whose numeric field order `parseDate` uses. */
    locale: prop.text("en-US"),
    /** What arrows step from when there is no value; never the host clock. */
    today: prop.data<CivilDate>(DEFAULT_TODAY),
    /** Whether the picker button is rendered. */
    pickable: prop.boolean(true),
    /** Overrides the picker button's accessible name; empty derives it from the
     * field's label so several date fields stay distinguishable. */
    pickerLabel: prop.text(""),
    onChange: prop.fn<(date: CivilDate | undefined) => void>().aliasedAs("onValueChange"),
    /** Called with the raw text when a commit cannot be parsed or is out of range. */
    onInvalid: prop.fn<(text: string) => void>(),
    /** The picker button's only job: say that a panel was requested. */
    onOpenPicker: prop.fn<() => void>(),
  },
  setup({ props, scope, signal }) {
    let control: HTMLInputElement | undefined;

    const initial = props.peek().value ?? props.peek().defaultValue;
    const internal = signal<CivilDate | undefined>(initial === undefined ? undefined : { ...initial });
    const text = signal(dateFieldText(initial));
    // What the last synchronisation wrote. Kept so an unrelated prop change does
    // not throw away text the user is still editing.
    let synced = dateFieldText(initial);

    /** The date in effect: the host's when controlled, ours otherwise. */
    const readValue = (): CivilDate | undefined => props.peek().value ?? internal.peek();

    /** Whether the text currently shown would be refused at a commit. */
    const isInvalid = (): boolean => {
      const p = props.peek();
      const raw = text.peek();
      if (raw.trim() === "") {
        return false;
      }
      const parsed = parseDate(raw, { locale: p.locale });
      if (parsed === undefined) {
        return true;
      }
      return !isDateInRange(parsed, p.min, p.max);
    };

    const write = (next: CivilDate | undefined): void => {
      const p = props.peek();
      const changed = !sameDate(readValue(), next);
      const copy = next === undefined ? undefined : { ...next };
      text.set(dateFieldText(copy));
      if (p.value === undefined) {
        internal.set(copy);
      }
      if (changed) {
        p.onChange?.(copy);
      }
    };

    /** Parses and normalises the typed text, or reports it as invalid. */
    const commit = (): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      const raw = text.peek();
      if (raw.trim() === "") {
        write(undefined);
        return;
      }
      const parsed = parseDate(raw, { locale: p.locale });
      if (parsed === undefined || !isDateInRange(parsed, p.min, p.max)) {
        p.onInvalid?.(raw);
        return;
      }
      write(parsed);
    };

    /** Moves by a day (or a week with Shift), clamped to the bounds. */
    const step = (direction: 1 | -1, weeks: boolean): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      const base = readValue() ?? p.today ?? DEFAULT_TODAY;
      write(clampDateToRange(addDays(base, direction * (weeks ? 7 : 1)), p.min, p.max));
    };

    // A controlled value (or our own commit) writes the field, but only when it
    // actually changed: re-writing the same date would fight the caret while the
    // user is halfway through typing.
    scope.effect(() => {
      const p = props();
      const value = p.value ?? internal();
      const next = dateFieldText(value);
      if (next === synced) {
        return;
      }
      synced = next;
      text.set(next);
      if (control && control.value !== next) {
        control.value = next;
      }
    });

    // Text -> DOM, so a normalised commit or a programmatic value reaches the
    // input without the view carrying a mutable value attribute.
    scope.effect(() => {
      const next = text();
      if (control && control.value !== next) {
        control.value = next;
      }
    });

    return {
      api: {
        /** The date currently in effect. */
        value(): CivilDate | undefined {
          return readValue();
        },
        /** The raw text the user sees. */
        text(): string {
          return text.peek();
        },
        focus() {
          control?.focus();
        },
      },
      mount(element) {
        control =
          element instanceof HTMLInputElement
            ? element
            : (element.querySelector("input") ?? undefined);
        if (control) {
          control.value = text.peek();
        }
        return () => {
          control = undefined;
        };
      },
      view() {
        const p = props();
        const raw = text();
        const invalid = isInvalid();
        const empty = raw === "";

        const controlDescription: Description = {
          tag: "input",
          attrs: {
            type: "text",
            inputmode: "numeric",
            autocomplete: "off",
            value: raw,
            disabled: p.disabled ? true : undefined,
            readonly: p.readOnly ? true : undefined,
            "aria-label": p.label,
            "aria-invalid": invalid ? "true" : undefined,
            "data-invalid": invalid ? "" : undefined,
            "data-empty": empty ? "" : undefined,
          },
          on: {
            input: (event) => {
              if (event.target instanceof HTMLInputElement) {
                text.set(event.target.value);
              }
            },
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                event.preventDefault();
                step(event.key === "ArrowUp" ? 1 : -1, event.shiftKey);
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

        // A host override wins; otherwise the field's own label is part of the
        // name, which is what tells two date fields apart in a screen reader's
        // control list.
        const pickerName =
          p.pickerLabel || (p.label === "" ? "Choose date" : `Choose date, ${p.label}`);

        const pickerButton: Description | null = p.pickable
          ? {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": pickerName,
                "data-picker-toggle": "",
                disabled: p.disabled ? true : undefined,
              },
              on: {
                click: (event) => {
                  event.preventDefault();
                  props.peek().onOpenPicker?.();
                },
              },
              children: [
                {
                  tag: "span",
                  attrs: { "aria-hidden": "true", "data-picker-icon": "" },
                  children: ["\u25be"],
                },
              ],
            }
          : null;

        return {
          tag: "div",
          attrs: {
            "data-slot": "date-input",
            "data-part": "input",
            "data-state": empty ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-invalid": invalid ? "" : undefined,
            "data-pickable": p.pickable ? "" : undefined,
          },
          children: [controlDescription, pickerButton],
        };
      },
    };
  },
});
