// A text input, on the headless kernel.
//
// The browser already owns typing, selection and the form value; this primitive
// adds only the contract around it — the mirrored attributes, the ARIA a host
// would otherwise repeat, and two extras: Escape-to-clear and
// Enter-as-a-callback.
//
// The value is a controlled field when the host supplies one, and the primitive
// keeps its own copy when it does not. The kernel's controlled latch (the
// `controlled` list in ../primitive) does the bookkeeping; `setValue` reports every change
// to `onChange` either way, so a controlled host that refuses a keystroke sees
// the DOM snap back to the prop it kept.
//
// Parts, and why the wrapper is the root rather than the control:
//
//   root       the wrapper `div[data-part="input-wrapper"]`. An input cannot
//              contain the clear button, so the wrapper is always the root and
//              `clearable` only decides whether `clear` exists. A host that
//              turns the prop on after mount then patches the tree instead of
//              asking the runtime for a different root tag.
//   control    the `input` itself.
//   clear      the clear button, `when` clearable and the value is not empty.
//   clear-icon the `span` inside it that carries the glyph. It is a part of its
//              own because the kernel has no content slot: the host
//              places the `×`, the primitive places the element.
//
// Element binding is the adapter's, not the kernel's (the kernel has no element
// ref): focusing the control after a clear, and restoring a controlled field's
// DOM value in Solid, are wrapper work.
//
// @stable

import { bindTextClear, bindTextControl } from "../bindings/text-field-behavior";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKey, preventInputDefault } from "../kernel/input";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import type { AttrValue } from "../description";

/**
 * Why a value changed: typing (`"input-change"`), a Clear part (`"clear-press"`),
 * Escape (`"escape-key"`), a form reset (`"reset"`) or a controller (`"imperative"`).
 * @stable
 */
export type InputChangeReason = "input-change" | "clear-press" | "escape-key" | "reset" | "imperative";

/** The request a clear or a set makes: why, and the event behind it. */
export type InputChangeRequest = {
  readonly reason?: InputChangeReason;
  readonly event?: unknown;
};

/** Copies the primitive's value back into the control, keeping the caret where it was. */
function restoreControl(
  el: {
    value: string;
    selectionStart: number | null;
    setSelectionRange?: (start: number, end: number) => void;
  },
  live: string,
): void {
  if (el.value === live) {
    return;
  }
  const before = el.value;
  const caret = el.selectionStart;
  el.value = live;
  // A date, time, email or number input has no selection, and setting one throws.
  if (caret !== null && el.setSelectionRange !== undefined) {
    const at = Math.max(0, caret - (before.length - live.length));
    el.setSelectionRange(at, at);
  }
}

/** The controls with an IME composition in progress. The IME owns their text until it ends. */
const composing = new WeakSet<object>();

/** The input types the component accepts, in its documented order. */
export const INPUT_TYPE_NAMES = [
  "text",
  "email",
  "password",
  "search",
  "tel",
  "url",
] as const;

export type PrimitiveInputType = (typeof INPUT_TYPE_NAMES)[number];

export type PrimitiveInputOptions = {
  /** Fewest characters the browser's validation accepts. 0 leaves it out. */
  minLength?: number;
  /** Most characters the control takes. 0 leaves it out. */
  maxLength?: number;
  /** Controlled value. Left out, the input keeps its own. */
  value?: string;
  /** Starting value when uncontrolled. */
  defaultValue?: string;
  type?: PrimitiveInputType;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  /** The value is known-good: the `data-valid` state. Invalid wins when both
   * are set. */
  valid?: boolean;
  name?: string;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  autocomplete?: string;
  inputMode?: string;
  id?: string;
  describedBy?: string;
  /** Adds a clear button (and Escape-to-clear) while the value is not empty. */
  clearable?: boolean;
  /**
   * Reports every value the field takes, with why it changed. `details.cancel()`
   * keeps the value as it was; a controlled host that does not update `value`
   * keeps it too.
   */
  onChange?: (value: string, details: ChangeDetails<InputChangeReason>) => void;
  /** Enter, with the value the host would submit. */
  onEnter?: (value: string) => void;
  /**
   * The clear button or Escape is about to empty a non-empty value.
   * `details.cancel()` keeps the value.
   */
  onClear?: (details: ChangeDetails<InputChangeReason>) => void;
};

/** The one fact the machine owns. Everything else is an option or is derived. */
export type PrimitiveInputState = {
  readonly value: string;
};

export type PrimitiveInputApi = {
  /** The value in effect: the host's when controlled, the primitive's own otherwise. */
  value(): string;
  /** Reports a value as the user typed it, or as a controller set it. */
  setValue(next: string, request?: InputChangeRequest): void;
  /** Clears a non-empty value, reporting it; a no-op while disabled or readOnly. */
  clear(request?: InputChangeRequest): void;
  /** Reports Enter with the current value. */
  enter(): void;
};

/** The part state a render function receives. */
export type InputPartState = {
  readonly value: string;
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly valid: boolean;
  readonly clearable: boolean;
  readonly type: PrimitiveInputType;
}

function partState(
  state: PrimitiveInputState,
  options: PrimitiveInputOptions,
): InputPartState {
  return {
    value: state.value,
    empty: state.value === "",
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    required: options.required === true,
    invalid: options.invalid === true,
    valid: options.valid === true,
    clearable: options.clearable === true,
    type: options.type ?? "text",
  };
}

/** The control's attributes, written here once. */
function controlAttributes(
  state: PrimitiveInputState,
  options: PrimitiveInputOptions,
): Record<string, AttrValue> {
  const empty = state.value === "";
  return {
    type: options.type ?? "text",
    value: state.value,
    placeholder: options.placeholder || undefined,
    disabled: options.disabled === true ? true : undefined,
    readonly: options.readOnly === true ? true : undefined,
    required: options.required === true ? true : undefined,
    name: options.name || undefined,
    id: options.id || undefined,
    autocomplete: options.autocomplete || undefined,
    inputmode: options.inputMode || undefined,
    minlength: options.minLength && options.minLength > 0 ? options.minLength : undefined,
    maxlength: options.maxLength && options.maxLength > 0 ? options.maxLength : undefined,
    "aria-label": options.label || undefined,
    "aria-invalid": options.invalid === true ? "true" : undefined,
    "aria-describedby": options.describedBy || undefined,
    "data-slot": "input",
    "data-state": empty ? "empty" : "filled",
    "data-disabled": options.disabled === true ? "" : undefined,
    "data-invalid": options.invalid === true ? "" : undefined,
    "data-valid": options.valid === true && options.invalid !== true ? "" : undefined,
    "data-readonly": options.readOnly === true ? "" : undefined,
    "data-required": options.required === true ? "" : undefined,
    "data-clearable": options.clearable === true ? "" : undefined,
  };
}

/** Reads and restores a target's string `value` without naming DOM classes. */
function targetStringValue(event: unknown): { target: { value: unknown }; text: string } | undefined {
  const target = (event as { target?: unknown } | null)?.target as { value?: unknown } | null;
  if (target === null || typeof target.value !== "string") {
    return undefined;
  }
  return { target: target as { value: unknown }, text: target.value };
}

export const inputPrimitive = definePrimitive<
  PrimitiveInputOptions,
  PrimitiveInputState,
  PrimitiveInputApi
>({
  name: "input",
  defaults: {
    defaultValue: "",
    type: "text",
    placeholder: "",
    disabled: false,
    readOnly: false,
    required: false,
    invalid: false,
    valid: false,
    name: "",
    label: "",
    autocomplete: "",
    inputMode: "",
    id: "",
    describedBy: "",
    clearable: false,
    minLength: 0,
    maxLength: 0,
  },
  options: {
    value: "string",
    defaultValue: "string",
    type: "string",
    placeholder: "string",
    disabled: "boolean",
    readOnly: "boolean",
    required: "boolean",
    invalid: "boolean",
    valid: "boolean",
    name: "string",
    label: "string",
    autocomplete: "string",
    inputMode: "string",
    id: "id",
    describedBy: "string",
    clearable: "boolean",
    minLength: "number",
    maxLength: "number",
    onChange: "callback",
    onEnter: "callback",
    onClear: "callback",
  },
  controlled: ["value"],
  // `defaultValue` seeds the state once and is never folded back in: a later
  // `defaultValue` is not a value the user has, so it must not overwrite one.
  state: (options) => ({ value: options.value ?? options.defaultValue ?? "" }),
  api: ({ get, set, options, emit }) => {
    // A canceled change leaves the state as it was; the control is restored from it.
    const report = (next: string, details: ChangeDetails<InputChangeReason>): void => {
      emit("onChange", next, details);
      if (!details.canceled) {
        set({ value: next });
      }
    };
    const detailsOf = (request: InputChangeRequest): ChangeDetails<InputChangeReason> =>
      createDetails<InputChangeReason>({
        reason: request.reason ?? "imperative",
        ...(request.event === undefined ? {} : { event: request.event }),
      });
    return {
      value() {
        return get().value;
      },
      setValue(next, request = {}) {
        report(next, detailsOf(request));
      },
      clear(request = {}) {
        const current = options();
        if (current.disabled === true || current.readOnly === true || get().value === "") {
          return;
        }
        const details = detailsOf(request);
        emit("onClear", details);
        if (!details.canceled) {
          report("", details);
        }
      },
      enter() {
        emit("onEnter", get().value);
      },
    };
  },
  slots: (_state, options): Record<
    string,
    SlotDefinition<PrimitiveInputOptions, PrimitiveInputState, PrimitiveInputApi>
  > => ({
    root: {
      tag: "div",
      selects: (current, opts) => [
        current.value === "",
        opts.disabled === true,
        opts.invalid === true,
        opts.valid === true,
        opts.clearable === true,
      ],
      state: (current) => partState(current, options),
      attrs: (current): Record<string, AttrValue> => {
        const empty = current.value === "";
        return {
          "data-part": "input-wrapper",
          // The wrapper groups the control with its clear button, so it carries
          // the input-group hook (its clear button alone is input-clear).
          "data-slot": "input-group",
          "data-state": empty ? "empty" : "filled",
          "data-disabled": options.disabled === true ? "" : undefined,
          "data-invalid": options.invalid === true ? "" : undefined,
          "data-valid": options.valid === true && options.invalid !== true ? "" : undefined,
          "data-clearable": options.clearable === true ? "" : undefined,
        };
      },
    },
    control: {
      tag: "input",
      selects: (current, opts) => [
        current.value,
        opts.type,
        opts.placeholder,
        opts.disabled,
        opts.readOnly,
        opts.required,
        opts.invalid,
        opts.valid,
        opts.name,
        opts.id,
        opts.autocomplete,
        opts.inputMode,
        opts.label,
        opts.describedBy,
        opts.clearable,
        opts.minLength,
        opts.maxLength,
      ],
      state: (current) => partState(current, options),
      attrs: (current) => controlAttributes(current, options),
      bind: bindTextControl,
      on: (_current, _options, ctx) => ({
        input: (event) => {
          const entry = targetStringValue(event);
          if (entry === undefined) {
            return;
          }
          ctx.api.setValue(entry.text, { reason: "input-change", event });
          // Mid-composition the IME owns the text; it goes back when composition ends.
          if (!composing.has(entry.target) && (event as InputEvent).isComposing !== true) {
            restoreControl(entry.target as never, ctx.api.value());
          }
        },
        compositionstart: (event) => {
          const target = (event as { target?: unknown } | null)?.target;
          if (typeof target === "object" && target !== null) {
            composing.add(target);
          }
        },
        compositionend: (event) => {
          const entry = targetStringValue(event);
          if (entry === undefined) {
            return;
          }
          composing.delete(entry.target);
          if (entry.text !== ctx.api.value()) {
            ctx.api.setValue(entry.text, { reason: "input-change", event });
          }
          restoreControl(entry.target as never, ctx.api.value());
        },
        keydown: (event) => {
          // A key pressed during composition belongs to the IME, so Enter and Escape wait for it.
          const native = event as KeyboardEvent;
          if (native.isComposing === true || native.keyCode === 229) {
            return;
          }
          const key = inputKey(event);
          if (key === "Enter") {
            ctx.api.enter();
            return;
          }
          if (key === "Escape" && options.clearable === true) {
            preventInputDefault(event);
            ctx.api.clear({ reason: "escape-key", event });
          }
        },
      }),
    },
    clear: {
      tag: "button",
      when: (current) => options.clearable === true && current.value !== "",
      selects: (current, opts) => [
        opts.clearable === true && current.value !== "",
        opts.disabled === true || opts.readOnly === true,
      ],
      state: (current) => ({
        value: current.value,
        disabled: options.disabled === true,
        readOnly: options.readOnly === true,
      }),
      attrs: (): Record<string, AttrValue> => ({
        type: "button",
        "aria-label": "Clear",
        "data-clear": "",
        "data-slot": "input-clear",
        disabled: options.disabled === true || options.readOnly === true ? true : undefined,
      }),
      bind: bindTextClear,
      on: (_current, _options, ctx) => ({
        click: (event) => {
          preventInputDefault(event);
          ctx.api.clear({ reason: "clear-press", event });
        },
      }),
    },
    "clear-icon": {
      tag: "span",
      when: (current) => options.clearable === true && current.value !== "",
      selects: (current, opts) => [opts.clearable === true && current.value !== ""],
      attrs: (): Record<string, AttrValue> => ({
        "aria-hidden": "true",
        "data-clear-icon": "",
      }),
    },
  }),
  agent: {
    actions: {
      setValue: { args: { value: "string" } },
      clear: {},
      enter: {},
    },
    contract: ({ api }) => ({
      state: () => api.value(),
      restore: (value) => {
        api.setValue(value);
        return true;
      },
    }),
  },
});
