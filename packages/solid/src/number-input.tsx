// A number input, on the headless kernel — the Solid wrapper.
//
// The primitive owns the value, the draft text, the parsing/clamping/formatting
// and the keyboard grammar; Solid owns the field, the two step buttons and the
// hidden form carrier. Press-and-hold is DOM work, so it stays here: the
// primitive steps (`api.step`), and this wrapper binds `createRepeat` to each
// button and moves focus back to the field after a press, exactly what the
// view-based component's `mount` did.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { numberInputPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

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
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<NumberInputPartState> | undefined;
  /** The root element. */
  ref?: unknown | undefined;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "min",
  "max",
  "step",
  "precision",
  "disabled",
  "readOnly",
  "label",
  "onChange",
  "onValueChange",
  "format",
  "parse",
  "name",
  "render",
] as const;

export function NumberInput(props: NumberInputProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const handle = usePrimitive(numberInputPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    ...(local.min === undefined ? {} : { min: local.min }),
    ...(local.max === undefined ? {} : { max: local.max }),
    ...(local.step === undefined ? {} : { step: local.step }),
    ...(local.precision === undefined ? {} : { precision: local.precision }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    label: local.label ?? "",
    name: local.name ?? "",
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.format === undefined ? {} : { format: local.format }),
    ...(local.parse === undefined ? {} : { parse: local.parse }),
  }));
  // Every part is read unconditionally; the carrier is `when`-gated on `name`.
  const control = usePart(handle, "control", () => ({}));
  const decrement = usePart(handle, "decrement", () => ({}));
  const increment = usePart(handle, "increment", () => ({}));
  const group = usePart(handle, "group", () => ({
    children: (
      <>
        {control}
        {decrement}
        {increment}
      </>
    ),
  }));
  const carrier = usePart(handle, "input", () => ({}));

  return usePart<NumberInputPartState>(
    handle,
    "root",
    () => ({
      ...element,
      children: (
        <>
          {group}
          {carrier}
        </>
      ),
    }),
    local.render,
  );
}
