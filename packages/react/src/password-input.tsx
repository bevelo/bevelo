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
// Markup: the root `div[data-slot="password-input"]` carries the reveal/caps/strength hooks, then the control,
// the toggle, the visually hidden hint the control describes itself with, the
// Caps Lock status line and the four strength bars. The hint text, the toggle's
// words, the status line and the bars are component-owned content the kernel has
// no slot for.
//
// @stable — follows semver.

import { createContext, createElement, Fragment, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
import { passwordInputPrimitive } from "@bevelo/core";
import type {
  PasswordInputPartState,
  PrimitivePasswordInputApi,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PrimitiveOptions } from "@bevelo/core";
import type { PartElementProps, RenderProp } from "./primitive";

/** The imperative surface a controller carries. */
export interface PasswordInputApi extends PrimitivePasswordInputApi {
  /** Focuses the control. */
  focus(): void;
  clear(): void;
  getValue(): string;
  isVisible(): boolean;
  setVisible(visible: boolean): void;
  toggleVisible(): void;
  /** Whether the characters are readable right now. */
  revealed(): boolean;
  /** Whether the last key event reported Caps Lock on. */
  capsLock(): boolean;
}

export type PasswordInputProps = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: string | undefined;
  defaultValue?: string | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  required?: boolean | undefined;
  /** Marks the input `aria-invalid`. */
  invalid?: boolean | undefined;
  /** The input's form field name. */
  name?: string | undefined;
  /** The id of a form elsewhere in the page that the input joins. */
  form?: string | undefined;
  autoComplete?: string | undefined;
  /** Accessible name when the host has no separate label element. */
  label?: string | undefined;
  /** Whether the password starts readable or is controlled. */
  visible?: boolean | undefined;
  defaultVisible?: boolean | undefined;
  onVisibleChange?: ((visible: boolean) => void) | undefined;
  onChange?: ((value: string) => void) | undefined;
  /** Id prefix for the visually hidden hint that describes the input. */
  id?: string | undefined;
  /** Draws the strength meter under the field. */
  showStrength?: boolean | undefined;
  /** Overrides the adapter's generated id seed (stable server output). */
  idSeed?: string | undefined;
  children?:
    | ReactNode
    | ((state: {
        readonly capsLock: boolean;
        readonly visible: boolean;
        readonly shown: boolean;
        readonly strength: number;
      }) => ReactNode);
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PasswordInputPartState>, PasswordInputPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`reveal`, `hide`, `revealed`, ...) while mounted. */
  controller?: Controller<PasswordInputApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The native input attributes the root's field props become. */
function nativeFieldProps(field: {
  readonly name: string | undefined;
  readonly form: string | undefined;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly autoComplete: string | undefined;
  readonly invalid: boolean;
}): Record<string, unknown> {
  return {
    ...(field.name === undefined ? {} : { name: field.name }),
    ...(field.form === undefined ? {} : { form: field.form }),
    ...(field.autoComplete === undefined ? {} : { autoComplete: field.autoComplete }),
    ...(field.required ? { required: true } : {}),
    ...(field.readOnly ? { readOnly: true } : {}),
    ...(field.invalid ? { "aria-invalid": true } : {}),
  };
}

function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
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

const PasswordInputScopeContext = createContext<{
  readonly visible: boolean;
  readonly capsLock: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly name: string | undefined;
  readonly form: string | undefined;
  readonly value: string;
  readonly autoComplete: string | undefined;
  readonly setValue: (v: string) => void;
  readonly setVisible: (next: boolean) => void;
  readonly toggleVisible: () => void;
  readonly setCapsLock: (on: boolean) => void;
  readonly controlRef: { current: HTMLInputElement | null };
} | null>(null);

export function PasswordInput(props: PasswordInputProps): ReactNode {
  const {
    value,
    defaultValue = "",
    disabled = false,
    readOnly = false,
    required = false,
    invalid = false,
    name,
    form,
    autoComplete,
    label = "Password",
    visible: visibleProp,
    defaultVisible = false,
    onVisibleChange,
    onChange,
    id = "",
    showStrength = true,
    idSeed,
    children,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  if (children !== undefined) {
    const [uncontrolledVal, setUncontrolledVal] = useState(defaultValue);
    const currentVal = value ?? uncontrolledVal;
    const [uncontrolledVisible, setUncontrolledVisible] = useState(visibleProp ?? defaultVisible);
    const currentVisible = visibleProp ?? uncontrolledVisible;
    const [capsLockOn, setCapsLockOn] = useState(false);
    const controlElRef = useRef<HTMLInputElement | null>(null);

    const setVal = (next: string) => {
      if (value === undefined) setUncontrolledVal(next);
      onChange?.(next);
    };
    const setVis = (next: boolean) => {
      if (visibleProp === undefined) setUncontrolledVisible(next);
      onVisibleChange?.(next);
    };
    const toggleVis = () => setVis(!currentVisible);

    const compoundApi = useMemo<PasswordInputApi>(
      () => ({
        value: () => currentVal,
        getValue: () => currentVal,
        setValue: setVal,
        clear: () => setVal(""),
        reveal: () => setVis(true),
        hide: () => setVis(false),
        toggleReveal: toggleVis,
        isVisible: () => currentVisible,
        setVisible: setVis,
        toggleVisible: toggleVis,
        strength: () => 0 as never,
        readCapsLock: () => {},
        setCapsLock: setCapsLockOn,
        focus: () => controlElRef.current?.focus(),
        revealed: () => currentVisible,
        capsLock: () => capsLockOn,
      }),
      [currentVal, currentVisible, capsLockOn],
    );
    useControllerAttach(controller, compoundApi);

    const rendered =
      typeof children === "function"
        ? children({ capsLock: capsLockOn, visible: currentVisible, shown: currentVisible, strength: 0 })
        : children;

    return createElement(
      PasswordInputScopeContext.Provider,
      {
        value: {
          visible: currentVisible,
          capsLock: capsLockOn,
          disabled,
          readOnly,
          required,
          invalid,
          name,
          form,
          value: currentVal,
          autoComplete,
          setValue: setVal,
          setVisible: setVis,
          toggleVisible: toggleVis,
          setCapsLock: setCapsLockOn,
          controlRef: controlElRef,
        },
      },
      createElement(
        "div",
        {
          "data-slot": "password-input",
          "data-caps-lock": capsLockOn ? "" : undefined,
          ...hostChannelProps(element as Record<string, unknown>),
          className,
          style,
          ref: ref as Ref<HTMLDivElement>,
        },
        rendered,
      ),
    );
  }

  const handle = usePrimitive(passwordInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    defaultValue,
    disabled,
    label,
    visible: visibleProp ?? defaultVisible,
    ...(onChange === undefined ? {} : { onChange }),
    id,
    showStrength,
    ...(idSeed === undefined ? {} : { idSeed }),
  });

  const kernel = handle.api;
  const control = useRef<HTMLInputElement | null>(null);

  const controllerApi = useMemo<PasswordInputApi>(
    () => ({
      value: () => kernel.value(),
      getValue: () => kernel.value(),
      setValue: (next) => kernel.setValue(next),
      clear: () => kernel.setValue(""),
      reveal: () => kernel.reveal(),
      hide: () => kernel.hide(),
      toggleReveal: () => kernel.toggleReveal(),
      isVisible: () => (handle.instance.get() as { shown: boolean }).shown,
      setVisible: (next) => (next ? kernel.reveal() : kernel.hide()),
      toggleVisible: () => kernel.toggleReveal(),
      strength: () => kernel.strength(),
      readCapsLock: (event) => kernel.readCapsLock(event),
      setCapsLock: (on) => kernel.setCapsLock(on),
      focus: () => control.current?.focus(),
      revealed: () => (handle.instance.get() as { shown: boolean }).shown,
      capsLock: () => (handle.instance.get() as { capsLock: boolean }).capsLock,
    }),
    [kernel, handle],
  );
  useControllerAttach(controller, controllerApi);

  const state = handle.state as unknown as PasswordInputPartState;
  // The kernel owns the reveal and emits nothing for it; the report is read off
  // the state change, so the toggle, the keyboard and the controller all reach it.
  const reportedShown = useRef(state.shown);
  const onVisibleChangeRef = useRef(onVisibleChange);
  onVisibleChangeRef.current = onVisibleChange;
  useEffect(() => {
    if (reportedShown.current !== state.shown) {
      reportedShown.current = state.shown;
      onVisibleChangeRef.current?.(state.shown);
    }
  }, [state.shown]);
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
  });
  const controlNode = usePart<PasswordInputPartState>(handle as never, "control", {
    ref: elementRef(control, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
    ...nativeFieldProps({ name, form, required, readOnly, autoComplete, invalid }),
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
      // describes it, the Caps Lock status then the strength meter, in a
      // fragment so no wrapper element appears between the root and its
      // children.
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

export function PasswordInputControl(props: ComponentPropsWithoutRef<"input">): ReactNode {
  const scope = useContext(PasswordInputScopeContext);
  if (scope === null) {
    return createElement("input", { "data-part": "input", ...props });
  }
  const { onChange, onKeyDown, ...rest } = props;
  return createElement("input", {
    type: scope.visible ? "text" : "password",
    "data-part": "input",
    disabled: scope.disabled,
    ...nativeFieldProps(scope),
    ...rest,
    value: scope.value,
    ref: scope.controlRef,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      scope.setValue(e.target.value);
      onChange?.(e);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      scope.setCapsLock(e.getModifierState?.("CapsLock") ?? false);
      onKeyDown?.(e);
    },
  });
}
export function PasswordInputToggle({
  children,
  render,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type" | "children"> & {
  readonly render?:
    | RenderProp<ComponentPropsWithoutRef<"button">, { readonly visible: boolean; readonly capsLock: boolean }>
    | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly visible: boolean; readonly capsLock: boolean }) => ReactNode);
}): ReactNode {
  const scope = useContext(PasswordInputScopeContext);
  const visible = scope?.visible ?? false;
  const capsLock = scope?.capsLock ?? false;
  const content =
    typeof children === "function" ? children({ visible, capsLock }) : children ?? (visible ? "Hide" : "Show");
  const buttonProps: ComponentPropsWithoutRef<"button"> & { "data-part": string } = {
    type: "button",
    "data-part": "toggle",
    ...rest,
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      scope?.toggleVisible();
      onClick?.(e);
    },
  };
  if (typeof render === "function") {
    return render(buttonProps, { visible, capsLock });
  }
  return createElement("button", buttonProps, content);
}

