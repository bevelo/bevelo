// A number input, on the headless kernel.
//
// The primitive owns the value, the draft text, the parsing/clamping/formatting
// and the keyboard grammar; React owns the field, the two step buttons and the
// hidden form carrier. Two behaviours stay here because they are DOM facts:
//
// - press-and-hold on a step button. The primitive still steps (`api.step`); this
//   wrapper binds `createRepeat` to each button's element and calls it, exactly
//   the way the view-based component bound it in `mount`.
// - moving focus back to the field after a step press, which the legacy click
//   listener did. The host's `onClick` chains after the primitive's, so the focus
//   lands after the step has been applied.
//
// `onChange` and `onValueChange` are one option with two names: the kernel folds
// them, so either spelling reaches the same handler and a gesture calls it once.
//
// @stable — follows semver.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { numberInputPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The field's part state, as a render function sees it. */
interface NumberInputPartState {
  readonly text: string;
  readonly value: number | undefined;
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

export type NumberInputProps = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: number | undefined;
  /** Starting value when uncontrolled. */
  defaultValue?: number | undefined;
  /** Lower bound; absent means unbounded. */
  min?: number | undefined;
  /** Upper bound; absent means unbounded. */
  max?: number | undefined;
  step?: number | undefined;
  /** Decimal places used to format; derived from step when absent. */
  precision?: number | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name when the host has no separate label element. */
  label?: string | undefined;
  onChange?: ((value: number | undefined) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: number | undefined) => void) | undefined;
  /** Formats the committed value; pair it with parse. */
  format?: ((value: number) => string) | undefined;
  /** Parses typed text; returning undefined reports "no value". */
  parse?: ((text: string) => number | undefined) | undefined;
  /** Form field name; when present a hidden input submits the value. */
  name?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<NumberInputPartState>, NumberInputPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

export function NumberInput(props: NumberInputProps): ReactNode {
  const {
    value,
    defaultValue,
    min,
    max,
    step,
    precision,
    disabled = false,
    readOnly = false,
    label = "",
    onChange,
    onValueChange,
    format,
    parse,
    name = "",
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const handle = usePrimitive(numberInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(step === undefined ? {} : { step }),
    ...(precision === undefined ? {} : { precision }),
    disabled,
    readOnly,
    label,
    name,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(format === undefined ? {} : { format }),
    ...(parse === undefined ? {} : { parse }),
  });
  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a `when`-gated part simply renders null.
  const control = usePart<NumberInputPartState>(handle as never, "control", {});
  const decrement = usePart(handle as never, "decrement", {});
  const increment = usePart(handle as never, "increment", {});
  const group = usePart(handle as never, "group", {
    children: createElement(Fragment, null, control, decrement, increment),
  });
  // The hidden form carrier; `when`-gated on `name`.
  const carrier = usePart(handle as never, "input", {});

  return usePart<NumberInputPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, group, carrier),
    },
    render,
  );
}

NumberInput.displayName = "number-input";

export { NumberInputGroup, NumberInputInput } from "./number-input-parts";
export type { NumberInputRootProps } from "./number-input-parts";
