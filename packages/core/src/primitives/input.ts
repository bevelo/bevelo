// A text input, on the headless kernel.
//
// The browser already owns typing, selection and the form value; this primitive
// adds only the contract around it — the mirrored attributes, the ARIA a host
// would otherwise repeat, and the two extras the kit promises: Escape-to-clear
// and Enter-as-a-callback.
//
// The value is a controlled field when the host supplies one, and the primitive
// keeps its own copy when it does not. The kernel's controlled latch
// (primitive.ts:296-306) does the bookkeeping; `setValue` reports every change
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
//              own because the kernel has no content slot (plan W1-14): the host
//              places the `×`, the primitive places the element.
//
// Element binding is the adapter's, not the kernel's (plan W1-11 has no element
// ref yet): focusing the control after a clear, and restoring a controlled
// field's DOM value in Solid, are wrapper work.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindTextClear, bindTextControl } from "../bindings/text-field-behavior";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKey, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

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
  /** The value is known-good: the reference's data-valid state. Invalid wins
   * when both are set. */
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
  /** Reports every value the field takes. */
  onChange?: (value: string) => void;
  /** Older name for `onChange`; folded by the kernel, one call per change. */
  onValueChange?: (value: string) => void;
  /** Enter, with the value the host would submit. */
  onEnter?: (value: string) => void;
  /** The clear button or Escape cleared a non-empty value. */
  onClear?: () => void;
};

/** The one fact the machine owns. Everything else is an option or is derived. */
export type PrimitiveInputState = {
  readonly value: string;
};

export type PrimitiveInputApi = {
  /** The value in effect: the host's when controlled, the primitive's own otherwise. */
  value(): string;
  /** Reports a value as the user typed it. */
  setValue(next: string): void;
  /** Clears a non-empty value, reporting it; a no-op while disabled or readOnly. */
  clear(): void;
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

/** The control's attributes: the view-based component's, written here once. */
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
    onChange: "callback",
    onValueChange: "callback",
    onEnter: "callback",
    onClear: "callback",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  // `defaultValue` seeds the state once and is never folded back in, exactly as
  // the view-based component's own signal was: a later `defaultValue` is not a
  // value the user has, so it must not overwrite one.
  state: (options) => ({ value: options.value ?? options.defaultValue ?? "" }),
  api: ({ get, set, options, emit }) => {
    const report = (next: string): void => {
      set({ value: next });
      emit("onChange", next);
    };
    return {
      value() {
        return get().value;
      },
      setValue(next) {
        report(next);
      },
      clear() {
        const current = options();
        if (current.disabled === true || current.readOnly === true || get().value === "") {
          return;
        }
        report("");
        emit("onClear");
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
          // The wrapper groups the control with its clear button, which is the
          // reference's input-group (its clear button alone is input-clear).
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
          ctx.api.setValue(entry.text);
          const live = ctx.api.value();
          if (entry.target.value !== live) {
            entry.target.value = live;
          }
        },
        keydown: (event) => {
          const key = inputKey(event);
          if (key === "Enter") {
            ctx.api.enter();
            return;
          }
          if (key === "Escape" && options.clearable === true) {
            preventInputDefault(event);
            ctx.api.clear();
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
          ctx.api.clear();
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
    actions: ["setValue", "clear", "enter"],
    contract: ({ api }) => ({
      state: () => api.value(),
      restore: (value) => {
        api.setValue(value);
        return true;
      },
    }),
  },
});
