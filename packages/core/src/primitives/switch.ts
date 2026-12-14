// A switch primitive: the APG `button[role=switch]` pattern, headless.
//
// The kernel owns the state, the attributes and the listeners. The adapter owns
// every element, which is why the shapes this component supports are named
// parts rather than one `view()`:
//
//   root        the control: a `button[role=switch]` with the state, the tab
//               stop, the accessible name channels and the activation keys.
//   label       the row, present only when the host gave visible text. The
//               component renders `label[data-slot="label"] > span[data-label] +
//               root`, because the stylesheet sizes the track
//               and expects the words beside it.
//   label-text  the span inside that row that carries the words.
//   thumb       the moving mark, the element the stylesheet draws.
//   input       the form value carrier: a hidden checkbox rendered inside the
//               control whenever the host names the field. A button never
//               submits, so `name`/`value` on the control would be dead props.
//
// Which shape an instance renders is decided when it is created: `state.labelled`
// is computed from the first `label` and is not part of `sync`, so a label that
// appears or disappears later keeps the shape the instance was built with, so a
// host cannot end up with a `label` root and no row.
//
// The parts are separate rather than one part with a tag the state picks,
// because a slot's tag is static in the kernel: a `root` that is a `button` in
// one shape and a `label` in the other cannot be one slot. `root` is therefore
// always the control, and `label`/`label-text` exist only in the labelled shape.
//
// `data-slot`/`data-part` markers are written here, not by the adapter. A host element that replaces a part keeps the tag and
// drops these; that is the documented difference between the default markup and
// a render function.
//
// @stable

import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { formValueCarrier } from "../foundation/forms";
import { bindFormCarrier, controlOf, formOf, registerControl, submitImplicitly } from "../bindings/form-carrier";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";

/** Why a switch's checked state changed. */
export type SwitchChangeReason = "press" | "reset" | "imperative";

export type PrimitiveSwitchOptions = {
  /** Controlled checked state. Left out, the switch keeps its own. */
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  /** Refuses every toggle while staying focusable and announcing the value. */
  readOnly?: boolean;
  /** Marks the control invalid for stylesheets and assistive technology. */
  invalid?: boolean;
  /** Visible text. Given at creation, the instance renders the label row. */
  label?: string;
  /** An accessible name for an icon-only switch. */
  ariaLabel?: string;
  /** Names the switch from another element. */
  labelledBy?: string;
  /** Form field name. A named switch renders a hidden checkbox carrying it. */
  name?: string;
  /** The submitted value while the switch is on. Omitted, the HTML default. */
  value?: string;
  /** Associates the form carrier with a form the control is not inside. */
  form?: string;
  /**
   * The host supplies its own mark content. A flag, not the content: the kernel
   * has no children, so the adapter puts the host's nodes inside `thumb` and the
   * only thing core needs to know is which attribute hook the mark carries
   * (`data-indicator` instead of `data-thumb`).
   */
  indicator?: boolean;
  /**
   * Reports the next checked state and why. `details.cancel()` keeps the
   * current state when the switch owns it.
   */
  onChange?: (checked: boolean, details: ChangeDetails<SwitchChangeReason>) => void;
};

export type PrimitiveSwitchState = {
  checked: boolean;
  disabled: boolean;
  readOnly: boolean;
  invalid: boolean;
  /** The shape this instance was created with: a `label` row or the bare control. */
  labelled: boolean;
  /** Disabled by a fieldset around it. */
  formDisabled: boolean;
};

export type PrimitiveSwitchApi = {
  /** Toggles it. With an event, the change reports a press that event caused. */
  toggle(event?: unknown): void;
  setChecked(checked: boolean, event?: unknown): void;
  /** Returns to the default checked state, as a form reset does. */
  reset(): void;
  /** A fieldset around the switch disabled it, or enabled it again. */
  setFormDisabled(disabled: boolean): void;
  getChecked(): boolean;
  /** Same as `getChecked`. */
  checked(): boolean;
};

/** The control's attributes; `data-part` only when the control is not the root. */
function controlAttributes(
  state: PrimitiveSwitchState,
  options: PrimitiveSwitchOptions,
  marked: boolean,
): Record<string, AttrValue> {
  const disabled = state.disabled || state.formDisabled;
  const attrs: Record<string, AttrValue> = {
    type: "button",
    role: "switch",
    "data-slot": "switch",
    "data-part": marked ? "switch" : undefined,
    "aria-checked": state.checked ? "true" : "false",
    // The label element names the control implicitly in the labelled shape; a
    // host that composes its own row uses one of these two channels.
    "aria-label": options.ariaLabel || undefined,
    "aria-labelledby": options.labelledBy || undefined,
    "aria-disabled": disabled ? "true" : undefined,
    // Focusable but not tabbable while disabled, the button pattern: a switch
    // that becomes disabled under the pointer does not throw focus away.
    tabindex: disabled ? -1 : 0,
    "data-state": state.checked ? "on" : "off",
    "data-checked": state.checked ? "" : undefined,
    "data-unchecked": state.checked ? undefined : "",
    "data-disabled": disabled ? "" : undefined,
    "data-readonly": state.readOnly ? "" : undefined,
    "data-invalid": state.invalid ? "" : undefined,
    "aria-readonly": state.readOnly ? "true" : undefined,
    "aria-invalid": state.invalid ? "true" : undefined,
  };
  return attrs;
}

function controlListeners(
  api: PrimitiveSwitchApi,
  options: PrimitiveSwitchOptions,
) {
  return {
    click: (event: unknown) => api.toggle(event),
    keydown: (event: unknown) => {
      const key = inputKey(event);
      if (key === " " || key === "Spacebar") {
        preventInputDefault(event);
        api.toggle(event);
        return;
      }
      if (key === "Enter") {
        // APG: the switch pattern toggles on Space only. Enter submits the
        // form instead, as on a native switch.
        preventInputDefault(event);
        const target = (event as { target?: unknown }).target;
        if (target instanceof Element && (event as { repeat?: boolean }).repeat !== true) {
          submitImplicitly(formOf(target, options.form));
        }
      }
    },
  };
}

export const switchPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveSwitchOptions,
  PrimitiveSwitchState,
  PrimitiveSwitchApi
>({
  name: "switch",
  defaults: {
    defaultChecked: false,
    disabled: false,
    readOnly: false,
    invalid: false,
    label: "",
    ariaLabel: "",
    labelledBy: "",
    name: "",
    value: "",
    indicator: false,
  },
  options: {
    checked: "boolean",
    defaultChecked: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    label: "string",
    ariaLabel: "string",
    labelledBy: "string",
    name: "string",
    value: "string",
    form: "string",
    indicator: "boolean",
    onChange: "callback",
  },
  controlled: ["checked"],
  state: (options) => ({
    checked: options.checked ?? options.defaultChecked === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
    // Creation-time: `sync` deliberately never writes this.
    labelled: (options.label ?? "") !== "",
    formDisabled: false,
  }),
  sync: (options) => ({
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
  }),
  api: ({ get, set, options, emit }) => {
    const commit = (checked: boolean, reason: SwitchChangeReason, event?: unknown): void => {
      const details = createDetails<SwitchChangeReason>({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      emit("onChange", checked, details);
      if (!details.canceled) {
        set({ checked });
      }
    };
    const blocked = (): boolean =>
      options().disabled === true || options().readOnly === true || get().formDisabled;
    return {
      toggle(event) {
        if (!blocked()) {
          commit(!get().checked, event === undefined ? "imperative" : "press", event);
        }
      },
      setChecked(checked, event) {
        if (!blocked() && get().checked !== checked) {
          commit(checked, event === undefined ? "imperative" : "press", event);
        }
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
      checked() {
        return get().checked;
      },
    };
  },
  slots: (_state, options) => {
    return {
      // Always the control, so a composed surface that only names `root` still
      // renders a switch in either shape. It carries `data-part` only when the
      // label row is the root.
      root: {
        tag: "button",
        role: "switch",
        state: (current) => ({
          checked: current.checked,
          disabled: current.disabled,
          readOnly: current.readOnly,
          invalid: current.invalid,
          labelled: current.labelled,
          state: current.checked ? "on" : "off",
        }),
        attrs: (current) => controlAttributes(current, options, current.labelled),
        on: (_current, _options, ctx) => controlListeners(ctx.api, options),
        bind: (el, ctx) => registerControl(ctx.api, el),
      },
      // The row: the convenience shape, and the reason `root` has no part marker
      // there. The text is a `[data-label]` span so a host keeps the hook it
      // styles.
      label: {
        tag: "label",
        when: (current: PrimitiveSwitchState) => current.labelled,
        state: (current: PrimitiveSwitchState) => ({
          checked: current.checked,
          disabled: current.disabled,
          state: current.checked ? "on" : "off",
        }),
        attrs: (current: PrimitiveSwitchState) => ({
          "data-slot": "label",
          "data-state": current.checked ? "on" : "off",
          "data-checked": current.checked ? "" : undefined,
          "data-disabled": current.disabled ? "" : undefined,
          "data-readonly": current.readOnly ? "" : undefined,
          "data-invalid": current.invalid ? "" : undefined,
        }),
      },
      "label-text": {
        tag: "span",
        when: (current: PrimitiveSwitchState) => current.labelled,
        state: (_current: PrimitiveSwitchState) => ({
          label: options.label ?? "",
        }),
        attrs: (): Record<string, AttrValue> => ({ "data-label": "" }),
      },
      thumb: {
        tag: "span",
        state: (current: PrimitiveSwitchState) => ({
          checked: current.checked,
          disabled: current.disabled,
          state: current.checked ? "on" : "off",
        }),
        attrs: (current: PrimitiveSwitchState): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          // Custom content *replaces* the thumb rather than sitting beside it;
          // the attribute tells the stylesheet which mark it is drawing.
          "data-indicator": options.indicator === true ? "" : undefined,
          "data-thumb": options.indicator === true ? undefined : "",
          "data-part": "thumb",
          "data-slot": "switch-thumb",
          "data-state": current.checked ? "on" : "off",
          "data-checked": current.checked ? "" : undefined,
          "data-unchecked": current.checked ? undefined : "",
        }),
      },
      input: {
        tag: "input",
        // An unnamed input submits nothing, so it would be noise.
        when: (_current: PrimitiveSwitchState) => (options.name ?? "") !== "",
        state: (current: PrimitiveSwitchState) => ({
          checked: current.checked,
          disabled: current.disabled,
        }),
        attrs: (current: PrimitiveSwitchState): Record<string, AttrValue> => {
          // The form policy lives in one place (foundation/forms): hidden from
          // the accessibility tree and the tab order, disabled with the switch,
          // and `value` omitted rather than empty so the HTML default ("on")
          // survives.
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "checkbox",
            value: options.value === "" ? undefined : options.value,
            checked: current.checked,
            disabled: current.disabled,
            slot: "switch-input",
          });
          return {
            ...carrier,
            form: options.form || undefined,
          } as Record<string, AttrValue>;
        },
        bind: (el, ctx) =>
          bindFormCarrier(el as HTMLInputElement, {
            focus: () => controlOf(ctx.api)?.focus(),
            reset: () => ctx.api.reset(),
            setFormDisabled: (disabled) => ctx.api.setFormDisabled(disabled),
          }),
      },
    };
  },
  agent: {
    actions: {
      toggle: {},
      setChecked: { args: { checked: "boolean" } },
    },
  },
});
