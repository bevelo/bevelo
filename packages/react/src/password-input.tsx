// The password field on the headless path.
//
// `passwordInputPrimitive` owns the value, the reveal flag, the Caps Lock fact,
// the strength score, the hint id and every part's attributes; React owns every
// element.
//
// The one DOM detail the kernel cannot own is restoring the caret: assigning
// `input.type` can clear the selection and, in some browsers, drop focus, so the
// wrapper snapshots the selection when the toggle is pressed (the primitive's
// own mousedown handler keeps focus in the field) and puts it back after the
// render that changed the type. That bookkeeping is why this file keeps a ref to
// the control at all.
//
// Markup is the view-based component's: the root `div[data-slot=
// "password-input"]` carries the reveal/caps/strength hooks, then the control,
// the toggle, the visually hidden hint the control describes itself with, the
// Caps Lock status line and the four strength bars. The hint text, the toggle's
// words, the status line and the bars are component-owned content the kernel has
// no slot for (plan W1-14).
//
// @stable — follows semver.

import { createElement, Fragment, useMemo, useRef } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode, Ref } from "react";
import { passwordInputPrimitive } from "@ui-kit/core";
import type {
  PasswordInputPartState,
  PrimitivePasswordInputApi,
} from "@ui-kit/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PrimitiveOptions } from "@ui-kit/core";
import type { PartElementProps, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

/** The imperative surface a controller carries. */
export interface PasswordInputApi extends PrimitivePasswordInputApi {
  /** Focuses the control. */
  focus(): void;
  /** Whether the characters are readable right now. */
  revealed(): boolean;
  /** Whether the last key event reported Caps Lock on. */
  capsLock(): boolean;
}

export type PasswordInputProps = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  /** Whether the password starts readable. A host change after creation is
   * ignored: the toggle belongs to the user once the component exists. */
  visible?: boolean;
  onChange?: (value: string) => void;
  onValueChange?: (value: string) => void;
  /** Id prefix for the visually hidden hint that describes the input. */
  id?: string;
  /** Draws the strength meter under the field. */
  showStrength?: boolean;
  /** Overrides the adapter's generated id seed (stable server output). */
  idSeed?: string;
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<PartElementProps<PasswordInputPartState>, PasswordInputPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`reveal`, `hide`, `revealed`, ...) while mounted. */
  controller?: Controller<PasswordInputApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

/** A selection to put back after the control's type changed. */
interface Caret {
  readonly start: number;
  readonly end: number;
}

/**
 * One strength bar. A part addressed by index, so each bar is a component of its
 * own: the number of bars is fixed, but keeping them in child components is what
 * lets a host's `render` swap one without the parent re-registering hooks.
 */
function StrengthBar(props: {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly index: number;
}): ReactNode {
  return usePart(props.handle, "strength-level", {}, undefined, { index: props.index });
}

export function PasswordInput(props: PasswordInputProps): ReactNode {
  const {
    value,
    defaultValue = "",
    disabled = false,
    label = "Password",
    visible = false,
    onChange,
    onValueChange,
    id = "",
    showStrength = true,
    idSeed,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(passwordInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    defaultValue,
    disabled,
    label,
    visible,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    id,
    showStrength,
    ...(idSeed === undefined ? {} : { idSeed }),
  });

  const kernel = handle.api;
  const control = useRef<HTMLInputElement | null>(null);
  const caret = useRef<Caret | null>(null);
  const previousShown = useRef<boolean | null>(null);

  const controllerApi = useMemo<PasswordInputApi>(
    () => ({
      value: () => kernel.value(),
      setValue: (next) => kernel.setValue(next),
      reveal: () => kernel.reveal(),
      hide: () => kernel.hide(),
      toggleReveal: () => kernel.toggleReveal(),
      strength: () => kernel.strength(),
      readCapsLock: (event) => kernel.readCapsLock(event),
      setCapsLock: (on) => kernel.setCapsLock(on),
      focus: () => control.current?.focus(),
      revealed: () => (handle.instance.get() as { shown: boolean }).shown,
      capsLock: () => (handle.instance.get() as { capsLock: boolean }).capsLock,
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  // The type changed, so put the caret back where it was before the swap. Only
  // a pointer press can have kept focus in the field (the primitive prevents its
  // mousedown default), so only that path left a snapshot.
  useIsomorphicLayoutEffect(() => {
    const shown = handle.instance.get().shown;
    if (previousShown.current === null) {
      previousShown.current = shown;
      return;
    }
    if (previousShown.current === shown) {
      return;
    }
    previousShown.current = shown;
    const node = control.current;
    const saved = caret.current;
    caret.current = null;
    if (node === null || saved === null) {
      return;
    }
    node.focus();
    node.setSelectionRange(saved.start, saved.end);
  });

  const state = handle.state as unknown as PasswordInputPartState;
  const hintState = handle.part("hint")?.state as
    | { readonly text?: string }
    | undefined;

  const strength = usePart(handle as never, "strength", {
    children: [0, 1, 2, 3].map((index) =>
      createElement(StrengthBar, { key: index, handle: handle as never, index }),
    ),
  });
  const capsLock = usePart(handle as never, "caps-lock", {
    children: "Caps Lock is on.",
  });
  const hint = usePart(handle as never, "hint", {
    children: hintState?.text ?? "",
  });
  const toggle = usePart(handle as never, "toggle", {
    children: state.shown ? "Hide" : "Show",
    onMouseDown: (_event: ReactMouseEvent<HTMLButtonElement>) => {
      const node = control.current;
      if (node === null) {
        return;
      }
      // Before the press moves focus; the primitive's mousedown listener then
      // prevents that move, so the caret is still meaningful after the render.
      caret.current =
        document.activeElement === node
          ? { start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 }
          : null;
    },
  });
  const controlNode = usePart<PasswordInputPartState>(handle as never, "control", {
    ref: elementRef(control, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });

  return usePart<PasswordInputPartState>(
    handle as never,
    "root",
    {
      ...hostChannelProps(element as Record<string, unknown>),
      className,
      style,
      ref,
      // Reading order is the field's: control, the reveal toggle, the hint that
      // describes it, the Caps Lock status then the strength meter — the order
      // the view-based component rendered, with a fragment so no wrapper
      // element appears between the root and its children.
      children: createElement(
        Fragment,
        null,
        controlNode,
        toggle,
        hint,
        capsLock,
        strength,
      ),
    },
    render,
  );
}

PasswordInput.displayName = "PasswordInput";

/** A controller for a `PasswordInput`: its api, once the field is mounted. */
export function createPasswordInputController(): Controller<PasswordInputApi> {
  return createController<PasswordInputApi>();
}

export {
  PasswordInputCapsLock,
  PasswordInputStrength,
} from "./password-input-parts";
export type { PasswordInputRootProps } from "./password-input-parts";
