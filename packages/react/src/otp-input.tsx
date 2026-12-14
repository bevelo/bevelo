// A one-time code, on the headless kernel: one real text field, invisible over
// the slots it draws. The field takes focus, holds the code and submits it, so
// the browser's typing, undo, paste, autofill and codes from a text message
// work on it, and screen readers read one field. The primitive and its binding
// own the code, the selection the slots draw from, and the field's value.
//
// @stable — follows semver.

import { Fragment, createContext, createElement, useContext, useMemo, useState } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { otpFieldPrimitive } from "@bevelo/core";
import type {
  OtpChangeDetails,
  OtpCompleteDetails,
  OtpFieldPartState,
  OtpSetOptions,
  OtpSlotData,
  OtpType,
  PrimitiveOtpFieldApi,
  PrimitiveOtpFieldOptions,
  PrimitiveOtpFieldState,
} from "@bevelo/core";
import { definedProps, requireScope } from "./compound-helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { useFieldBinding } from "./field-context";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

export type { OtpChangeDetails, OtpChangeReason, OtpCompleteDetails, OtpSetOptions, OtpSlotData } from "@bevelo/core";

/** What render functions, function children and state-based class names receive. */
export type OtpInputState = OtpFieldPartState;

/** A slot's state: its character, whether typing goes there, and whether it draws a caret. */
export type OtpSlotState = OtpSlotData & {
  readonly index: number;
  readonly focused: boolean;
  readonly disabled: boolean;
};

/** Reads and writes the code from outside it. */
export interface OtpInputApi {
  /** The code. */
  getValue(): string;
  /** Sets the code as typing it would; characters the code doesn't take are dropped. False when canceled or unchanged. */
  setValue(value: string, options?: OtpSetOptions): boolean;
  /** Empties the code. False when canceled or already empty. */
  clear(options?: OtpSetOptions): boolean;
  /** Moves focus to the field. */
  focus(): void;
}

/** A controller for `OTPInput`'s `controller` prop. */
export function createOTPInputController(): Controller<OtpInputApi> {
  return createController<OtpInputApi>();
}

type PartProps<State> = {
  className?: string | ((state: State) => string | undefined) | undefined;
  style?: CSSProperties | ((state: State) => CSSProperties | undefined) | undefined;
  render?: ReactElement | RenderProp<PartElementProps<State>, State> | undefined;
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

export type OtpInputProps = PartProps<OtpInputState> & {
  /** The code, for a controlled input. */
  value?: string | undefined;
  /** The code an uncontrolled input starts with. A form reset returns to it. */
  defaultValue?: string | undefined;
  /** How many characters the code has. */
  maxLength?: number | undefined;
  /** The same as `maxLength`. */
  length?: number | undefined;
  /** Which characters it takes: digits, or letters and digits. */
  type?: OtpType | undefined;
  /**
   * A sibling-compatible pattern: a preset name, `OtpType`, or a regular
   * expression. The ported field takes digits or letters and digits, so a
   * letters-only or regular expression pattern maps to the closest of the two.
   */
  pattern?: OtpType | "digits" | "letters" | RegExp | undefined;
  /** The keyboard touch screens show, overriding the one the type implies. */
  inputMode?: "numeric" | "text" | "decimal" | "tel" | "none" | undefined;
  /** Where the hidden field keeps its text and caret. */
  textAlign?: "start" | "center" | "end" | undefined;
  /** The field's `autocomplete`, `one-time-code` by default. */
  autoComplete?: string | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Requires a code before the form submits. */
  required?: boolean | undefined;
  /** The name the code submits under. */
  name?: string | undefined;
  /** The id of a form elsewhere in the page the field belongs to. */
  form?: string | undefined;
  /** The field's accessible name, when no `aria-label`, `aria-labelledby` or Field names it. */
  label?: string | undefined;
  /** Without children, how many slots each group holds; 0 draws one group. */
  groupSize?: number | undefined;
  /** Every change: typing or deleting, a paste, undo and redo, a form reset, or a controller. `details.cancel()` keeps the code. */
  onChange?: ((value: string, details: OtpChangeDetails) => void) | undefined;
  /** A change that fills every slot, with the whole code. */
  onComplete?: ((value: string, details: OtpCompleteDetails) => void) | undefined;
  controller?: Controller<OtpInputApi> | undefined;
  /** The field's id. */
  id?: string | undefined;
  autoFocus?: boolean | undefined;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: boolean | "true" | "false" | undefined;
  children?: ReactNode | ((state: OtpInputState) => ReactNode);
};

type Handle = HeadlessHandle<PrimitiveOtpFieldOptions, PrimitiveOtpFieldState, PrimitiveOtpFieldApi>;

const OtpContext = /* @__PURE__ */ createContext<Handle | null>(null);

function useOtpHandle(part: string): Handle {
  return requireScope(useContext(OtpContext), part, "OTPInput");
}

/** The ported field's type for a sibling pattern. */
function typeFromPattern(pattern: OtpInputProps["pattern"]): OtpType | undefined {
  if (pattern === undefined) return undefined;
  if (pattern === "digits" || pattern === "numeric") return "numeric";
  if (pattern === "letters" || pattern === "alphanumeric") return "alphanumeric";
  // A digit-only expression stays numeric; anything that can take a letter
  // maps to the ported field's letters-and-digits mode.
  const letters = /[A-Za-z]|\w|\p{L}/u.test(pattern.source.replace(/\d/g, ""));
  return letters ? "alphanumeric" : "numeric";
}

/** The props that go to the field rather than the root. */
type ControlProps = Pick<
  OtpInputProps,
  "id" | "autoFocus" | "inputMode" | "aria-label" | "aria-labelledby" | "aria-describedby" | "aria-invalid"
> & {
  /** CSS for the hidden field, including `textAlign`. */
  readonly style?: CSSProperties | undefined;
};

/** The one real field, over the slots. The binding writes its value; React only renders where it starts. */
function OtpControl(props: { readonly handle: Handle; readonly host: ControlProps }): ReactNode {
  const { handle, host } = props;
  const [initial] = useState(() => handle.api.getValue());
  const element: Record<string, unknown> = { defaultValue: initial };
  for (const [key, value] of Object.entries(host)) {
    if (value !== undefined) {
      element[key] = value;
    }
  }
  return usePart(handle, "control", element);
}

/** Slots in groups of `size`, with a separator between groups, for an input without children. */
function defaultSlots(length: number, size: number): ReactNode {
  const groups: ReactNode[] = [];
  const per = size > 0 ? size : length;
  for (let start = 0, group = 0; start < length; start += per, group += 1) {
    if (group > 0) {
      groups.push(createElement(OTPInputSeparator, { key: `separator-${group}` }));
    }
    const slots = [];
    for (let index = start; index < Math.min(length, start + per); index += 1) {
      slots.push(createElement(OTPInputSlot, { key: index, index }));
    }
    groups.push(createElement(OTPInputGroup, { key: `group-${group}` }, slots));
  }
  return groups;
}

/**
 * A one-time code. Without children it draws a group of slots, split every
 * `groupSize`. With children the host places `OTPInputGroup`, `OTPInputSlot`
 * and `OTPInputSeparator` itself. `id`, `autoFocus` and the `aria-*` naming
 * props go to the field.
 */
export function OtpInput(props: OtpInputProps): ReactNode {
  const {
    value,
    defaultValue,
    maxLength,
    length,
    type,
    pattern,
    inputMode,
    textAlign,
    autoComplete,
    disabled,
    readOnly,
    required,
    name,
    form,
    label,
    groupSize = 0,
    onChange,
    onComplete,
    controller,
    id,
    autoFocus,
    "aria-label": ariaLabel,
    "aria-labelledby": labelledBy,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    children,
    render,
    ...element
  } = props;
  const resolvedType = type ?? typeFromPattern(pattern);
  const binding = useFieldBinding(name, disabled);
  const options = definedProps({
    value,
    defaultValue,
    length: maxLength ?? length,
    type: resolvedType,
    autoComplete,
    disabled: binding.disabled,
    readOnly,
    required,
    name: binding.name,
    form,
    // A field with no other name is the verification code, unless a Field labels it.
    label:
      ariaLabel === undefined && labelledBy === undefined && binding.field === null ? (label ?? "Verification code") : label,
    onChange,
    onComplete,
  });
  const handle = usePrimitive(otpFieldPrimitive, options as Partial<PrimitiveOtpFieldOptions>) as Handle;
  const controllerApi = useMemo<OtpInputApi>(
    () => ({
      getValue: () => handle.api.getValue(),
      setValue: (next, given) => handle.api.setValue(next, given),
      clear: (given) => handle.api.clear(given),
      focus: () => handle.api.focus(),
    }),
    [handle],
  );
  useControllerAttach(controller, controllerApi);

  const control = createElement(OtpControl, {
    handle,
    host: {
      id: id ?? binding.controlId,
      autoFocus,
      inputMode,
      style: textAlign === undefined ? undefined : { textAlign },
      "aria-label": ariaLabel,
      "aria-labelledby": labelledBy,
      "aria-describedby": describedBy,
      "aria-invalid": invalid,
    },
  });
  const content = children ?? defaultSlots((handle.state as OtpInputState).slots.length, groupSize);
  return createElement(
    OtpContext.Provider,
    { value: handle },
    usePart(
      handle,
      "root",
      {
        ...element,
        children: (state: OtpInputState) =>
          createElement(
            Fragment,
            null,
            typeof content === "function" ? (content as (s: OtpInputState) => ReactNode)(state) : content,
            control,
          ),
      },
      render,
    ),
  );
}

OtpInput.displayName = "OTPInput";
export const OTPInput = OtpInput;
export type OTPInputProps = OtpInputProps;
export type OTPInputApi = OtpInputApi;

/** Lays out a run of slots. Drawn only: the field is what's announced. */
export function OTPInputGroup(props: PartProps<OtpInputState> & { readonly children?: ReactNode | ((state: OtpInputState) => ReactNode) }): ReactNode {
  const { render, ...element } = props;
  return usePart(useOtpHandle("OTPInputGroup"), "group", element as Record<string, unknown>, render);
}

const showChar = (slot: OtpSlotState): ReactNode => slot.char;

/** One character of the code. Without children it shows the character. */
export function OTPInputSlot(
  props: PartProps<OtpSlotState> & {
    /** Which character the slot shows, from 0. */
    readonly index: number;
    readonly children?: ReactNode | ((slot: OtpSlotState) => ReactNode);
  },
): ReactNode {
  const { index, render, children = showChar, ...element } = props;
  return usePart(
    useOtpHandle("OTPInputSlot"),
    "slot",
    { ...element, children } as Record<string, unknown>,
    render,
    { index },
  );
}

/** Drawn between groups, like a dash. */
export function OTPInputSeparator(props: PartProps<OtpInputState> & { readonly children?: ReactNode }): ReactNode {
  const { render, children = "–", ...element } = props;
  return usePart(useOtpHandle("OTPInputSeparator"), "separator", { ...element, children } as Record<string, unknown>, render);
}

// The compatibility names for this entry.
export * from "./compat/otp-input";
