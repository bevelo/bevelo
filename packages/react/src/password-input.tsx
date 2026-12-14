// The password field on the headless path, in two forms.
//
// Composed, with children: the host places `PasswordInputControl` and
// `PasswordInputToggle`, and `passwordFieldPrimitive` with its binding owns the
// value, whether the password shows, Caps Lock, the field's type and caret, and
// hiding the password before a form submits, after a reset and when the page is
// hidden. Inside a `Field`, the field's label and description name it.
//
// Whole, with no children: `passwordInputPrimitive` draws the control, the
// toggle, a visually hidden hint, the Caps Lock status line and four strength
// bars. Its wrapper snapshots the selection when the toggle is pressed and puts
// it back after the render that changed the type, which is why it keeps a ref
// to the control.
//
// @stable — follows semver.

import { createContext, createElement, Fragment, useContext, useEffect, useId, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { createDetails, passwordFieldPrimitive, passwordInputPrimitive, passwordStrengthOf } from "@bevelo/core";
import type {
  PasswordFieldPartState,
  PasswordInputPartState,
  PasswordVisibleChangeDetails,
  PasswordVisibleChangeReason,
  PasswordVisibleSetOptions,
  PrimitivePasswordFieldApi,
  PrimitivePasswordFieldOptions,
  PrimitivePasswordFieldState,
  PrimitivePasswordInputApi,
} from "@bevelo/core";
import { definedProps } from "./compound-helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { useFieldBinding } from "./field-context";
import { elementRef, hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import { mergeProps } from "./primitive";
import { useTextControlProps } from "./text-control";
import type { HeadlessHandle } from "./headless";
import type { PrimitiveOptions } from "@bevelo/core";
import type { PartElementProps, RenderProp } from "./primitive";

export type {
  PasswordFieldPartState,
  PasswordVisibleChangeDetails,
  PasswordVisibleChangeReason,
  PasswordVisibleSetOptions,
} from "@bevelo/core";

/** The imperative surface a controller carries. */
export interface PasswordInputApi extends PrimitivePasswordInputApi {
  /** Focuses the control. */
  focus(): void;
  clear(): void;
  getValue(): string;
  isVisible(): boolean;
  /** Shows or hides the password. False when canceled or unchanged. */
  setVisible(visible: boolean, options?: PasswordVisibleSetOptions): boolean;
  /** Shows a hidden password and hides a shown one. False when canceled. */
  toggleVisible(options?: PasswordVisibleSetOptions): boolean;
  /** Whether the characters are readable right now. */
  revealed(): boolean;
  /** Whether the last key event reported Caps Lock on. */
  capsLock(): boolean;
}

type PasswordInputBaseProps = {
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
  /** Whether the password shows, for a controlled input. */
  visible?: boolean | undefined;
  /** Whether the password shows at first. */
  defaultVisible?: boolean | undefined;
  /**
   * Every show or hide: the toggle (`"toggle-press"`), submitting or resetting
   * its form (`"form-submit"`, `"reset"`), the page being hidden
   * (`"page-hide"`) or a controller (`"imperative"`). In the composed form,
   * `details.cancel()` keeps it as it was; the field is a password field while
   * the browser reads a submitted form either way.
   */
  onVisibleChange?: ((visible: boolean, details: PasswordVisibleChangeDetails) => void) | undefined;
  onChange?: ((value: string) => void) | undefined;
  /** Id prefix for the visually hidden hint that describes the input. */
  id?: string | undefined;
  /** Draws the strength meter under the field. */
  showStrength?: boolean | undefined;
  /** Overrides the adapter's generated id seed (stable server output). */
  idSeed?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`reveal`, `hide`, `revealed`, ...) while mounted. */
  controller?: Controller<PasswordInputApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The whole field: no parts are placed, so the primitive draws every part. */
export type PasswordInputWholeProps = PasswordInputBaseProps & {
  readonly children?: null | undefined;
  /** Replace the root element. It receives the whole field's state. */
  readonly render?: RenderProp<PartElementProps<PasswordInputPartState>, PasswordInputPartState> | undefined;
};

/** The composed field: the host places the control and the toggle. */
export type PasswordInputComposedProps = PasswordInputBaseProps & {
  readonly children:
    | Exclude<ReactNode, null | undefined>
    | ((state: PasswordFieldPartState) => ReactNode);
  /** Replace the root element. It receives the composed field's state. */
  readonly render?: RenderProp<PartElementProps<PasswordFieldPartState>, PasswordFieldPartState> | undefined;
};

/**
 * The whole field and the composed field do not share a root state, so the mode
 * is the discriminant: children select the composed form and its render channel;
 * their absence selects the whole form and its render channel.
 */
export type PasswordInputProps = PasswordInputWholeProps | PasswordInputComposedProps;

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

type FieldHandle = HeadlessHandle<PrimitivePasswordFieldOptions, PrimitivePasswordFieldState, PrimitivePasswordFieldApi>;

const PasswordFieldContext = /* @__PURE__ */ createContext<FieldHandle | null>(null);
/** The value the host controls the field with, for the control to render as given. */
const PasswordValueContext = /* @__PURE__ */ createContext<string | undefined>(undefined);

/** Whether the host placed parts, rather than leaving the whole field to the kit. */
function isComposedPasswordInput(props: PasswordInputProps): props is PasswordInputComposedProps {
  return props.children !== undefined && props.children !== null;
}

export function PasswordInput(props: PasswordInputProps): ReactNode {
  return isComposedPasswordInput(props) ? ComposedPasswordInput(props) : WholePasswordInput(props);
}

PasswordInput.displayName = "PasswordInput";

/** The composed form: the host places the control and the toggle. */
function ComposedPasswordInput(props: PasswordInputComposedProps): ReactNode {
  const {
    value,
    defaultValue,
    disabled,
    readOnly,
    required,
    invalid,
    name,
    form,
    autoComplete,
    label: _label,
    visible,
    defaultVisible,
    onVisibleChange,
    onChange,
    id,
    showStrength: _showStrength,
    idSeed,
    children,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;
  const binding = useFieldBinding(name, disabled);
  const generated = useId().replace(/[^a-zA-Z0-9_-]/gu, "");
  const options = definedProps({
    value,
    defaultValue,
    visible,
    defaultVisible,
    autoComplete,
    name: binding.name,
    form,
    required,
    disabled: binding.disabled,
    readOnly,
    invalid,
    // The toggle's `aria-controls` names the field by this id.
    id: id || binding.controlId || `password-input-${idSeed ?? generated}`,
    onChange,
    onVisibleChange,
  });
  const handle = usePrimitive(passwordFieldPrimitive, options as Partial<PrimitivePasswordFieldOptions>) as FieldHandle;
  const controllerApi = useMemo<PasswordInputApi>(() => {
    const api = handle.api;
    return {
      value: () => api.getValue(),
      getValue: () => api.getValue(),
      setValue: (next) => api.setValue(next),
      clear: () => api.clear(),
      reveal: () => {
        api.setVisible(true);
      },
      hide: () => {
        api.setVisible(false);
      },
      toggleReveal: () => {
        api.toggleVisible();
      },
      isVisible: () => api.isVisible(),
      setVisible: (next, given) => api.setVisible(next, given),
      toggleVisible: (given) => api.toggleVisible(given),
      strength: () => passwordStrengthOf(api.getValue()),
      readCapsLock: (event) => api.readCapsLock(event),
      setCapsLock: (on) => api.setCapsLock(on),
      focus: () => api.focus(),
      revealed: () => api.isVisible(),
      capsLock: () => (handle.instance.get() as PrimitivePasswordFieldState).capsLock,
    };
  }, [handle]);
  useControllerAttach(controller, controllerApi);

  return createElement(
    PasswordFieldContext.Provider,
    { value: handle },
    createElement(
      PasswordValueContext.Provider,
      { value },
      usePart<PasswordFieldPartState>(
        handle,
        "root",
        {
          ...hostChannelProps(element as Record<string, unknown>),
          className,
          style,
          ref,
          children,
        },
        render,
      ),
    ),
  );
}

/** The whole form: the primitive draws every part. */
function WholePasswordInput(props: PasswordInputWholeProps): ReactNode {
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
    children: _children,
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
    visible: visibleProp ?? defaultVisible,
    ...(onChange === undefined ? {} : { onChange }),
    id,
    showStrength,
    ...(idSeed === undefined ? {} : { idSeed }),
  });

  const kernel = handle.api;
  const control = useRef<HTMLInputElement | null>(null);
  // Why the next reveal happens: a controller says so; anything else is the toggle.
  const reason = useRef<PasswordVisibleChangeReason>("toggle-press");

  const controllerApi = useMemo<PasswordInputApi>(() => {
    const shown = (): boolean => (handle.instance.get() as { shown: boolean }).shown;
    const write = (next: boolean): boolean => {
      if (shown() === next) {
        return false;
      }
      reason.current = "imperative";
      kernel.toggleReveal();
      return shown() === next;
    };
    return {
      value: () => kernel.value(),
      getValue: () => kernel.value(),
      setValue: (next) => kernel.setValue(next),
      clear: () => kernel.setValue(""),
      reveal: () => {
        write(true);
      },
      hide: () => {
        write(false);
      },
      toggleReveal: () => {
        write(!shown());
      },
      isVisible: shown,
      setVisible: (next) => write(next),
      toggleVisible: () => write(!shown()),
      strength: () => kernel.strength(),
      readCapsLock: (event) => kernel.readCapsLock(event),
      setCapsLock: (on) => kernel.setCapsLock(on),
      focus: () => control.current?.focus(),
      revealed: shown,
      capsLock: () => (handle.instance.get() as { capsLock: boolean }).capsLock,
    };
  }, [kernel, handle]);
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
      onVisibleChangeRef.current?.(state.shown, createDetails({ reason: reason.current }));
      reason.current = "toggle-press";
    }
  }, [state.shown]);
  const hintState = handle.part("hint")?.state as
    | { readonly text?: string }
    | undefined;

  const strength = usePart(handle, "strength", {
    children: [0, 1, 2, 3].map((index) =>
      createElement(StrengthBar, { key: index, handle: handle, index }),
    ),
  });
  const capsLock = usePart(handle, "caps-lock", {
    children: "Caps Lock is on.",
  });
  const hint = usePart(handle, "hint", {
    children: hintState?.text ?? "",
  });
  const toggle = usePart(handle, "toggle", {
    children: state.shown ? "Hide" : "Show",
  });
  const controlNode = usePart<PasswordInputPartState>(handle, "control", {
    ref: elementRef(control, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
    ...nativeFieldProps({ name, form, required, readOnly, autoComplete, invalid }),
    ...useTextControlProps(value),
  });

  return usePart<PasswordInputPartState>(
    handle,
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

/** A controller for a `PasswordInput`: its api, once the field is mounted. */
export function createPasswordInputController(): Controller<PasswordInputApi> {
  return createController<PasswordInputApi>();
}

type PasswordPartProps<Tag extends "input" | "button"> = Omit<ComponentPropsWithoutRef<Tag>, "className" | "style" | "children"> & {
  readonly className?: string | ((state: PasswordFieldPartState) => string | undefined) | undefined;
  readonly style?: CSSProperties | ((state: PasswordFieldPartState) => CSSProperties | undefined) | undefined;
  readonly render?: ReactElement | RenderProp<PartElementProps<PasswordFieldPartState>, PasswordFieldPartState> | undefined;
  readonly ref?: Ref<HTMLElement> | undefined;
};

/** The text field. Outside a `PasswordInput`, a plain input. */
export function PasswordInputControl(props: PasswordPartProps<"input">): ReactNode {
  const handle = useContext(PasswordFieldContext);
  const { render, ...rest } = props;
  if (handle === null) {
    return createElement("input", { "data-part": "input", ...rest } as Record<string, unknown>);
  }
  return createElement(PasswordControl, { handle, host: rest, render });
}

function PasswordControl(props: {
  readonly handle: FieldHandle;
  readonly host: Record<string, unknown>;
  readonly render: PasswordPartProps<"input">["render"];
}): ReactNode {
  const text = useTextControlProps(useContext(PasswordValueContext));
  return createElement(PasswordPart, { ...props, name: "control", host: mergeProps(text, props.host) });
}

/**
 * The button that shows and hides the password. Its `aria-label` says what it
 * does and `aria-pressed` whether it's done, so the name stays the same.
 */
export function PasswordInputToggle(
  props: PasswordPartProps<"button"> & {
    readonly children?: ReactNode | ((state: PasswordFieldPartState) => ReactNode);
  },
): ReactNode {
  const handle = useContext(PasswordFieldContext);
  const { render, children, ...rest } = props;
  if (handle === null) {
    return createElement("button", { type: "button", "data-part": "toggle", ...rest } as Record<string, unknown>, children as ReactNode);
  }
  return createElement(PasswordPart, {
    handle,
    name: "toggle",
    host: {
      ...rest,
      children: children ?? ((state: PasswordFieldPartState) => (state.visible ? "Hide" : "Show")),
    },
    render,
  });
}

function PasswordPart(props: {
  readonly handle: FieldHandle;
  readonly name: string;
  readonly host: Record<string, unknown>;
  readonly render: RenderProp<PartElementProps<PasswordFieldPartState>, PasswordFieldPartState> | undefined;
}): ReactNode {
  return usePart<PasswordFieldPartState>(props.handle, props.name, props.host, props.render);
}

// The compatibility names for this entry.
export * from "./compat/password-input";
