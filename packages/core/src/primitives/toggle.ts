// A toggle as a headless primitive: one button, two states, the native
// activation path, and the controlled prop folded onto the value.
//
// A native button needs no keydown handler: Enter and Space already produce a
// click, and a handler that also toggled on those keys would double-toggle. Only
// a root rendered as another element, which the browser does not activate, takes
// the keys itself.
//
// The icon is content, not behaviour: it has a slot so an adapter can place the
// host's node in the right span, but the primitive never sees the node.
//
// @stable

import {
  activateOtherButton,
  buttonElementAttrs,
  buttonElementOf,
} from "../bindings/button-element";
import type { ButtonElement } from "../bindings/button-element";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** Why a toggle's pressed state changes. */
export type ToggleChangeReason = "press";

export type PrimitiveToggleOptions = {
  /** The host's value. A present value makes the toggle controlled. */
  pressed?: boolean;
  /** What is pressed when the host does not control it. */
  defaultPressed?: boolean;
  /** Refuses every press. */
  disabled?: boolean;
  /**
   * Whether a disabled toggle stays focusable, with `aria-disabled` and no
   * native `disabled`. A toggle inside a roving container such as a toolbar
   * turns it on, so the arrows still reach it and a tooltip can say why it is
   * off. Defaults to false.
   */
  focusableWhenDisabled?: boolean;
  /** The button's visible text, and its accessible name. */
  label?: string;
  /** An accessible name for an icon-only toggle. */
  ariaLabel?: string;
  /** Names the toggle from another element, for a label owned by the host. */
  labelledBy?: string;
  /** Reports the next value; `details.cancel()` keeps the current one. */
  onChange?: (pressed: boolean, details: ChangeDetails<ToggleChangeReason>) => void;
};

export type PrimitiveToggleState = {
  pressed: boolean;
  disabled: boolean;
  /** What the root is rendered as, once it has bound. */
  element: ButtonElement;
};

export type PrimitiveToggleApi = {
  /** Whether the button is pressed right now. */
  readonly pressed: boolean;
  /** Presses, exactly as a click would. */
  press: (event?: unknown) => void;
  /** The host's channel: sets the value regardless of the disabled prop. */
  setPressed: (pressed: boolean) => void;
  /** Records what the root is rendered as; a binding's channel. */
  setElement: (element: ButtonElement) => void;
};

function rootAttrs(
  state: PrimitiveToggleState,
  options: PrimitiveToggleOptions,
): Record<string, AttrValue> {
  const focusable = options.focusableWhenDisabled === true;
  return buttonElementAttrs({
    type: "button",
    "data-slot": "toggle",
    "data-part": "toggle",
    "aria-pressed": state.pressed ? "true" : "false",
    "aria-label": options.ariaLabel || undefined,
    "aria-labelledby": options.labelledBy || undefined,
    // Both attributes are written: the native one takes the button out of the
    // tab order and stops the click, aria-disabled says why. A toggle that
    // stays focusable while disabled keeps only aria-disabled, and its own
    // listeners refuse the press.
    disabled: state.disabled && !focusable ? true : undefined,
    "aria-disabled": state.disabled ? "true" : undefined,
    "data-state": state.pressed ? "on" : "off",
    "data-pressed": state.pressed ? "" : undefined,
    "data-disabled": state.disabled ? "" : undefined,
  }, state.element, { disabled: state.disabled, focusable });
}

function rootListeners(
  current: PrimitiveToggleState,
  api: PrimitiveToggleApi,
): Record<string, (event: Event) => void> {
  return {
    click: (event) => {
      if (current.disabled) {
        // A disabled link must not navigate either.
        event.preventDefault();
        return;
      }
      api.press(event);
    },
    keydown: (event) => {
      if (!current.disabled) {
        activateOtherButton(event, current.element, () => api.press(event));
      }
    },
  };
}

export const togglePrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveToggleOptions,
  PrimitiveToggleState,
  PrimitiveToggleApi
>({
  name: "toggle",
  defaults: {
    defaultPressed: false,
    disabled: false,
    focusableWhenDisabled: false,
    label: "",
    ariaLabel: "",
    labelledBy: "",
  },
  options: {
    pressed: "boolean",
    defaultPressed: "boolean",
    disabled: "boolean",
    focusableWhenDisabled: "boolean",
    label: "string",
    ariaLabel: "string",
    labelledBy: "string",
    onChange: "callback",
  },
  controlled: ["pressed"],
  state: (options) => ({
    pressed: options.pressed ?? options.defaultPressed === true,
    disabled: options.disabled === true,
    element: "button",
  }),
  sync: (options) => ({
    disabled: options.disabled === true,
  }),
  api: ({ get, set, options, emit }) => ({
    get pressed() {
      return get().pressed;
    },
    press(event) {
      if (options().disabled === true) {
        return;
      }
      const next = !get().pressed;
      const details = createDetails<ToggleChangeReason>({ reason: "press", event });
      emit("onChange", next, details);
      if (!details.canceled) {
        set({ pressed: next });
      }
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
    setElement(element) {
      if (get().element !== element) {
        set({ element });
      }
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
      on: (current, _options, ctx) => rootListeners(current, ctx.api),
      bind: (el, ctx) => {
        ctx.api.setElement(buttonElementOf(el));
      },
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
      on: (current, _options, ctx) => rootListeners(current, ctx.api),
      bind: (el, ctx) => {
        ctx.api.setElement(buttonElementOf(el));
      },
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
    // `setPressed` is the host's silent channel; an agent presses like a user,
    // so the host hears the change.
    actions: {
      press: {},
    },
  },
});
