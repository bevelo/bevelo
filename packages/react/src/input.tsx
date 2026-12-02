// The text input on the headless path.
//
// `inputPrimitive` owns the value, the clear/Enter/Escape grammar, the mirrored
// attributes and the parts; React owns every element. The wrapper places the
// parts and does the work the kernel cannot: it holds the control's node so a
// clear can put focus back where the user was typing (core has no element
// binding yet, plan W1-11).
//
// Markup is the view-based component's, unchanged: the root is always
// `div[data-slot="input-group"][data-part="input-wrapper"]`, the control is the
// `input[data-slot="input"]` inside it, and `clearable` only decides whether the
// clear button exists. That is why turning `clearable` on after mount patches
// the tree instead of replacing a focused element.
//
// What this wrapper accepts beyond the schema: `className`/`style`/`data-*`/
// `aria-*` land on the root, `render` replaces it, `ref` receives the root
// element, and the api (`clear`, `focus`, ...) is attached to a `controller`
// while the input is mounted.
//
// The parts surface in ./input-parts is still generated from the view-based
// component; it is the host-places-everything path and its markup is identical.
//
// @stable — follows semver.

import { createElement, Fragment, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { inputPrimitive } from "@bevelo/core";
import type { InputPartState, InputType, PrimitiveInputApi } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The imperative surface a controller carries. */
export interface InputApi extends PrimitiveInputApi {
  /** Focuses the control. */
  focus(): void;
}

export type InputProps = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: string;
  /** Starting value when uncontrolled. */
  defaultValue?: string;
  type?: InputType;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  /** The value is known-good: the reference's data-valid state. Invalid wins
   * when both are set. */
  valid?: boolean;
  name?: string;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  autocomplete?: string;
  autoComplete?: string;
  inputMode?: string;
  id?: string;
  describedBy?: string;
  clearable?: boolean;
  onChange?: (value: string) => void;
  /** Older name for `onChange`; one call per change either way. */
  onValueChange?: (value: string) => void;
  onEnter?: (value: string) => void;
  onClear?: () => void;
  className?: string;
  style?: CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<InputPartState>, InputPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`clear`, `focus`, `setValue`, ...) while mounted. */
  controller?: Controller<InputApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** A ref callback that only keeps an element of the expected kind. */
function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

export function Input(props: InputProps): ReactNode {
  const {
    value,
    defaultValue = "",
    type = "text",
    placeholder = "",
    disabled = false,
    readOnly = false,
    required = false,
    invalid = false,
    valid = false,
    name = "",
    label = "",
    autocomplete = "",
    autoComplete,
    inputMode = "",
    id = "",
    describedBy = "",
    clearable = false,
    onChange,
    onValueChange,
    onEnter,
    onClear,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const resolvedAutocomplete = autoComplete ?? autocomplete;

  const handle = usePrimitive(inputPrimitive, {
    ...(value === undefined ? {} : { value }),
    defaultValue,
    type,
    placeholder,
    disabled,
    readOnly,
    required,
    invalid,
    valid,
    name,
    label,
    autocomplete: resolvedAutocomplete,
    inputMode,
    id,
    describedBy,
    clearable,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onEnter === undefined ? {} : { onEnter }),
    ...(onClear === undefined ? {} : { onClear }),
  });

  const kernel = handle.api;
  const control = useRef<HTMLInputElement | null>(null);

  // The controller api: the kernel's, plus the two methods that need the
  // element the wrapper owns. Focus reads the ref at call time, so the api is
  // stable for the instance's lifetime.
  const controllerApi = useMemo<InputApi>(
    () => ({
      value: () => kernel.value(),
      setValue: (next) => kernel.setValue(next),
      enter: () => kernel.enter(),
      clear: () => {
        kernel.clear();
        control.current?.focus();
      },
      focus: () => control.current?.focus(),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  // The `×` is component-owned content, so it is placed here: the kernel has no
  // content slot (plan W1-14).
  const icon = usePart(handle as never, "clear-icon", { children: "\u00d7" });
  const clear = usePart(handle as never, "clear", {
    children: icon,
  });
  const controlNode = usePart<InputPartState>(handle as never, "control", {
    ref: elementRef(control, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });

  return usePart<InputPartState>(
    handle as never,
    "root",
    {
      ...hostChannelProps(element as Record<string, unknown>),
      className,
      style,
      ref,
      children: createElement(Fragment, null, controlNode, clear),
    },
    render,
  );
}

Input.displayName = "Input";

/** A controller for an `Input`: its api, once the field is mounted. */
export function createInputController(): Controller<InputApi> {
  return createController<InputApi>();
}

export function InputClear({
  children,
  ...props
}: Omit<import("react").ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  return createElement("button", { type: "button", "data-part": "clear", ...props }, children ?? "\u00d7");
}

export { InputGroup, type InputGroupProps } from "./input-group";
export { InputRoot, InputInputWrapper } from "./input-parts";
export type { InputRootProps } from "./input-parts";
