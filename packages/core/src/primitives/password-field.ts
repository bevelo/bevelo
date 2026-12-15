// A password field the host composes from a text input and a toggle that shows
// and hides it.
//
// The primitive keeps the value, whether the password is shown, Caps Lock and
// the disabled facts, and reports a show or hide with a reason the host can
// cancel. The DOM work (switching the field's type without losing the caret,
// bringing focus back after a pointer press, hiding the password before a form
// submits, a reset or the page is hidden, and a disabled fieldset) is in
// ../bindings/password-field.
//
// @internal — the React password input's primitive; not a public subpath.

import { activateOtherButton, buttonElementAttrs, buttonElementOf } from "../bindings/button-element";
import type { ButtonElement } from "../bindings/button-element";
import { bindPasswordFieldControl, focusPasswordField, pressPasswordToggle } from "../bindings/password-field";
import type { AttrValue } from "../description";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { inputModifierState, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { passwordStrengthOf } from "./password-input";

/** Why the password is shown or hidden. */
export type PasswordVisibleChangeReason = "toggle-press" | "form-submit" | "reset" | "page-hide" | "imperative";

/** What `onVisibleChange` receives after the next visibility. `cancel()` keeps it as it was. */
export type PasswordVisibleChangeDetails = ChangeDetails<PasswordVisibleChangeReason>;

/** Options for a show or hide from outside the field. */
export type PasswordVisibleSetOptions = {
  readonly reason?: PasswordVisibleChangeReason | undefined;
  readonly event?: unknown;
};

export type PrimitivePasswordFieldOptions = {
  /** The password, for a controlled field. */
  value?: string;
  /** The password an uncontrolled field starts with. A form reset returns to it. */
  defaultValue?: string;
  /** Whether the password is shown, for a controlled field. */
  visible?: boolean;
  /** Whether the password is shown at first. */
  defaultVisible?: boolean;
  /** What password managers fill in: `current-password` to sign in, `new-password` to choose one. */
  autoComplete?: string;
  /** The name the password submits under. */
  name?: string;
  /** The id of a form elsewhere in the page the field belongs to. */
  form?: string;
  required?: boolean;
  /** Disables the field and the toggle. */
  disabled?: boolean;
  /** The field can't change, but the toggle still shows and hides it. */
  readOnly?: boolean;
  /** Marks the field `aria-invalid`. */
  invalid?: boolean;
  /** The field's id, which the toggle's `aria-controls` names. */
  id?: string;
  /** Every value the field takes. */
  onChange?: (value: string) => void;
  /** Every show or hide: the toggle, a form submit or reset, the page hiding, or a write from code. */
  onVisibleChange?: (visible: boolean, details: PasswordVisibleChangeDetails) => void;
};

export type PrimitivePasswordFieldState = {
  value: string;
  /** What a form reset returns to. */
  initial: string;
  visible: boolean;
  /** Whether Caps Lock is on while the field has focus. */
  capsLock: boolean;
  /** Disabled by a `<fieldset>` around the field. */
  formDisabled: boolean;
  /** What the toggle is rendered as, once it has bound. */
  toggleElement: ButtonElement;
};

export type PrimitivePasswordFieldApi = {
  getValue(): string;
  /** Reports a value as the user typed it. */
  setValue(value: string): void;
  clear(): void;
  isVisible(): boolean;
  /** Shows or hides the password. False when canceled or unchanged. */
  setVisible(visible: boolean, options?: PasswordVisibleSetOptions): boolean;
  /** Shows a hidden password and hides a shown one. False when canceled. */
  toggleVisible(options?: PasswordVisibleSetOptions): boolean;
  /** Moves focus to the field. */
  focus(): void;
  setCapsLock(on: boolean): void;
  /** Reads Caps Lock off a key or mouse event; a no-op for an event that cannot answer. */
  readCapsLock(event: unknown): void;
  /** Records whether a `<fieldset>` around the field disables it. */
  setFormDisabled(disabled: boolean): void;
  /** Records what the toggle is rendered as. */
  setToggleElement(element: ButtonElement): void;
};

/** What render functions and state-based class names receive. */
export type PasswordFieldPartState = {
  readonly visible: boolean;
  readonly capsLock: boolean;
  readonly filled: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  /** The same as `visible`. */
  readonly shown: boolean;
  /** How strong the password looks, 0 to 4. */
  readonly strength: number;
};

const flag = (on: boolean): "" | undefined => (on ? "" : undefined);

const isDisabled = (state: PrimitivePasswordFieldState, options: PrimitivePasswordFieldOptions): boolean =>
  options.disabled === true || state.formDisabled;

function partState(state: PrimitivePasswordFieldState, options: PrimitivePasswordFieldOptions): PasswordFieldPartState {
  return {
    visible: state.visible,
    capsLock: state.capsLock,
    filled: state.value !== "",
    disabled: isDisabled(state, options),
    readOnly: options.readOnly === true,
    required: options.required === true,
    shown: state.visible,
    strength: passwordStrengthOf(state.value),
  };
}

function stateFlags(state: PrimitivePasswordFieldState, options: PrimitivePasswordFieldOptions): Record<string, AttrValue> {
  return {
    "data-visible": flag(state.visible),
    "data-capslock": flag(state.capsLock),
    "data-filled": flag(state.value !== ""),
    "data-disabled": flag(isDisabled(state, options)),
    "data-readonly": flag(options.readOnly === true),
    "data-required": flag(options.required === true),
  };
}

const nonEmpty = (value: string | undefined): string | undefined => (value === undefined || value === "" ? undefined : value);

type Slots = Record<string, SlotDefinition<PrimitivePasswordFieldOptions, PrimitivePasswordFieldState, PrimitivePasswordFieldApi>>;

export const passwordFieldPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitivePasswordFieldOptions,
  PrimitivePasswordFieldState,
  PrimitivePasswordFieldApi
>({
  name: "password-input",
  defaults: {
    autoComplete: "current-password",
    disabled: false,
    readOnly: false,
    required: false,
    invalid: false,
    name: "",
    form: "",
    id: "",
  },
  options: {
    value: "string",
    defaultValue: "string",
    visible: "boolean",
    defaultVisible: "boolean",
    autoComplete: "string",
    name: "string",
    form: "string",
    required: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    id: "string",
    onChange: "callback",
    onVisibleChange: "callback",
  },
  controlled: ["value", "visible"],
  state: (options) => ({
    value: options.value ?? options.defaultValue ?? "",
    initial: options.defaultValue ?? "",
    visible: options.visible ?? options.defaultVisible === true,
    capsLock: false,
    formDisabled: false,
    toggleElement: "button",
  }),
  sync: (options) => (options.defaultValue === undefined ? {} : { initial: options.defaultValue }),
  api: ({ get, set, emit }) => {
    const setVisible = (visible: boolean, given?: PasswordVisibleSetOptions): boolean => {
      if (get().visible === visible) {
        return false;
      }
      const details = createDetails<PasswordVisibleChangeReason>({
        reason: given?.reason ?? "imperative",
        ...(given?.event === undefined ? {} : { event: given.event }),
      });
      emit("onVisibleChange", visible, details);
      if (details.canceled) {
        return false;
      }
      set({ visible });
      return true;
    };
    const setValue = (value: string): void => {
      if (value === get().value) {
        return;
      }
      emit("onChange", value);
      set({ value });
    };
    const setCapsLock = (on: boolean): void => {
      if (get().capsLock !== on) {
        set({ capsLock: on });
      }
    };
    const api: PrimitivePasswordFieldApi = {
      getValue: () => get().value,
      setValue,
      clear: () => setValue(""),
      isVisible: () => get().visible,
      setVisible,
      toggleVisible: (given) => setVisible(!get().visible, given),
      focus: () => focusPasswordField(api),
      setCapsLock,
      readCapsLock: (event) => {
        const on = inputModifierState(event, "CapsLock");
        if (on !== undefined) {
          setCapsLock(on);
        }
      },
      setFormDisabled: (formDisabled) => {
        if (get().formDisabled !== formDisabled) {
          set({ formDisabled });
        }
      },
      setToggleElement: (toggleElement) => {
        if (get().toggleElement !== toggleElement) {
          set({ toggleElement });
        }
      },
    };
    return api;
  },
  slots: (): Slots => ({
    root: {
      tag: "div",
      state: partState,
      attrs: (state, options) => ({
        "data-slot": "password-input",
        ...stateFlags(state, options),
      }),
    },
    control: {
      tag: "input",
      state: partState,
      attrs: (state, options) => ({
        type: state.visible ? "text" : "password",
        value: state.value,
        id: nonEmpty(options.id),
        name: nonEmpty(options.name),
        form: nonEmpty(options.form),
        autocomplete: nonEmpty(options.autoComplete),
        // A shown password is plain text: never send it to a spellchecking
        // service, and never let the keyboard correct or capitalize it.
        autocapitalize: "off",
        autocorrect: "off",
        spellcheck: "false",
        required: options.required === true ? true : undefined,
        disabled: options.disabled === true ? true : undefined,
        readonly: options.readOnly === true ? true : undefined,
        "aria-invalid": options.invalid === true ? "true" : undefined,
        ...stateFlags(state, options),
        "data-part": "input",
        "data-slot": "password-input-control",
      }),
      on: (_state, _options, ctx) => ({
        keydown: (event) => ctx.api.readCapsLock(event),
        keyup: (event) => ctx.api.readCapsLock(event),
        // A mouse event carries modifier state too, so a click into the field
        // shows the warning before any key.
        mousedown: (event) => ctx.api.readCapsLock(event),
        input: (event) => {
          const target = event.target as { value?: unknown } | null;
          if (target !== null && typeof target.value === "string") {
            ctx.api.setValue(target.value);
          }
        },
      }),
      bind: (el, ctx) => bindPasswordFieldControl(el, ctx),
    },
    toggle: {
      tag: "button",
      state: partState,
      attrs: (state, options) =>
        buttonElementAttrs(
          {
            // Never a submit button: Enter in the field submits the form, it doesn't press the toggle.
            type: "button",
            "aria-pressed": state.visible ? "true" : "false",
            "aria-controls": nonEmpty(options.id),
            disabled: isDisabled(state, options) ? true : undefined,
            ...stateFlags(state, options),
            "data-part": "toggle",
            "data-slot": "password-input-toggle",
          },
          state.toggleElement,
          { disabled: isDisabled(state, options) },
        ),
      on: (state, options, ctx) => ({
        // Focus stays in the field, so the caret, the selection and the
        // on-screen keyboard stay where they are.
        mousedown: (event) => {
          if ((event as MouseEvent).button === 0) {
            preventInputDefault(event);
          }
        },
        click: (event) => {
          if (isDisabled(state, options)) {
            preventInputDefault(event);
            return;
          }
          pressPasswordToggle(ctx.api, event);
        },
        keydown: (event) => {
          if (!isDisabled(state, options)) {
            activateOtherButton(event, state.toggleElement, () => pressPasswordToggle(ctx.api, event));
          }
        },
      }),
      bind: (el, ctx) => {
        ctx.api.setToggleElement(buttonElementOf(el));
      },
    },
  }),
  agent: {
    secret: true,
    actions: {
      setValue: { args: { value: "string" } },
      clear: {},
      setVisible: { args: { visible: "boolean" } },
      toggleVisible: {},
    },
  },
});
