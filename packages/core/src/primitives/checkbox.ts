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
// Markup, in both shapes: `[data-slot="checkbox"]` is the drawn box and holds
// the `[data-indicator]` mark (and, in the native shape, the input that carries
// the state); the visible label is outside it, in the `label[data-slot="label"]`
// row. The stylesheet clamps the box, so text inside it would be clipped.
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
// computed from the first options and never written by `sync`): a root tag
// cannot change across patches without replacing the element and losing focus.
//
// `indeterminate` is not a plain controlled field. The host's prop is followed
// when it *changes* (`indeterminateSource` remembers the last one), while a
// toggle clears the mixed state locally.
//
// @stable

import { bindCheckboxInput } from "../bindings/checkbox-behavior";
import { bindFormCarrier, controlOf, formOf, registerControl, submitImplicitly } from "../bindings/form-carrier";
import { formValueCarrier } from "../foundation/forms";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** What `data-state` reports, in the vocabulary a stylesheet needs. */
export type PrimitiveCheckboxStateName = "checked" | "unchecked" | "indeterminate";

/** Why a checkbox's checked state changed. */
export type CheckboxChangeReason = "press" | "reset" | "imperative";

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
  /**
   * Reports the next checked state and why. `details.cancel()` keeps the
   * current state when the checkbox owns it.
   */
  onChange?: (checked: boolean, details: ChangeDetails<CheckboxChangeReason>) => void;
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
  /** Disabled by a fieldset around it. */
  formDisabled: boolean;
};

export type PrimitiveCheckboxApi = {
  /** Toggles it. With an event, the change reports a press that event caused. */
  toggle(event?: unknown): void;
  /** Applies a state the browser already produced (a native `change`). */
  setChecked(checked: boolean, event?: unknown): void;
  /** Returns to the default checked state, as a form reset does. */
  reset(): void;
  /** A fieldset around the checkbox disabled it, or enabled it again. */
  setFormDisabled(disabled: boolean): void;
  getChecked(): boolean;
  getIndeterminate(): boolean;
  /** Aliases of `getChecked` and `getIndeterminate`. */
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
  const disabled = state.disabled || state.formDisabled;
  return {
    type: "button",
    role: "checkbox",
    "data-slot": "checkbox",
    "aria-checked": state.indeterminate ? "mixed" : state.checked ? "true" : "false",
    // Inert on a `type=button`, written so a host may read them back.
    name: options.name || undefined,
    value: options.value || undefined,
    "aria-disabled": disabled ? "true" : undefined,
    // Focusable but not tabbable while disabled: a focused checkbox that becomes
    // disabled does not lose focus to the document body.
    tabindex: disabled ? -1 : 0,
    "data-state": name,
    "data-disabled": disabled ? "" : undefined,
    "data-readonly": state.readOnly ? "" : undefined,
    "data-invalid": state.invalid ? "" : undefined,
    "data-required": state.required ? "" : undefined,
    // Presence is the checked state, for the stylesheet's attribute selectors.
    "data-checked": state.checked ? "" : undefined,
    "data-unchecked": state.checked ? undefined : "",
    "data-indeterminate": state.indeterminate ? "" : undefined,
    "aria-readonly": state.readOnly ? "true" : undefined,
    "aria-invalid": state.invalid ? "true" : undefined,
  };
}

/**
 * The button shape's form input: hidden, checked with the checkbox, and
 * required with it, so the form submits and validates it as a native one.
 */
function carrierAttributes(
  state: PrimitiveCheckboxState,
  options: PrimitiveCheckboxOptions,
): Record<string, AttrValue> {
  const carrier = formValueCarrier({
    name: options.name ?? "",
    type: "checkbox",
    value: options.value || undefined,
    checked: state.checked,
    disabled: state.disabled,
    slot: "checkbox-input",
  });
  return {
    ...carrier,
    required: state.required ? true : undefined,
    form: options.form || undefined,
  } as Record<string, AttrValue>;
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

export const checkboxPrimitive = /* @__PURE__ */ definePrimitive<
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
  },
  controlled: ["checked"],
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
    formDisabled: false,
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
    const commit = (checked: boolean, reason: CheckboxChangeReason, event?: unknown): void => {
      const details = createDetails<CheckboxChangeReason>({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      emit("onChange", checked, details);
      if (!details.canceled) {
        set({ checked, indeterminate: false });
      }
    };
    const apply = (checked: boolean, event?: unknown): void => {
      if (options().disabled === true || options().readOnly === true || get().formDisabled) {
        return;
      }
      commit(checked, event === undefined ? "imperative" : "press", event);
    };
    return {
      toggle(event) {
        // A mixed checkbox becomes checked; it never becomes unchecked.
        apply(get().indeterminate ? true : !get().checked, event);
      },
      setChecked(checked, event) {
        apply(checked, event);
      },
      reset() {
        const initial = options().defaultChecked === true;
        if (options().checked === undefined && get().checked !== initial) {
          commit(initial, "reset");
        }
      },
      setFormDisabled(disabled) {
        if (get().formDisabled !== disabled) {
          set({ formDisabled: disabled });
        }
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
        click: (event) => ctx.api.toggle(event),
        keydown: (event) => {
          const key = inputKey(event);
          if (key === " " || key === "Spacebar") {
            preventInputDefault(event);
            ctx.api.toggle(event);
            return;
          }
          if (key === "Enter") {
            // Enter submits the form, as on a native checkbox, and never toggles.
            preventInputDefault(event);
            const target = (event as { target?: unknown }).target;
            if (target instanceof Element && (event as { repeat?: boolean }).repeat !== true) {
              submitImplicitly(formOf(target, options.form));
            }
          }
        },
      }),
      bind: (el, ctx) => registerControl(ctx.api, el),
    },
    // The native input: the element the browser toggles, so the listener reads
    // the value the DOM already produced instead of toggling again. In the
    // button shape, a named checkbox renders it hidden, as what the form submits.
    input: {
      tag: "input",
      when: (current) => !current.asButton || (options.name ?? "") !== "",
      state: (current) => ({
        checked: current.checked,
        indeterminate: current.indeterminate,
        disabled: current.disabled,
      }),
      attrs: (current): Record<string, AttrValue> =>
        current.asButton ? carrierAttributes(current, options) : {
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
      },
      on: (current, _options, ctx) => ({
        change: (event) => {
          if (current.asButton) {
            return;
          }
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
          ctx.api.toggle(event);
        },
      }),
      bind: (el, ctx) => {
        const offIndeterminate = bindCheckboxInput(el, ctx);
        // The native input is the control itself; the carrier sends focus to the button.
        const offCarrier = bindFormCarrier(el as HTMLInputElement, {
          focus: () => (controlOf(ctx.api) ?? el).focus(),
          reset: () => ctx.api.reset(),
          setFormDisabled: (disabled) => ctx.api.setFormDisabled(disabled),
        });
        return () => {
          offIndeterminate();
          offCarrier();
        };
      },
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
    actions: {
      toggle: {},
      setChecked: { args: { checked: "boolean" } },
    },
  },
});
