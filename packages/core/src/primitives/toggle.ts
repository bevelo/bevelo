// A toggle as a headless primitive: one button, two states, the native
// activation path, and the controlled prop folded onto the value.
//
// There is deliberately no keydown handler. Enter and Space on a native button
// already produce a click, and a handler that also toggled on those keys would
// either double-toggle a real browser or invent a second activation path to keep
// in sync. An adapter puts the root on a <button>, and the click is the event
// both paths converge on.
//
// `onChange` is the canonical event name; the kit's older `onPressedChange`
// still works as an alias, folded by the kernel so one gesture is one call.
//
// The icon is content, not behaviour: it has a slot so an adapter can place the
// host's node in the right span, but the primitive never sees the node.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveToggleOptions = {
  /** The host's value. A present value makes the toggle controlled. */
  pressed?: boolean;
  /** What is pressed when the host does not control it. */
  defaultPressed?: boolean;
  /** Refuses every press. */
  disabled?: boolean;
  /** The button's visible text, and its accessible name. */
  label?: string;
  /** An accessible name for an icon-only toggle. */
  ariaLabel?: string;
  /** Names the toggle from another element, for a label owned by the host. */
  labelledBy?: string;
  /** Reports the next value; the host owns what follows. */
  onChange?: (pressed: boolean) => void;
  /** Older name for `onChange`; the kernel folds it. */
  onPressedChange?: (pressed: boolean) => void;
};

export type PrimitiveToggleState = {
  pressed: boolean;
  disabled: boolean;
};

export type PrimitiveToggleApi = {
  /** Whether the button is pressed right now. */
  readonly pressed: boolean;
  /** Presses, exactly as a click would. */
  press: () => void;
  /** The host's channel: sets the value regardless of the disabled prop. */
  setPressed: (pressed: boolean) => void;
};

function rootAttrs(
  state: PrimitiveToggleState,
  options: PrimitiveToggleOptions,
): Record<string, AttrValue> {
  return {
    type: "button",
    "data-slot": "toggle",
    "data-part": "toggle",
    "aria-pressed": state.pressed ? "true" : "false",
    "aria-label": options.ariaLabel || undefined,
    "aria-labelledby": options.labelledBy || undefined,
    // Both attributes are written: the native one takes the button out of the
    // tab order and stops the click, aria-disabled says why.
    disabled: state.disabled ? true : undefined,
    "aria-disabled": state.disabled ? "true" : undefined,
    "data-state": state.pressed ? "on" : "off",
    "data-pressed": state.pressed ? "" : undefined,
    "data-disabled": state.disabled ? "" : undefined,
  };
}

export const togglePrimitive = definePrimitive<
  PrimitiveToggleOptions,
  PrimitiveToggleState,
  PrimitiveToggleApi
>({
  name: "toggle",
  defaults: {
    defaultPressed: false,
    disabled: false,
    label: "",
    ariaLabel: "",
    labelledBy: "",
  },
  options: {
    pressed: "boolean",
    defaultPressed: "boolean",
    disabled: "boolean",
    label: "string",
    ariaLabel: "string",
    labelledBy: "string",
    onChange: "callback",
    onPressedChange: "callback",
  },
  controlled: ["pressed"],
  aliasedAs: { onChange: ["onPressedChange"] },
  state: (options) => ({
    pressed: options.pressed ?? options.defaultPressed === true,
    disabled: options.disabled === true,
  }),
  sync: (options) => ({
    disabled: options.disabled === true,
  }),
  api: ({ get, set, options, emit }) => ({
    get pressed() {
      return get().pressed;
    },
    press() {
      if (options().disabled === true) {
        return;
      }
      const next = !get().pressed;
      set({ pressed: next });
      emit("onChange", next);
    },
    setPressed(pressed) {
      // The host's channel, so a disabled toggle still follows it: `disabled`
      // refuses activation, not the host's own writes. It reports nothing —
      // reporting a value the host just set would be an echo, not a change.
      if (get().pressed === pressed) {
        return;
      }
      set({ pressed });
    },
  }),
  slots: (_state, options) => ({
    root: {
      tag: "button",
      state: (current) => ({
        pressed: current.pressed,
        disabled: current.disabled,
        state: current.pressed ? "on" : "off",
      }),
      attrs: (current) => rootAttrs(current, options),
      on: (current, _options, ctx) => ({
        click: () => {
          if (current.disabled) {
            return;
          }
          ctx.api.press();
        },
      }),
    },
    // The same element under the part name the composition surface publishes:
    // `data-part="toggle"` is on the root, so `ToggleSurface` and the whole
    // toggle describe one button.
    toggle: {
      tag: "button",
      state: (current) => ({
        pressed: current.pressed,
        disabled: current.disabled,
        state: current.pressed ? "on" : "off",
      }),
      attrs: (current) => rootAttrs(current, options),
      on: (current, _options, ctx) => ({
        click: () => {
          if (current.disabled) {
            return;
          }
          ctx.api.press();
        },
      }),
    },
    icon: {
      tag: "span",
      state: (current) => ({
        pressed: current.pressed,
        state: current.pressed ? "on" : "off",
        // The icon is decoration whenever something else names the button.
        decorative: Boolean(options.label || options.ariaLabel || options.labelledBy),
      }),
      attrs: (_current, currentOptions) => ({
        "data-icon": "",
        "data-slot": "toggle-icon",
        "data-part": "icon",
        "aria-hidden":
          currentOptions.label || currentOptions.ariaLabel || currentOptions.labelledBy
            ? "true"
            : undefined,
      }),
    },
  }),
  agent: {
    actions: ["press", "setPressed"],
  },
});
