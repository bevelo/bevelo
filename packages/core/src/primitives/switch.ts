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
//               root`, because the ported reference stylesheet sizes the track
//               and expects the words beside it.
//   label-text  the span inside that row that carries the words.
//   thumb       the moving mark, the element the stylesheet draws.
//   input       the form value carrier: a hidden checkbox rendered inside the
//               control whenever the host names the field. A button never
//               submits, so `name`/`value` on the control would be dead props.
//
// Which shape an instance renders is decided when it is created: `state.labelled`
// is computed from the first `label` and is not part of `sync`, so a label that
// appears or disappears later keeps the shape the instance was built with (the
// same rule the view-based component follows, and the reason a host cannot end
// up with a `label` root and no row).
//
// The parts are separate rather than one part with a tag the state picks,
// because a slot's tag is static in the kernel: a `root` that is a `button` in
// one shape and a `label` in the other cannot be one slot. `root` is therefore
// always the control, and `label`/`label-text` exist only in the labelled shape.
//
// `data-slot`/`data-part` markers are written here, not by the adapter (the
// kernel's W1-14 item). A host element that replaces a part keeps the tag and
// drops these; that is the documented difference between the default markup and
// a render function.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { formValueCarrier } from "../foundation/forms";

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
  /** Reports the next checked state. */
  onChange?: (checked: boolean) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onCheckedChange?: (checked: boolean) => void;
};

export type PrimitiveSwitchState = {
  checked: boolean;
  disabled: boolean;
  readOnly: boolean;
  invalid: boolean;
  /** The shape this instance was created with: a `label` row or the bare control. */
  labelled: boolean;
};

export type PrimitiveSwitchApi = {
  toggle(): void;
  setChecked(checked: boolean): void;
  getChecked(): boolean;
  /** The view-based component's name for `getChecked`. */
  checked(): boolean;
};

/** The control's attributes; `data-part` only when the control is not the root. */
function controlAttributes(
  state: PrimitiveSwitchState,
  options: PrimitiveSwitchOptions,
  marked: boolean,
): Record<string, AttrValue> {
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
    "aria-disabled": state.disabled ? "true" : undefined,
    // Focusable but not tabbable while disabled, the button pattern: a switch
    // that becomes disabled under the pointer does not throw focus away.
    tabindex: state.disabled ? -1 : 0,
    "data-state": state.checked ? "on" : "off",
    "data-checked": state.checked ? "" : undefined,
    "data-disabled": state.disabled ? "" : undefined,
    "data-readonly": state.readOnly ? "" : undefined,
    "data-invalid": state.invalid ? "" : undefined,
    "aria-readonly": state.readOnly ? "true" : undefined,
    "aria-invalid": state.invalid ? "true" : undefined,
  };
  return attrs;
}

function controlListeners(
  api: PrimitiveSwitchApi,
) {
  return {
    click: () => api.toggle(),
    keydown: (event: unknown) => {
      const key = inputKey(event);
      if (key === " " || key === "Spacebar") {
        preventInputDefault(event);
        api.toggle();
        return;
      }
      if (key === "Enter") {
        // APG: the switch pattern toggles on Space only, so a button's native
        // Enter activation is suppressed rather than handled.
        preventInputDefault(event);
      }
    },
  };
}

export const switchPrimitive = definePrimitive<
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
    onCheckedChange: "callback",
  },
  controlled: ["checked"],
  aliasedAs: { onChange: ["onCheckedChange"] },
  state: (options) => ({
    checked: options.checked ?? options.defaultChecked === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
    // Creation-time: `sync` deliberately never writes this.
    labelled: (options.label ?? "") !== "",
  }),
  sync: (options) => ({
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
  }),
  api: ({ get, set, options, emit }) => ({
    toggle() {
      if (options().disabled === true || options().readOnly === true) {
        return;
      }
      const next = !get().checked;
      set({ checked: next });
      emit("onChange", next);
    },
    setChecked(checked) {
      if (options().disabled === true || options().readOnly === true) {
        return;
      }
      if (get().checked === checked) {
        return;
      }
      set({ checked });
      emit("onChange", checked);
    },
    getChecked() {
      return get().checked;
    },
    checked() {
      return get().checked;
    },
  }),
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
        on: (_current, _options, ctx) => controlListeners(ctx.api),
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
            ...(carrier ?? {}),
            form: options.form || undefined,
          } as Record<string, AttrValue>;
        },
      },
    };
  },
  agent: {
    actions: ["toggle", "setChecked"],
  },
});
