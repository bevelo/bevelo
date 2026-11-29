// A time input, on the headless kernel.
//
// The primitive owns the field text, the parsing, the wrapping steps and the
// value it reports; React owns every input. The two shapes — two spinbuttons or
// one "HH:MM" field — are `when`-gated parts keyed off the state's `singleField`,
// so this wrapper reads every part and places the ones the shape publishes. A
// host that switches the shape gets the new elements on the next state render.
//
// The field text is a `value` attribute now; the legacy component wrote the DOM
// in an effect. React writes the attribute only when it changed, which is the
// same caret behaviour: a keystroke and the state that follows it agree.
//
// @stable — follows semver.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { timeInputPrimitive } from "@ui-kit/core";
import type { TimeValue } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The root's part state, as a render function sees it. */
interface TimeInputPartState {
  readonly value: TimeValue | undefined;
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly hour12: boolean;
  readonly singleField: boolean;
}

export type TimeInputProps = {
  /** Controlled time. When left out, the field keeps its own copy. */
  value?: TimeValue | undefined;
  defaultValue?: TimeValue | undefined;
  /** Spinbutton increment for minutes: 1, 5 or 15. Anything else is 1. */
  minuteStep?: number | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name of the time, used on the group and the single field. */
  label?: string | undefined;
  /** Show the hour as 1..12 with an AM/PM value text. */
  hour12?: boolean | undefined;
  /** Render one "HH:MM" text field instead of two spinbuttons. */
  singleField?: boolean | undefined;
  onChange?: ((value: TimeValue | undefined) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: TimeValue | undefined) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<TimeInputPartState>, TimeInputPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

export function TimeInput(props: TimeInputProps): ReactNode {
  const {
    value,
    defaultValue,
    minuteStep,
    disabled = false,
    readOnly = false,
    label = "Time",
    hour12 = false,
    singleField = false,
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const handle = usePrimitive(timeInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(minuteStep === undefined ? {} : { minuteStep }),
    disabled,
    readOnly,
    label,
    hour12,
    singleField,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
  });
  const state = handle.state as unknown as TimeInputPartState;

  // Every part is read unconditionally: a `when`-gated part renders null, and
  // calling the hooks conditionally would break React's order.
  const hour = usePart<{ field: string; text: string; valid: boolean }>(
    handle as never,
    "input-segment",
    {},
    undefined,
    { index: 0 },
  );
  const minute = usePart<{ field: string; text: string; valid: boolean }>(
    handle as never,
    "input-segment",
    {},
    undefined,
    { index: 1 },
  );
  const separator = usePart(handle as never, "separator", { children: ":" });
  const single = usePart(handle as never, "input", {});

  return usePart<TimeInputPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: state.singleField
        ? single
        : createElement(Fragment, null, hour, separator, minute),
    },
    render,
  );
}

TimeInput.displayName = "time-input";

export { TimeInputRoot, TimeInputInputSegment, TimeInputInput } from "./time-input-parts";
export type { TimeInputRootProps } from "./time-input-parts";
