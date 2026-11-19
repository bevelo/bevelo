// A number input: one text field with spinbutton semantics, plus two step
// buttons.
//
// The browser's own <input type=number> is deliberately avoided. It hides its
// formatting rules, refuses to report what the user typed (its value is "" for
// anything it cannot parse), and its spinner is impossible to label. Here the
// text the host sees and the number the host gets are separate: while the field
// is focused it shows exactly what was typed, and parsing, clamping and
// formatting happen at the commit points the spec names (blur, Enter, a step).
//
// Bounds are optional. A quantity field with no max is a normal thing; an
// unbounded input simply never disables its buttons and omits
// aria-valuemin/max, which is how the ARIA spec describes a spinbutton without
// a known range.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { formValueCarrier } from "../foundation/forms";
import { clampNumber, decimalsOf, parseNumber, stepNumber } from "../foundation/number";
import { createRepeat } from "../interactions";
import { isFocused } from "../platform";

// The number maths lives in the foundation (../foundation/number): rounding,
// stepping and parsing are questions every numeric widget asks, and they are
// testable there with plain values. The names this component already published
// stay importable from here.
export { clampNumber, decimalsOf, roundNumber } from "../foundation/number";

/** How many steps Shift and PageUp/PageDown move at once. */
export const NUMBER_INPUT_BIG_STEPS = 10;

export const numberInput = defineComponent({
  name: "number-input",
  props: {
    /** Controlled value. When left out, the input keeps its own copy. */
    value: prop.data<number>(),
    /** Starting value when uncontrolled. */
    defaultValue: prop.data<number>(),
    /** Lower bound; absent means unbounded. */
    min: prop.data<number>(),
    /** Upper bound; absent means unbounded. */
    max: prop.data<number>(),
    step: prop.number(1),
    /** Decimal places used to format; derived from step when absent. */
    precision: prop.data<number>(),
    disabled: prop.boolean(false),
    readOnly: prop.boolean(false),
    /** Accessible name when the host has no separate label element. */
    label: prop.text(""),
    onChange: prop.fn<(value: number | undefined) => void>().aliasedAs("onValueChange"),
    /** Formats the committed value; pair it with parse. */
    format: prop.fn<(value: number) => string>(),
    /** Parses typed text; returning undefined reports "no value". */
    parse: prop.fn<(text: string) => number | undefined>(),
    /** Form field name; when present a hidden input submits the value. */
    name: prop.text(""),
  },
  setup({ props, scope, signal }) {
    let control: HTMLInputElement | undefined;

    const internal = signal<number | undefined>(props.peek().value ?? props.peek().defaultValue);
    // The text the user is editing, or null when the field is showing the
    // formatted value. A draft is what keeps typing from being reformatted.
    const draft = signal<string | null>(null);

    /** The value in effect: the host's when controlled, ours otherwise. */
    const readValue = (): number | undefined => props.peek().value ?? internal.peek();

    const precisionOf = (): number => {
      const p = props.peek();
      if (p.precision !== undefined) {
        return Math.max(0, Math.min(20, Math.trunc(p.precision)));
      }
      return Math.min(20, decimalsOf(p.step));
    };

    const formatValue = (value: number | undefined): string => {
      if (value === undefined) {
        return "";
      }
      const p = props.peek();
      if (p.format) {
        try {
          return p.format(value);
        } catch {
          return String(value);
        }
      }
      return value.toFixed(precisionOf());
    };

    /** The text the input should show right now. */
    const displayText = (): string => {
      const typed = draft();
      return typed === null ? formatValue(readValue()) : typed;
    };

    const parseText = (text: string): number | undefined => {
      const p = props.peek();
      if (p.parse) {
        try {
          return p.parse(text);
        } catch {
          return undefined;
        }
      }
      return parseNumber(text);
    };

    /** Reports a value; returns whether it differs from the current one. */
    const report = (next: number | undefined): boolean => {
      const p = props.peek();
      const previous = p.value ?? internal.peek();
      if (p.value === undefined) {
        internal.set(next);
      }
      if (!Object.is(previous, next)) {
        p.onChange?.(next);
        return true;
      }
      return false;
    };

    const commit = (): void => {
      const typed = draft.peek();
      if (typed === null) {
        // Nothing was typed (a step already settled the field), so there is
        // nothing to parse and no reason to report the value again.
        return;
      }
      const p = props.peek();
      const parsed = parseText(typed);
      const next = parsed === undefined ? undefined : clampNumber(parsed, p.min, p.max);
      draft.set(null);
      report(next);
    };

    /** Moves focus to the control; used after a step button press. */
    const focusControl = (): void => {
      control?.focus();
    };

    const stepBy = (steps: number): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly || !Number.isFinite(steps)) {
        return;
      }
      const step = Number.isFinite(p.step) && p.step > 0 ? p.step : 1;
      const current = readValue();
      const base = current === undefined ? clampNumber(0, p.min, p.max) : current;
      const next = stepNumber(base, step, steps, p.min, p.max);
      if (Object.is(next, current)) {
        return;
      }
      // A step while the field is focused replaces the draft with the settled
      // number, so the user sees the result without losing the ability to type.
      if (control !== undefined && isFocused(control)) {
        draft.set(formatValue(next));
      }
      report(next);
    };

    const toEdge = (edge: "min" | "max"): boolean => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return false;
      }
      const next = edge === "min" ? p.min : p.max;
      if (next === undefined) {
        return false;
      }
      if (control !== undefined && isFocused(control)) {
        draft.set(formatValue(next));
      }
      report(next);
      return true;
    };

    const atBound = (direction: 1 | -1): boolean => {
      const p = props.peek();
      const value = readValue();
      if (value === undefined) {
        return false;
      }
      if (direction > 0 && p.max !== undefined) {
        return value >= p.max;
      }
      if (direction < 0 && p.min !== undefined) {
        return value <= p.min;
      }
      return false;
    };

    // State -> DOM. Writing only when the text actually differs is what keeps
    // the caret still while the user types; the input event already left the
    // field holding what it should.
    scope.effect(() => {
      // Every source is read here, not peeked: a step or an api call that
      // changes the value without touching the draft must still reach the DOM,
      // and displayText() alone is deliberately non-subscribing.
      const p = props();
      const current = p.value !== undefined ? p.value : internal();
      const typed = draft();
      const text = typed === null ? formatValue(current) : typed;
      if (control && control.value !== text) {
        control.value = text;
      }
    });

    const isEditable = (): boolean => {
      const p = props.peek();
      return !p.disabled && !p.readOnly;
    };

    return {
      api: {
        value(): number | undefined {
          return readValue();
        },
        setValue(next: number | undefined) {
          const p = props.peek();
          if (p.disabled || p.readOnly) {
            return;
          }
          draft.set(null);
          report(next === undefined ? undefined : clampNumber(next, p.min, p.max));
        },
        step(steps: number) {
          stepBy(steps);
        },
        focus() {
          control?.focus();
        },
      },
      agent: {
        // Observation records the input's text (valueOf prefers the DOM value
        // over aria-valuenow), so state() is the same displayText the view
        // renders — synchronous with the signals, no flush needed.
        state: () => displayText(),
        restore(value) {
          const p = props.peek();
          if (p.disabled || p.readOnly) {
            return false;
          }
          const parsed = parseText(value);
          if (parsed === undefined) {
            return false;
          }
          draft.set(null);
          report(clampNumber(parsed, p.min, p.max));
          return true;
        },
      },
      mount(element) {
        control = element.querySelector("input") ?? undefined;
        if (control) {
          control.value = displayText();
        }
        const repeat = createRepeat({
          tick: (target) => {
            focusControl();
            stepBy(target.getAttribute("data-step") === "down" ? -1 : 1);
          },
        });
        const unbind: Array<() => void> = [];
        element.querySelectorAll("[data-step]").forEach((button) => {
          unbind.push(repeat.bind(button));
        });
        return () => {
          for (const release of unbind) {
            release();
          }
          repeat.dispose();
          control = undefined;
        };
      },
      view() {
        const p = props();
        const value = p.value ?? internal();
        const text = displayText();
        const canIncrease = !p.disabled && !p.readOnly && !atBound(1);
        const canDecrease = !p.disabled && !p.readOnly && !atBound(-1);
        // A hidden input is what makes the control submit with a form: the
        // visible field is a text input holding formatted text, and a form has
        // to receive the number the component reports, not the text on screen.
        const carrier = formValueCarrier({
          name: p.name,
          type: "hidden",
          value: value === undefined ? "" : formatValue(value),
          slot: "number-input-hidden-input",
        });
        return {
          tag: "div",
          attrs: {
            "data-slot": "number-input",
            "data-state": value === undefined ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-value": value === undefined ? "" : value,
          },
          children: [
            {
              tag: "div",
              // The visual control grouping: the field and its two step buttons
              // are one bordered control, and the reference names it separately
              // from the root so a host can style the frame without the label.
              attrs: { "data-part": "group", "data-slot": "number-input-group" },
              children: [
                {
                  tag: "input",
                  attrs: {
                    type: "text",
                    inputmode: "decimal",
                role: "spinbutton",
                value: text,
                "aria-valuemin": p.min,
                "aria-valuemax": p.max,
                "aria-valuenow": value,
                "aria-label": p.label || undefined,
                "aria-disabled": p.disabled ? "true" : undefined,
                "aria-readonly": p.readOnly ? "true" : undefined,
                autocomplete: "off",
                disabled: p.disabled ? true : undefined,
                readonly: p.readOnly ? true : undefined,
                "data-disabled": p.disabled ? "" : undefined,
                "data-readonly": p.readOnly ? "" : undefined,
                "data-slot": "number-input-control",
              },
              on: {
                focus: () => {
                  if (!control) {
                    return;
                  }
                  // Start the draft from what is on screen so focused typing is
                  // never reformatted mid-entry.
                  draft.set(control.value);
                },
                input: (event) => {
                  if (!(event.target instanceof HTMLInputElement)) {
                    return;
                  }
                  if (!isEditable()) {
                    return;
                  }
                  draft.set(event.target.value);
                },
                blur: () => {
                  commit();
                },
                keydown: (event) => {
                  if (!(event instanceof KeyboardEvent)) {
                    return;
                  }
                  if (event.key === "Enter") {
                    commit();
                    return;
                  }
                  if (!isEditable()) {
                    return;
                  }
                  const steps = event.shiftKey ? NUMBER_INPUT_BIG_STEPS : 1;
                  let handled = true;
                  if (event.key === "ArrowUp") {
                    stepBy(steps);
                  } else if (event.key === "ArrowDown") {
                    stepBy(-steps);
                  } else if (event.key === "PageUp") {
                    stepBy(NUMBER_INPUT_BIG_STEPS);
                  } else if (event.key === "PageDown") {
                    stepBy(-NUMBER_INPUT_BIG_STEPS);
                  } else if (event.key === "Home") {
                    handled = toEdge("min");
                  } else if (event.key === "End") {
                    handled = toEdge("max");
                  } else {
                    handled = false;
                  }
                  if (handled) {
                    // Arrow keys would otherwise move the caret inside the
                    // field; a spinbutton's arrows step instead.
                    event.preventDefault();
                  }
                },
              },
            },
            {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": "Decrease",
                disabled: canDecrease ? undefined : true,
                tabindex: "-1",
                "data-step": "down",
                "data-slot": "number-input-decrement",
              },
              on: {
                click: (event) => {
                  // A pointer press already stepped through the repeat
                  // behaviour; only keyboard and programmatic clicks
                  // (detail 0) arrive here.
                  if ((event as MouseEvent).detail !== 0) {
                    return;
                  }
                  event.preventDefault();
                  focusControl();
                  stepBy(-1);
                },
              },
              children: ["−"],
            },
            {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": "Increase",
                disabled: canIncrease ? undefined : true,
                tabindex: "-1",
                "data-step": "up",
                "data-slot": "number-input-increment",
              },
              on: {
                click: (event) => {
                  // A pointer press already stepped through the repeat
                  // behaviour; only keyboard and programmatic clicks
                  // (detail 0) arrive here.
                  if ((event as MouseEvent).detail !== 0) {
                    return;
                  }
                  event.preventDefault();
                  focusControl();
                  stepBy(1);
                },
              },
                  children: ["+"],
                },
              ],
            },
            ...(carrier === null
              ? []
              : [
                  {
                    tag: "input",
                    attrs: { ...carrier, "data-part": "input" },
                  },
                ]),
          ],
        };
      },
    };
  },
});