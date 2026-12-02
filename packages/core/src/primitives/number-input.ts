// A number input primitive: one text field with spinbutton semantics, plus two
// step buttons. No DOM, no focus, no timers.
//
// The browser's own `<input type=number>` is deliberately avoided. It hides its
// formatting rules, refuses to report what the user typed (its value is "" for
// anything it cannot parse), and its spinner is impossible to label. Here the
// text the user sees and the number the host gets are separate: while the field
// is focused it shows exactly what was typed (`draft`), and parsing, clamping and
// formatting happen at the commit points the spec names (blur, Enter, a step).
//
// Three things the view-based component did to elements are now adapter work,
// because the kernel has no element:
//
// - pressing and holding a step button repeated. The primitive still owns the
//   step (`api.step`); the adapter binds `createRepeat` to the button's ref and
//   calls it. The click listener ignores pointer presses (`detail !== 0`) for
//   exactly the same reason: the repeat already stepped.
// - stepping while the field was focused replaced its text. `step` clears the
//   draft, so the field shows the formatted number either way.
// - the agent contract read and restored the field text. `api.text`/`api.restore`
//   are that contract; registering it needs an element, so an adapter does that
//   (see the note in the plan: primitives have no agent registration yet).
//
// Bounds are optional. An unbounded input simply never disables its buttons and
// omits aria-valuemin/max, which is how the ARIA spec describes a spinbutton
// without a known range.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { NUMBER_INPUT_BIG_STEPS } from "./number-input-logic";
import { formValueCarrier } from "../foundation/forms";
import { clampNumber, decimalsOf, parseNumber, stepNumber } from "../foundation/number";
import { bindNumberInputControl, bindNumberInputStep } from "../bindings/text-field-behavior";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

export type PrimitiveNumberInputOptions = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: number;
  /** Starting value when uncontrolled. */
  defaultValue?: number;
  /** Lower bound; absent means unbounded. */
  min?: number;
  /** Upper bound; absent means unbounded. */
  max?: number;
  step?: number;
  /** Decimal places used to format; derived from step when absent. */
  precision?: number;
  disabled?: boolean;
  readOnly?: boolean;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  onChange?: (value: number | undefined) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: number | undefined) => void;
  /** Formats the committed value; pair it with parse. */
  format?: (value: number) => string;
  /** Parses typed text; returning undefined reports "no value". */
  parse?: (text: string) => number | undefined;
  /** Form field name; when present a hidden input submits the value. */
  name?: string;
};

export type PrimitiveNumberInputState = {
  /** The number in effect: the host's when controlled, the instance's otherwise. */
  value: number | undefined;
  /**
   * The text the user is editing, or null when the field shows the formatted
   * value. A draft is what keeps typing from being reformatted.
   */
  draft: string | null;
  disabled: boolean;
  readOnly: boolean;
};

export type PrimitiveNumberInputApi = {
  value(): number | undefined;
  /** Writes a number through the component's own path (clamped, reported). */
  setValue(next: number | undefined): void;
  /** Moves by `steps` steps of `step`; the repeat button calls this. */
  step(steps: number): void;
  /** The text the field shows — the agent contract's `state`. */
  text(): string;
  /** Writes a previous text back — the agent contract's `restore`. */
  restore(text: string): boolean;
  /** Records what the field currently shows as the draft (the focus listener). */
  beginDraft(): void;
  /** Records typed text. */
  setDraft(text: string): void;
  /** Settles the typed text: blur and Enter take this path. */
  commit(): void;
  /** The keyboard listener's movement: Arrow/Page keys, which is `step`. */
  nudge(steps: number): void;
  /** Moves to an edge; returns whether the edge exists (Home/End). */
  edge(which: "min" | "max"): boolean;
};

/** The decimal places this instance formats with. */
function precisionOf(options: PrimitiveNumberInputOptions): number {
  if (options.precision !== undefined) {
    return Math.max(0, Math.min(20, Math.trunc(options.precision)));
  }
  return Math.min(20, decimalsOf(options.step ?? 1));
}

function formatValue(
  value: number | undefined,
  options: PrimitiveNumberInputOptions,
): string {
  if (value === undefined) {
    return "";
  }
  if (options.format !== undefined) {
    try {
      return options.format(value);
    } catch {
      return String(value);
    }
  }
  return value.toFixed(precisionOf(options));
}

function parseText(
  text: string,
  options: PrimitiveNumberInputOptions,
): number | undefined {
  if (options.parse !== undefined) {
    try {
      return options.parse(text);
    } catch {
      return undefined;
    }
  }
  return parseNumber(text);
}

/** The text the field shows right now. */
function displayText(
  state: PrimitiveNumberInputState,
  options: PrimitiveNumberInputOptions,
): string {
  return state.draft === null ? formatValue(state.value, options) : state.draft;
}

/** The step a gesture uses: a finite positive step, or one. */
function stepSizeOf(options: PrimitiveNumberInputOptions): number {
  return Number.isFinite(options.step) && (options.step ?? 0) > 0 ? (options.step as number) : 1;
}

function atBound(
  state: PrimitiveNumberInputState,
  options: PrimitiveNumberInputOptions,
  direction: 1 | -1,
): boolean {
  const value = state.value;
  if (value === undefined) {
    return false;
  }
  if (direction > 0 && options.max !== undefined) {
    return value >= options.max;
  }
  if (direction < 0 && options.min !== undefined) {
    return value <= options.min;
  }
  return false;
}

function canStep(
  state: PrimitiveNumberInputState,
  options: PrimitiveNumberInputOptions,
  direction: 1 | -1,
): boolean {
  return !state.disabled && !state.readOnly && !atBound(state, options, direction);
}

export const numberInputPrimitive = definePrimitive<
  PrimitiveNumberInputOptions,
  PrimitiveNumberInputState,
  PrimitiveNumberInputApi
>({
  name: "number-input",
  defaults: {
    step: 1,
    disabled: false,
    readOnly: false,
    label: "",
    name: "",
  },
  options: {
    value: "number",
    defaultValue: "number",
    min: "number",
    max: "number",
    step: "number",
    precision: "number",
    disabled: "boolean",
    readOnly: "boolean",
    label: "string",
    onChange: "callback",
    onValueChange: "callback",
    format: "callback",
    parse: "callback",
    name: "string",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    value: options.value ?? options.defaultValue,
    draft: null,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
  }),
  sync: (options, state) => ({
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    // A host that cleared the draft through a re-render has nothing typed; a
    // value change arrives through the controlled fold after this.
    ...(options.value !== undefined && options.value !== state.value ? { draft: null } : {}),
  }),
  api: ({ get, set, options, emit }) => {
    /** Reports a value; emits only when it differs from the one in effect. */
    const report = (next: number | undefined): void => {
      if (!Object.is(get().value, next)) {
        set({ value: next });
        emit("onChange", next);
      }
    };

    const editable = (): boolean => !get().disabled && !get().readOnly;

    const commit = (): void => {
      const current = get();
      const typed = current.draft;
      if (typed === null) {
        // Nothing was typed (a step already settled the field), so there is
        // nothing to parse and no reason to report the value again.
        return;
      }
      const parsed = parseText(typed, options());
      const next =
        parsed === undefined ? undefined : clampNumber(parsed, options().min, options().max);
      set({ draft: null });
      report(next);
    };

    const stepBy = (steps: number): void => {
      const current = get();
      if (current.disabled || current.readOnly || !Number.isFinite(steps)) {
        return;
      }
      const step = stepSizeOf(options());
      const base =
        current.value === undefined
          ? clampNumber(0, options().min, options().max)
          : current.value;
      const next = stepNumber(base, step, steps, options().min, options().max);
      if (Object.is(next, current.value)) {
        return;
      }
      // A step settles the field: the draft is replaced by the formatted
      // number, so the user sees the result without losing the ability to type.
      set({ value: next, draft: null });
      emit("onChange", next);
    };

    /** Moves to whichever edge exists; returns whether it did. */
    const toEdge = (edge: "min" | "max"): boolean => {
      const current = get();
      if (current.disabled || current.readOnly) {
        return false;
      }
      const next = edge === "min" ? options().min : options().max;
      if (next === undefined) {
        return false;
      }
      // Settle the draft first, then report: `report` owns the value write and
      // the comparison, and writing it here would make every edge look unchanged.
      set({ draft: null });
      report(next);
      return true;
    };

    return {
      value() {
        return get().value;
      },
      setValue(next) {
        const current = get();
        if (current.disabled || current.readOnly) {
          return;
        }
        const clamped =
          next === undefined ? undefined : clampNumber(next, options().min, options().max);
        set({ draft: null });
        report(clamped);
      },
      step(steps) {
        stepBy(steps);
      },
      text() {
        return displayText(get(), options());
      },
      restore(text) {
        const current = get();
        if (current.disabled || current.readOnly) {
          return false;
        }
        const parsed = parseText(text, options());
        if (parsed === undefined) {
          return false;
        }
        set({ draft: null });
        report(clampNumber(parsed, options().min, options().max));
        return true;
      },
      beginDraft() {
        set({ draft: displayText(get(), options()) });
      },
      setDraft(text) {
        if (!editable()) {
          return;
        }
        set({ draft: text });
      },
      commit,
      // The keyboard listener needs the same movement a gesture makes.
      nudge(steps: number) {
        stepBy(steps);
      },
      edge(which: "min" | "max") {
        return toEdge(which);
      },
    };
  },
  slots: (_state, options): Record<string, SlotDefinition<
    PrimitiveNumberInputOptions,
    PrimitiveNumberInputState,
    PrimitiveNumberInputApi
  >> => {
    return {
      root: {
        tag: "div",
        selects: (current) => [current.value === undefined, current.disabled, current.readOnly, current.value],
        state: (current) => ({
          value: current.value,
          empty: current.value === undefined,
          disabled: current.disabled,
          readOnly: current.readOnly,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          "data-slot": "number-input",
          "data-state": current.value === undefined ? "empty" : "filled",
          "data-disabled": current.disabled ? "" : undefined,
          "data-readonly": current.readOnly ? "" : undefined,
          "data-value": current.value === undefined ? "" : current.value,
        }),
      },
      // The visual control grouping: the field and its two step buttons are one
      // bordered control, and the reference names it separately from the root so
      // a host can style the frame without the label.
      group: {
        tag: "div",
        selects: () => [],
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "group",
          "data-slot": "number-input-group",
        }),
      },
      // The visible field: a text input with spinbutton semantics, not a number
      // input, so the text the user typed is what it holds.
      control: {
        tag: "input",
        role: "spinbutton",
        selects: (current, opts) => [
          displayText(current, opts),
          current.value,
          opts.min,
          opts.max,
          opts.label,
          current.disabled,
          current.readOnly,
        ],
        state: (current) => ({
          text: displayText(current, options),
          value: current.value,
          empty: current.value === undefined,
          disabled: current.disabled,
          readOnly: current.readOnly,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          type: "text",
          inputmode: "decimal",
          role: "spinbutton",
          value: displayText(current, options),
          "aria-valuemin": options.min,
          "aria-valuemax": options.max,
          "aria-valuenow": current.value,
          "aria-label": (options.label ?? "") || undefined,
          "aria-disabled": current.disabled ? "true" : undefined,
          "aria-readonly": current.readOnly ? "true" : undefined,
          autocomplete: "off",
          disabled: current.disabled ? true : undefined,
          readonly: current.readOnly ? true : undefined,
          "data-disabled": current.disabled ? "" : undefined,
          "data-readonly": current.readOnly ? "" : undefined,
          "data-slot": "number-input-control",
        }),
        bind: bindNumberInputControl,
        on: (_current, _options, ctx) => ({
          focus: () => {
            // Start the draft from what is on screen so focused typing is never
            // reformatted mid-entry.
            ctx.api.beginDraft();
          },
          input: (event) => {
            const target = event.target as { value?: unknown } | null;
            if (target === null || typeof target.value !== "string") {
              return;
            }
            ctx.api.setDraft(target.value);
          },
          blur: () => {
            ctx.api.commit();
          },
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke === undefined) {
              return;
            }
            const key = stroke.key;
            if (key === "Enter") {
              ctx.api.commit();
              return;
            }
            if (ctx.state.disabled || ctx.state.readOnly) {
              return;
            }
            const big = stroke.shiftKey;
            let handled = true;
            if (key === "ArrowUp") {
              ctx.api.nudge(big ? NUMBER_INPUT_BIG_STEPS : 1);
            } else if (key === "ArrowDown") {
              ctx.api.nudge(big ? -NUMBER_INPUT_BIG_STEPS : -1);
            } else if (key === "PageUp") {
              ctx.api.nudge(NUMBER_INPUT_BIG_STEPS);
            } else if (key === "PageDown") {
              ctx.api.nudge(-NUMBER_INPUT_BIG_STEPS);
            } else if (key === "Home") {
              handled = ctx.api.edge("min");
            } else if (key === "End") {
              handled = ctx.api.edge("max");
            } else {
              handled = false;
            }
            if (handled) {
              // Arrow keys would otherwise move the caret inside the field; a
              // spinbutton's arrows step instead.
              preventInputDefault(event);
            }
          },
        }),
      },
      // The two step buttons. A pointer press steps through the adapter's
      // repeat; only keyboard and programmatic clicks (detail 0) arrive here.
      decrement: {
        tag: "button",
        selects: (current, opts) => [
          current.disabled,
          current.readOnly,
          canStep(current, opts, -1),
        ],
        state: (current) => ({
          disabled: current.disabled,
          readOnly: current.readOnly,
          canStep: canStep(current, options, -1),
        }),
        attrs: (current): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Decrease",
          disabled: canStep(current, options, -1) ? undefined : true,
          tabindex: "-1",
          "data-step": "down",
          "data-slot": "number-input-decrement",
        }),
        bind: bindNumberInputStep,
        on: (_current, _options, ctx) => ({
          click: (event) => {
            if ((event as { detail?: unknown }).detail !== 0) {
              return;
            }
            preventInputDefault(event);
            ctx.api.step(-1);
          },
        }),
      },
      increment: {
        tag: "button",
        selects: (current, opts) => [
          current.disabled,
          current.readOnly,
          canStep(current, opts, 1),
        ],
        state: (current) => ({
          disabled: current.disabled,
          readOnly: current.readOnly,
          canStep: canStep(current, options, 1),
        }),
        attrs: (current): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Increase",
          disabled: canStep(current, options, 1) ? undefined : true,
          tabindex: "-1",
          "data-step": "up",
          "data-slot": "number-input-increment",
        }),
        bind: bindNumberInputStep,
        on: (_current, _options, ctx) => ({
          click: (event) => {
            if ((event as { detail?: unknown }).detail !== 0) {
              return;
            }
            preventInputDefault(event);
            ctx.api.step(1);
          },
        }),
      },
      // The form value carrier: the visible field holds formatted text, and a
      // form has to receive the number the component reports.
      input: {
        tag: "input",
        when: () => (options.name ?? "") !== "",
        selects: (current, opts) => [
          (opts.name ?? "") !== "",
          opts.name,
          current.value,
        ],
        attrs: (current): Record<string, AttrValue> => {
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "hidden",
            value: current.value === undefined ? "" : formatValue(current.value, options),
            slot: "number-input-hidden-input",
          });
          return { ...(carrier ?? {}), "data-part": "input" } as Record<string, AttrValue>;
        },
      },
    };
  },
  agent: {
    actions: ["setValue", "step", "restore"],
    contract: ({ api }) => ({
      state: () => api.text(),
      restore: (value) => api.restore(value),
    }),
  },
});
