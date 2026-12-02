// A checkbox primitive: two host shapes, one state machine.
//
// Native (`asButton` false): the browser owns the toggle, the form value and
// Space; the primitive reads the `change` event and keeps the `indeterminate`
// *property* in step (the adapter writes it — the kernel has no element).
//
// Button (`asButton` true): the primitive owns the toggle and its keyboard path,
// because a button's native activation would otherwise turn Enter into a toggle
// where APG says Space is the key.
//
// Markup, in both shapes, is the reference's: `[data-slot="checkbox"]` is the
// drawn box and holds the `[data-indicator]` mark (and, in the native shape, the
// input that carries the state); the visible label is outside it, in the
// `label[data-slot="label"]` row. The ported reference stylesheet clamps the box,
// so text inside it would be clipped.
//
// Parts, and why the shape-specific ones are separate (a kernel slot's tag is
// static, so one part cannot be a `span` in one shape and a `button` in the
// other):
//
//   root        the native box: `span[data-slot="checkbox"]`, the default shape.
//   control     the button box: `button[role="checkbox"]`.
//   input       the native input, the element that actually holds the state.
//   indicator   the drawn mark, the element a host may want to own.
//   label       the row around the box and the words, when `label` was given.
//   label-text  the span in that row that carries the words.
//
// `root` is the native box rather than the button so a composed surface that
// only names `root` gets the default shape; a button-shape composition names
// `control` as well. The wrapper below picks by shape.
//
// The shape is a creation-time choice (`state.asButton`, `state.labelled` are
// computed from the first options and never written by `sync`), the same rule the
// view-based component follows: a root tag cannot change across patches without
// replacing the element and losing focus.
//
// `indeterminate` is not a plain controlled field. The host's prop is followed
// when it *changes* (`indeterminateSource` remembers the last one), while a
// toggle clears the mixed state locally — the same bookkeeping the view-based
// component does with its `seenIndeterminate`.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindCheckboxInput } from "../bindings/checkbox-behavior";
import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** What `data-state` reports, in the vocabulary a stylesheet needs. */
export type PrimitiveCheckboxStateName = "checked" | "unchecked" | "indeterminate";

export type PrimitiveCheckboxOptions = {
  /** Controlled checked state. Left out, the checkbox keeps its own. */
  checked?: boolean;
  defaultChecked?: boolean;
  /** The mixed state; a property on the native input, never an attribute. */
  indeterminate?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  required?: boolean;
  /** Form field name. */
  name?: string;
  value?: string;
  /** Associates the native input with a form it is not inside. */
  form?: string;
  /** Visible text. Given at creation, the instance renders the label row. */
  label?: string;
  /** Render `button[role=checkbox]` instead of the native input. */
  renderAsButton?: boolean;
  /**
   * The host supplies its own mark content. A flag, not the content: the kernel
   * has no children, so the adapter puts the host's nodes inside `indicator`.
   */
  indicator?: boolean;
  /** Reports the next checked state. */
  onChange?: (checked: boolean) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onCheckedChange?: (checked: boolean) => void;
};

export type PrimitiveCheckboxState = {
  checked: boolean;
  indeterminate: boolean;
  disabled: boolean;
  readOnly: boolean;
  invalid: boolean;
  required: boolean;
  /** The shape this instance was created with. */
  asButton: boolean;
  /** Whether the instance was created with visible text. */
  labelled: boolean;
  /** The last `indeterminate` option this instance synced from. */
  indeterminateSource: boolean;
};

export type PrimitiveCheckboxApi = {
  toggle(): void;
  /** Applies a state the browser already produced (a native `change`). */
  setChecked(checked: boolean): void;
  getChecked(): boolean;
  getIndeterminate(): boolean;
  /** The view-based component's names. */
  checked(): boolean;
  indeterminate(): boolean;
};

export function checkboxStateName(state: PrimitiveCheckboxState): PrimitiveCheckboxStateName {
  return state.indeterminate ? "indeterminate" : state.checked ? "checked" : "unchecked";
}

/** The button-shape box: `button[role=checkbox]`, the control itself. */
function buttonAttributes(
  state: PrimitiveCheckboxState,
  options: PrimitiveCheckboxOptions,
): Record<string, AttrValue> {
  const name = checkboxStateName(state);
  return {
    type: "button",
    role: "checkbox",
    "data-slot": "checkbox",
    "aria-checked": state.indeterminate ? "mixed" : state.checked ? "true" : "false",
    // Dead props on a `type=button`, kept because the view-based component
    // renders them and a host may read them back.
    name: options.name || undefined,
    value: options.value || undefined,
    "aria-disabled": state.disabled ? "true" : undefined,
    // Focusable but not tabbable while disabled: a focused checkbox that becomes
    // disabled does not lose focus to the document body.
    tabindex: state.disabled ? -1 : 0,
    "data-state": name,
    "data-disabled": state.disabled ? "" : undefined,
    "data-readonly": state.readOnly ? "" : undefined,
    "data-invalid": state.invalid ? "" : undefined,
    "data-required": state.required ? "" : undefined,
    // The reference's checked vocabulary: presence is the state.
    "data-checked": state.checked ? "" : undefined,
    "data-unchecked": state.checked ? undefined : "",
    "data-indeterminate": state.indeterminate ? "" : undefined,
    "aria-readonly": state.readOnly ? "true" : undefined,
    "aria-invalid": state.invalid ? "true" : undefined,
  };
}

/** The native box: a plain span around the input and the mark. */
function boxAttributes(
  state: PrimitiveCheckboxState,
): Record<string, AttrValue> {
  return {
    "data-slot": "checkbox",
    "data-state": checkboxStateName(state),
    "data-disabled": state.disabled ? "" : undefined,
    "data-readonly": state.readOnly ? "" : undefined,
    "data-invalid": state.invalid ? "" : undefined,
    "data-required": state.required ? "" : undefined,
    "data-checked": state.checked && !state.indeterminate ? "" : undefined,
    "data-indeterminate": state.indeterminate ? "" : undefined,
  };
}

export const checkboxPrimitive = definePrimitive<
  PrimitiveCheckboxOptions,
  PrimitiveCheckboxState,
  PrimitiveCheckboxApi
>({
  name: "checkbox",
  defaults: {
    defaultChecked: false,
    indeterminate: false,
    disabled: false,
    readOnly: false,
    invalid: false,
    required: false,
    label: "",
    renderAsButton: false,
    indicator: false,
  },
  options: {
    checked: "boolean",
    defaultChecked: "boolean",
    indeterminate: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    required: "boolean",
    name: "string",
    value: "string",
    form: "string",
    label: "string",
    renderAsButton: "boolean",
    indicator: "boolean",
    onChange: "callback",
    onCheckedChange: "callback",
  },
  controlled: ["checked"],
  aliasedAs: { onChange: ["onCheckedChange"] },
  state: (options) => ({
    checked: options.checked ?? options.defaultChecked === true,
    indeterminate: options.indeterminate === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
    required: options.required === true,
    asButton: options.renderAsButton === true,
    labelled: (options.label ?? "") !== "",
    indeterminateSource: options.indeterminate === true,
  }),
  sync: (options, state) => {
    const synced = {
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      invalid: options.invalid === true,
      required: options.required === true,
    };
    const indeterminate = options.indeterminate === true;
    // Follow the prop only when it changed: a toggle clears the mixed state
    // locally, and the next update must not put it straight back.
    if (indeterminate !== state.indeterminateSource) {
      return { ...synced, indeterminate, indeterminateSource: indeterminate };
    }
    return synced;
  },
  api: ({ get, set, options, emit }) => {
    const apply = (checked: boolean): void => {
      if (options().disabled === true || options().readOnly === true) {
        return;
      }
      set({ checked, indeterminate: false });
      emit("onChange", checked);
    };
    return {
      toggle() {
        // A mixed checkbox becomes checked; it never becomes unchecked.
        apply(get().indeterminate ? true : !get().checked);
      },
      setChecked(checked) {
        apply(checked);
      },
      getChecked() {
        return get().checked;
      },
      getIndeterminate() {
        return get().indeterminate;
      },
      checked() {
        return get().checked;
      },
      indeterminate() {
        return get().indeterminate;
      },
    };
  },
  slots: (_state, options) => ({
    // The native box, the default shape.
    root: {
      tag: "span",
      when: (current) => !current.asButton,
      state: (current) => ({
        checked: current.checked,
        indeterminate: current.indeterminate,
        disabled: current.disabled,
        readOnly: current.readOnly,
        invalid: current.invalid,
        required: current.required,
        state: checkboxStateName(current),
      }),
      attrs: (current) => boxAttributes(current),
    },
    // The button box, the shape a host asks for.
    control: {
      tag: "button",
      role: "checkbox",
      when: (current) => current.asButton,
      state: (current) => ({
        checked: current.checked,
        indeterminate: current.indeterminate,
        disabled: current.disabled,
        readOnly: current.readOnly,
        invalid: current.invalid,
        required: current.required,
        state: checkboxStateName(current),
      }),
      attrs: (current) => buttonAttributes(current, options),
      on: (_current, _options, ctx) => ({
        click: () => ctx.api.toggle(),
        keydown: (event) => {
          const key = inputKey(event);
          if (key === " " || key === "Spacebar") {
            preventInputDefault(event);
            ctx.api.toggle();
            return;
          }
          if (key === "Enter") {
            // A button activates on Enter by default; a checkbox does not.
            preventInputDefault(event);
          }
        },
      }),
    },
    // The native input: the element the browser toggles, so the listener reads
    // the value the DOM already produced instead of toggling again.
    input: {
      tag: "input",
      when: (current) => !current.asButton,
      state: (current) => ({
        checked: current.checked,
        indeterminate: current.indeterminate,
        disabled: current.disabled,
      }),
      attrs: (current): Record<string, AttrValue> => ({
        type: "checkbox",
        "data-slot": "checkbox-input",
        checked: current.checked ? true : undefined,
        disabled: current.disabled ? true : undefined,
        required: current.required ? true : undefined,
        // A native checkbox has no readonly attribute; the ARIA state is the only
        // way to say it, and the change handler enforces it.
        "aria-readonly": current.readOnly ? "true" : undefined,
        "aria-invalid": current.invalid ? "true" : undefined,
        name: options.name || undefined,
        value: options.value || undefined,
        form: options.form || undefined,
        "data-state": checkboxStateName(current),
      }),
      on: (_current, _options, ctx) => ({
        change: () => {
          // A readonly checkbox refuses the edit. The adapter keeps the element
          // in step with the state, so the browser's flip is undone on the next
          // render.
          if (options.readOnly === true) {
            return;
          }
          // A native checkbox always flips, so the new value is the negation of
          // the state this instance renders — and that is a value the primitive
          // can trust, while `event.target.checked` is not: React's controlled
          // fields restore the DOM property as part of the same gesture, and an
          // adapter that attaches this listener after that restore would read the
          // old value back.
          ctx.api.toggle();
        },
      }),
      bind: (el, ctx) => bindCheckboxInput(el, ctx),
    },
    // The mark: the same element in both shapes, and the one a host may own.
    indicator: {
      tag: "span",
      state: (current) => ({ state: checkboxStateName(current) }),
      attrs: (current): Record<string, AttrValue> => ({
        "aria-hidden": "true",
        "data-indicator": "",
        "data-part": "indicator",
        "data-slot": "checkbox-indicator",
        "data-state": checkboxStateName(current),
      }),
    },
    // The row: the convenience shape. The box and the words are both inside it,
    // so a click on either reaches the control.
    label: {
      tag: "label",
      when: (current) => current.labelled,
      state: (current) => ({ state: checkboxStateName(current) }),
      attrs: (current) => ({
        "data-slot": "label",
        "data-state": checkboxStateName(current),
        "data-disabled": current.disabled ? "" : undefined,
      }),
    },
    "label-text": {
      tag: "span",
      when: (current) => current.labelled,
      state: () => ({ label: options.label ?? "" }),
      attrs: (): Record<string, AttrValue> => ({ "data-label": "" }),
    },
  }),
  agent: {
    actions: ["toggle", "setChecked"],
  },
});
