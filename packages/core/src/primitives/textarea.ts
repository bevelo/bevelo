// A textarea: the input primitive's contract around a multi-line control.
//
// What is different in the DOM, and therefore here:
//
// - the value is a *property*, not an attribute (the element's text content is
//   only the default value). The kernel still publishes it as the control's
//   `value` attribute, which both adapters write as the live property — that is
//   the same contract the input part has.
// - the height can be a function of the content, and the resize handle is a CSS
//   property with no attribute equivalent. Both are measurements, so they are
//   the adapter's (the kernel has no element binding): the
//   wrapper measures `scrollHeight` and writes `style.resize` on the element it
//   owns.
//
// The wrapper/root split is the input's: the root is always the wrapper `div`,
// so `clearable` and `showCount` decide whether a child exists, never what the
// root tag is. A host that turns either on after mount patches the tree instead
// of replacing a focused element.
//
// Parts: root, control, counter (`when` showCount), clear and clear-icon
// (`when` clearable and non-empty). The counter's text and the clear button's
// accessible name are the wrapper's to place; the primitive publishes the
// element and the facts a render function reads.
//
// @stable

import { bindTextClear, bindTextControl } from "../bindings/text-field-behavior";
import { settleTypedText, trackComposition } from "../bindings/typed-text";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKey, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";
import { inputKeyStroke, inputTarget, isApplePlatform } from "../kernel/input";
import type { InputKeyStroke } from "../kernel/input";

/** Whether a keystroke is the submit shortcut: plain Enter for "enter", Mod+Enter for "mod+enter". */
function submitsOnKey(shortcut: string | undefined, stroke: InputKeyStroke | undefined): boolean {
  if (stroke === undefined || stroke.key !== "Enter") {
    return false;
  }
  const mod = isApplePlatform() ? stroke.metaKey : stroke.ctrlKey;
  if (shortcut === "enter") {
    return !stroke.shiftKey && !mod && !stroke.altKey;
  }
  if (shortcut === "mod+enter") {
    return mod && !stroke.shiftKey;
  }
  return false;
}

/** The resize handles the component accepts, in its documented order. */
export const TEXTAREA_RESIZE_NAMES = ["none", "vertical", "horizontal", "both"] as const;

export type PrimitiveTextareaResize = (typeof TEXTAREA_RESIZE_NAMES)[number];

export type PrimitiveTextareaOptions = {
  /** Controlled value. Left out, the textarea keeps its own. */
  value?: string;
  defaultValue?: string;
  rows?: number;
  /** 0 leaves the browser's own width in charge. */
  cols?: number;
  resize?: PrimitiveTextareaResize;
  /** 0 means no limit, as in HTML. */
  maxLength?: number;
  /** Renders a live character count. */
  showCount?: boolean;
  /** Fits the control to its content; measured by the adapter. */
  autoResize?: boolean;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  /** The value is known-good. Invalid wins when both are set. */
  valid?: boolean;
  name?: string;
  label?: string;
  autocomplete?: string;
  inputMode?: string;
  id?: string;
  describedBy?: string;
  clearable?: boolean;
  /** Accessible name of the clear button. */
  clearLabel?: string;
  /** Which keys submit: "enter" (Shift+Enter starts a new line) or "mod+enter" (Enter starts a new line). Left out, Enter only reports. */
  submitShortcut?: "enter" | "mod+enter";
  /** Reports every value the field takes. */
  onChange?: (value: string) => void;
  /** Enter, with the value the host would submit. The newline is the user's. */
  onEnter?: (value: string) => void;
  /** The clear button or Escape cleared a non-empty value. */
  onClear?: () => void;
};

export type PrimitiveTextareaState = {
  readonly value: string;
  readonly resize?: PrimitiveTextareaResize;
  readonly autoResize?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly clearable?: boolean;
};

export type PrimitiveTextareaApi = {
  value(): string;
  setValue(next: string): void;
  clear(): void;
  enter(): void;
};

/** The part state a render function receives. */
export type TextareaPartState = {
  readonly value: string;
  readonly empty: boolean;
  readonly count: number;
  readonly over: boolean;
  readonly maxLength: number;
  readonly rows: number;
  readonly cols: number;
  readonly resize: PrimitiveTextareaResize;
  readonly showCount: boolean;
  readonly autoResize: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly valid: boolean;
  readonly clearable: boolean;
}

function partState(
  state: PrimitiveTextareaState,
  options: PrimitiveTextareaOptions,
): TextareaPartState {
  const count = state.value.length;
  const maxLength = options.maxLength ?? 0;
  return {
    value: state.value,
    empty: state.value === "",
    count,
    over: maxLength > 0 && count > maxLength,
    maxLength,
    rows: options.rows ?? 2,
    cols: options.cols ?? 0,
    resize: options.resize ?? "vertical",
    showCount: options.showCount === true,
    autoResize: options.autoResize === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    required: options.required === true,
    invalid: options.invalid === true,
    valid: options.valid === true,
    clearable: options.clearable === true,
  };
}

function controlAttributes(
  state: PrimitiveTextareaState,
  options: PrimitiveTextareaOptions,
): Record<string, AttrValue> {
  const empty = state.value === "";
  const maxLength = options.maxLength ?? 0;
  const cols = options.cols ?? 0;
  return {
    "data-slot": "textarea",
    rows: options.rows ?? 2,
    cols: cols > 0 ? cols : undefined,
    maxlength: maxLength > 0 ? maxLength : undefined,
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
    "data-state": empty ? "empty" : "filled",
    "data-disabled": options.disabled === true ? "" : undefined,
    "data-invalid": options.invalid === true ? "" : undefined,
    "data-valid": options.valid === true && options.invalid !== true ? "" : undefined,
    "data-readonly": options.readOnly === true ? "" : undefined,
    "data-required": options.required === true ? "" : undefined,
    "data-resize": options.resize ?? "vertical",
    "data-autoresize": options.autoResize === true ? "" : undefined,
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

export const textareaPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveTextareaOptions,
  PrimitiveTextareaState,
  PrimitiveTextareaApi
>({
  name: "textarea",
  defaults: {
    defaultValue: "",
    rows: 2,
    cols: 0,
    resize: "vertical",
    maxLength: 0,
    showCount: false,
    autoResize: false,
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
    clearLabel: "Clear",
  },
  options: {
    value: "string",
    defaultValue: "string",
    rows: "number",
    cols: "number",
    resize: "string",
    maxLength: "number",
    showCount: "boolean",
    autoResize: "boolean",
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
    clearLabel: "string",
    submitShortcut: "string",
    onChange: "callback",
    onEnter: "callback",
    onClear: "callback",
  },
  controlled: ["value"],
  // `defaultValue` seeds the state once, exactly as the input's does.
  state: (options) => ({
    value: options.value ?? options.defaultValue ?? "",
    resize: options.resize ?? "vertical",
    autoResize: options.autoResize === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    clearable: options.clearable === true,
  }),
  sync: (options) => ({
    resize: options.resize ?? "vertical",
    autoResize: options.autoResize === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    clearable: options.clearable === true,
  }),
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
    SlotDefinition<PrimitiveTextareaOptions, PrimitiveTextareaState, PrimitiveTextareaApi>
  > => ({
    root: {
      tag: "div",
      selects: (current, opts) => [
        current.value === "",
        opts.disabled === true,
        opts.invalid === true,
        opts.valid === true,
        opts.showCount === true,
        opts.clearable === true,
      ],
      state: (current) => partState(current, options),
      attrs: (current): Record<string, AttrValue> => {
        const empty = current.value === "";
        return {
          "data-part": "textarea-wrapper",
          "data-state": empty ? "empty" : "filled",
          "data-disabled": options.disabled === true ? "" : undefined,
          "data-invalid": options.invalid === true ? "" : undefined,
          "data-valid": options.valid === true && options.invalid !== true ? "" : undefined,
          "data-count": options.showCount === true ? "" : undefined,
          "data-clearable": options.clearable === true ? "" : undefined,
        };
      },
    },
    control: {
      tag: "textarea",
      selects: (current, opts) => [
        current.value,
        opts.rows,
        opts.cols,
        opts.maxLength,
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
        opts.resize,
        opts.autoResize,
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
          settleTypedText(entry.target, event, ctx.api.value, options.value !== undefined);
        },
        compositionstart: trackComposition,
        compositionend: (event) => {
          const entry = targetStringValue(event);
          if (entry === undefined) {
            return;
          }
          trackComposition(event);
          if (entry.text !== ctx.api.value()) {
            ctx.api.setValue(entry.text);
          }
          settleTypedText(entry.target, event, ctx.api.value, options.value !== undefined);
        },
        keydown: (event) => {
          const key = inputKey(event);
          if (key === "Enter") {
            // An Enter that confirms an input method's composition is the IME's, not the user's.
            if ((event as { isComposing?: unknown }).isComposing === true) {
              return;
            }
            ctx.api.enter();
            // A textarea's newline is the user's, unless this Enter is the submit shortcut.
            if (submitsOnKey(options.submitShortcut, inputKeyStroke(event))) {
              preventInputDefault(event);
              (inputTarget(event) as { form?: { requestSubmit?: () => void } | null } | null)?.form?.requestSubmit?.();
            }
            return;
          }
          if (key === "Escape" && options.clearable === true) {
            preventInputDefault(event);
            ctx.api.clear();
          }
        },
      }),
    },
    counter: {
      tag: "span",
      when: () => options.showCount === true,
      selects: (current, opts) => [
        opts.showCount === true,
        current.value.length,
        opts.maxLength,
      ],
      state: (current) => {
        const typed = partState(current, options);
        return {
          count: typed.count,
          over: typed.over,
          maxLength: typed.maxLength,
          text: typed.maxLength > 0
            ? `${typed.count} / ${typed.maxLength}`
            : String(typed.count),
        };
      },
      attrs: (current): Record<string, AttrValue> => {
        const maxLength = options.maxLength ?? 0;
        return {
          "aria-live": "polite",
          "data-count": "",
          "data-over": maxLength > 0 && current.value.length > maxLength ? "" : undefined,
        };
      },
    },
    clear: {
      tag: "button",
      when: (current) => options.clearable === true && current.value !== "",
      selects: (current, opts) => [
        opts.clearable === true && current.value !== "",
        opts.clearLabel,
        opts.disabled === true || opts.readOnly === true,
      ],
      state: (current) => ({
        value: current.value,
        disabled: options.disabled === true,
        readOnly: options.readOnly === true,
      }),
      attrs: (): Record<string, AttrValue> => ({
        type: "button",
        // An empty override would leave the control unnamed; the default word
        // is a better fallback than no name at all.
        "aria-label": options.clearLabel || "Clear",
        "data-clear": "",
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
