// The button family's one press machine.
//
// A button, an icon button and an input group's trailing button are the same
// control: one activation path, an optional async action, and the ARIA for both.
// They share the primitives in this file, so adding a keyboard rule or a pending
// rule happens once.
//
// The machine:
//
//   idle --press--> pending --settle--> idle
//
// A press while pending is refused by the state, not by an if in a handler. A
// disabled button does not transition at all, so pressing it changes nothing —
// no pending, no error, no announcement. A synchronous throw settles into idle
// with the error held on the state; a returned thenable keeps the button pending
// until it settles, and one still pending after a second announces "Loading".
// The error is readable (api.error, state.error) and is never rendered or
// announced.
//
// The keyboard path has one exception: a native button
// with type=submit/reset keeps its own Enter/Space activation, because only that
// native click submits (or resets) the form it belongs to. Claiming the key
// there would swallow the submission.
//
// This module is internal to `primitives/`, not a package subpath. The public
// factories live in ./button, ./icon-button, ./input-group and ./button-group.

import { announce } from "@bevelo/dom";
import { activateOtherButton, buttonElementAttrs } from "../bindings/button-element";
import type { ButtonElement } from "../bindings/button-element";
import { inputKey, preventInputDefault } from "../kernel/input";
import type { PressDetails } from "./button-logic";
import type { AttrValue } from "../description";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "ghost"
  | "text"
  // The icon button adds a material a text button does not have.
  | "outline";
export type ButtonType = "button" | "submit" | "reset";
export type ButtonStatus = "idle" | "pending";

/** The options every button-shaped control shares. */
export type ButtonLikeOptions = {
  disabled?: boolean;
  /** Keeps a disabled button focusable and announced via aria-disabled. */
  focusableWhenDisabled?: boolean;
  /** What a native button does in a form. */
  type?: ButtonType;
  variant?: ButtonVariant;
  /** Text an adapter renders when it has no host content. */
  label?: string;
  onClick?: (event: unknown, details: Omit<PressDetails, "event"> & { event: unknown }) => unknown;
};

export interface ButtonLikeState {
  status: ButtonStatus;
  pending: boolean;
  /** What the last press failed with; cleared by the next press. */
  error: unknown;
  disabled: boolean;
  /** True while a press is in flight — what `isPressed()` reports. */
  pressed: boolean;
  label: string;
  /** What the root is rendered as, once it has bound. */
  element?: ButtonElement;
}

/** The api every button-shaped primitive exposes. */
export interface ButtonLikeApi {
  press(event?: unknown): void;
  isPressed(): boolean;
  readonly pending: boolean;
  readonly error: unknown;
  /** Records what the root is rendered as; a binding's channel. */
  setElement(element: ButtonElement): void;
}

/**
 * The api context this module needs, narrowed from the kernel's.
 *
 * Narrowing matters: it lets one implementation serve a button, an icon button
 * (whose state and options are supersets) and a group's trailing button without
 * making the shared function generic over both. Every extra state field those
 * primitives add is optional at the call, so their `set` still accepts ours.
 */
export interface ButtonApiContext {
  readonly get: () => ButtonLikeState;
  readonly set: (next: Partial<ButtonLikeState>) => void;
  readonly options: () => ButtonLikeOptions;
}

/** How a press arrived: keyboard, mouse, or programmatic. */
export function buttonPressSource(event: unknown): PressDetails["source"] {
  if (event === undefined) {
    return "programmatic";
  }
  if (inputKey(event) !== undefined) {
    return "keyboard";
  }
  const type = (event as { type?: unknown } | null)?.type;
  return type === "click" ? "mouse" : "programmatic";
}

/** How long a press may stay pending before screen readers are told it is loading. */
const PENDING_ANNOUNCE_DELAY_MS = 1000;

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PromiseLike<unknown>).then === "function"
  );
}

/** The state a button starts in. */
export function initialButtonState(options: ButtonLikeOptions): ButtonLikeState {
  return {
    status: "idle",
    pending: false,
    error: undefined,
    disabled: options.disabled === true,
    pressed: false,
    label: options.label ?? "",
  };
}

/** The fields an option change writes into state. */
export function syncButtonState(options: ButtonLikeOptions): Partial<ButtonLikeState> {
  return {
    disabled: options.disabled === true,
    label: options.label ?? "",
  };
}

/**
 * The press machine. One instance's api: reads the live options, writes the live
 * state, and holds the error the last press failed with.
 */
export function createButtonApi(context: ButtonApiContext): ButtonLikeApi {
  return {
    press(event) {
      const options = context.options();
      if (options.disabled === true) {
        return;
      }
      // Pending refuses a second press; the state is the guard.
      if (context.get().status === "pending") {
        return;
      }
      context.set({ status: "pending", pending: true, pressed: true, error: undefined });
      let result: unknown;
      try {
        // The return value is what makes a button pending, which
        // is why the handler is called rather than emitted: `emit` reports
        // whether a handler existed, not what it returned.
        result = options.onClick?.(event, {
          event,
          source: buttonPressSource(event),
        });
      } catch (error) {
        context.set({ status: "idle", pending: false, pressed: false, error });
        return;
      }
      if (isThenable(result)) {
        const loading = setTimeout(() => announce("Loading"), PENDING_ANNOUNCE_DELAY_MS);
        result.then(
          () => {
            clearTimeout(loading);
            context.set({ status: "idle", pending: false, pressed: false, error: undefined });
          },
          (error: unknown) => {
            clearTimeout(loading);
            context.set({ status: "idle", pending: false, pressed: false, error });
          },
        );
        return;
      }
      context.set({ status: "idle", pending: false, pressed: false, error: undefined });
    },
    isPressed() {
      return context.get().pressed;
    },
    setElement(element) {
      if ((context.get().element ?? "button") !== element) {
        context.set({ element });
      }
    },
    get pending() {
      return context.get().status === "pending";
    },
    get error() {
      return context.get().error;
    },
  };
}

/**
 * The root element's attributes.
 *
 * `composed` chooses between the two renders:
 *
 * - composed (the default): data-state is the machine's name
 *   (idle|pending|disabled) and data-variant is always written.
 * - bare: no data-state and no default data-variant, and aria-disabled also
 *   reports a pending press on a button that is not disabled.
 *
 * Both write the native `disabled` attribute unless the host asked for a
 * focusable disabled button.
 */
export function buttonAttrs(
  state: ButtonLikeState,
  options: ButtonLikeOptions & { composed?: boolean },
): Record<string, AttrValue> {
  const disabled = state.disabled;
  const pending = state.pending;
  const composed = options.composed !== false;
  const variant = options.variant ?? "secondary";
  const focusableWhenDisabled = options.focusableWhenDisabled === true;
  const attrs: Record<string, AttrValue> = {
    type: options.type ?? "button",
    "data-slot": "button",
    "data-part": "button",
    disabled: disabled && !focusableWhenDisabled ? true : undefined,
    // A pending press refuses presses, so it is announced as disabled too.
    "aria-disabled": composed
      ? disabled || pending
        ? "true"
        : undefined
      : (disabled && focusableWhenDisabled) || (pending && !disabled)
        ? "true"
        : undefined,
    "aria-busy": pending ? "true" : undefined,
    "data-pending": pending ? "" : undefined,
    "data-disabled": disabled ? "" : undefined,
  };
  if (composed) {
    attrs["data-state"] = pending ? "pending" : disabled ? "disabled" : "idle";
    attrs["data-variant"] = variant;
  } else if (variant !== "secondary") {
    attrs["data-variant"] = variant;
  }
  return buttonElementAttrs(attrs, state.element ?? "button", {
    disabled,
    focusable: focusableWhenDisabled,
  });
}

type Tri = boolean | "mixed";

function flag(value: AttrValue): boolean {
  return value === "" || value === true || value === "true";
}

function tri(value: AttrValue): Tri {
  if (value === "mixed") {
    return "mixed";
  }
  return value === "true" || value === "" || value === true;
}

/**
 * The state a render function receives for the root part.
 *
 * Derived from the same attributes the element gets, so a host reading
 * `state.pending` and a stylesheet reading `[data-pending]` cannot disagree.
 * `label`, `error` and `status` are added
 * because a render function replacing the element may want them and there is no
 * attribute for either.
 */
export function buttonPartState(
  state: ButtonLikeState,
  options: ButtonLikeOptions & { composed?: boolean },
): Record<string, unknown> {
  const attrs = buttonAttrs(state, options);
  const dataState = attrs["data-state"];
  const current =
    typeof dataState === "string" ? dataState : dataState === true ? "" : undefined;
  const out: Record<string, unknown> = {
    state: current,
    disabled: state.disabled,
    pending: flag(attrs["data-pending"]) || current === "pending",
    busy: flag(attrs["aria-busy"]),
    open: current === "open" || flag(attrs["aria-expanded"]),
    pressed: tri(attrs["aria-pressed"]),
    checked: tri(attrs["aria-checked"]),
    selected: flag(attrs["aria-selected"]) || flag(attrs["data-selected"]),
    expanded: flag(attrs["aria-expanded"]) || current === "open",
    value: undefined,
    label: state.label,
    error: state.error,
    status: state.status,
  };
  for (const [name, value] of Object.entries(attrs)) {
    if (!name.startsWith("data-")) {
      continue;
    }
    const key = name
      .slice("data-".length)
      .replace(/-([a-z])/gu, (_match, letter: string) => letter.toUpperCase());
    if (key in out) {
      continue;
    }
    out[key] = value === "" || value === true ? true : value === "false" ? false : value;
  }
  return out;
}

/**
 * The root part's listeners: one press per gesture, and the keyboard path the
 * native button keeps for submit/reset.
 */
export function buttonListeners(
  api: ButtonLikeApi,
  options: () => ButtonLikeOptions,
  element: ButtonElement = "button",
): Record<string, (event: unknown) => void> {
  return {
    click: (event) => {
      // A refused press must not reach the browser either: no form submission
      // from a pending or focusable-disabled submit button, no navigation from a
      // disabled link.
      if (options().disabled === true || api.pending) {
        preventInputDefault(event);
      }
      api.press(event);
    },
    keydown: (event) => {
      // A link activates itself, and Enter on it must reach the browser.
      if (element === "link") {
        return;
      }
      if (activateOtherButton(event, element, () => api.press(event))) {
        return;
      }
      const key = inputKey(event);
      if (key !== "Enter" && key !== " ") {
        return;
      }
      const type = options().type ?? "button";
      // A submit/reset button must keep the native path: claiming the key would
      // suppress the click that submits (or resets) the form.
      if (type === "submit" || type === "reset") {
        return;
      }
      preventInputDefault(event);
      api.press(event);
    },
  };
}
