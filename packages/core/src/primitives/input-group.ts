// An input group: a control with an addon on either side and an optional
// trailing button, on the headless kernel.
//
// The group does not create the input. It lays out the control the host puts in
// its content part, because a group that also owned the input's props would be a
// second input component with its own value, type and validation surface — the
// host already has one (input, native-select, textarea, or its own field).
//
// The trailing button is the real button primitive, mounted by the adapter into
// the `button` part's element (see ./button and ./button-core), so its pending,
// disabled and keyboard behaviour are not re-implemented here. This primitive
// owns the group's structure and the two facts the button mount needs
// (`buttonLabel`, `buttonDisabled`), plus the per-side addon text.
//
// Markup, preserved from the component:
//
//   div[role=group][data-slot=input-group][data-disabled][data-invalid]
//     span[data-slot=input-group-addon][data-part=addon-start][data-align=inline-start]   (when asked)
//     div[data-slot=input-group-control][data-part=control]    (display: contents)
//       div[data-slot=content]                                 (host content)
//     span[data-slot=input-group-addon][data-part=addon-end][data-align=inline-end]       (when asked)
//     span[data-slot=input-group-button][data-part=button]     (display: contents)
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveInputGroupOptions = {
  /** Text before the control (a currency sign, a scheme). */
  addonStart?: string;
  /** Text after the control and before the button. */
  addonEnd?: string;
  /** The trailing button's words; no button mount is published when empty. */
  buttonLabel?: string;
  /** The trailing button's own disabled flag; the group's also applies. */
  buttonDisabled?: boolean;
  /** The group's accessible name, when the control inside has none. */
  label?: string;
  disabled?: boolean;
  invalid?: boolean;
};

export type PrimitiveInputGroupState = {
  addonStart: string;
  addonEnd: string;
  buttonLabel: string;
  buttonDisabled: boolean;
  label: string;
  disabled: boolean;
  invalid: boolean;
};

export type PrimitiveInputGroupApi = Record<string, never>;

function inputGroupState(options: PrimitiveInputGroupOptions): PrimitiveInputGroupState {
  return {
    addonStart: options.addonStart ?? "",
    addonEnd: options.addonEnd ?? "",
    buttonLabel: options.buttonLabel ?? "",
    buttonDisabled: options.buttonDisabled === true,
    label: options.label ?? "",
    disabled: options.disabled === true,
    invalid: options.invalid === true,
  };
}

function inputGroupSync(options: PrimitiveInputGroupOptions): Partial<PrimitiveInputGroupState> {
  return { ...inputGroupState(options) };
}

/** The state a render function receives for a part. */
function partState(state: PrimitiveInputGroupState): Record<string, unknown> {
  return {
    state: undefined,
    disabled: state.disabled,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value: undefined,
    addonStart: state.addonStart,
    addonEnd: state.addonEnd,
    buttonLabel: state.buttonLabel,
    buttonDisabled: state.buttonDisabled,
    label: state.label,
    invalid: state.invalid,
  };
}

export const inputGroupPrimitive = definePrimitive<
  PrimitiveInputGroupOptions,
  PrimitiveInputGroupState,
  PrimitiveInputGroupApi
>({
  name: "input-group",
  defaults: {
    addonStart: "",
    addonEnd: "",
    buttonLabel: "",
    buttonDisabled: false,
    label: "",
    disabled: false,
    invalid: false,
  },
  options: {
    addonStart: "string",
    addonEnd: "string",
    buttonLabel: "string",
    buttonDisabled: "boolean",
    label: "string",
    disabled: "boolean",
    invalid: "boolean",
  },
  state: (options) => inputGroupState(options),
  sync: (options) => inputGroupSync(options),
  slots: (_state, _options): Record<
    string,
    SlotDefinition<PrimitiveInputGroupOptions, PrimitiveInputGroupState, PrimitiveInputGroupApi>
  > => ({
    root: {
      tag: "div",
      role: "group",
      selects: (current) => [current.label, current.disabled, current.invalid],
      state: (current) => partState(current),
      attrs: (current): Record<string, AttrValue> => ({
        role: "group",
        "aria-label": current.label === "" ? undefined : current.label,
        "data-slot": "input-group",
        "data-disabled": current.disabled ? "" : undefined,
        "data-invalid": current.invalid ? "" : undefined,
      }),
    },
    "addon-start": {
      tag: "span",
      when: (current) => current.addonStart !== "",
      selects: (current) => [current.addonStart !== ""],
      state: (current) => partState(current),
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "input-group-addon",
        "data-part": "addon-start",
        "data-align": "inline-start",
      }),
    },
    control: {
      tag: "div",
      selects: (current) => [current.disabled, current.invalid],
      state: (current) => partState(current),
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "input-group-control",
        "data-part": "control",
        // No box of its own: the host's control must lay out as a direct child of
        // the group, or the addons and the control would not share a flex row.
        style: "display: contents",
      }),
    },
    content: {
      tag: "div",
      selects: () => [],
      state: (current) => partState(current),
      attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
    },
    "addon-end": {
      tag: "span",
      when: (current) => current.addonEnd !== "",
      selects: (current) => [current.addonEnd !== ""],
      state: (current) => partState(current),
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "input-group-addon",
        "data-part": "addon-end",
        "data-align": "inline-end",
      }),
    },
    button: {
      tag: "span",
      when: (current) => current.buttonLabel !== "",
      selects: (current) => [current.buttonLabel !== "", current.buttonDisabled],
      state: (current) => partState(current),
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "input-group-button",
        "data-part": "button",
        style: "display: contents",
      }),
    },
  }),
});
