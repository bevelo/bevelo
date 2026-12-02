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

import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { timeInputPrimitive } from "@bevelo/core";
import type { TimeValue } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

export type TimeValueInput = TimeValue | string | null | undefined;

function toTimeValue(input: TimeValueInput): TimeValue | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "string") return input;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(input.trim());
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return undefined;
  return { hour: Math.min(23, Math.max(0, hour)), minute: Math.min(59, Math.max(0, minute)) };
}

function toTimeString(v: TimeValue | undefined, withSeconds: boolean): string {
  if (!v) return "";
  const hh = String(v.hour).padStart(2, "0");
  const mm = String(v.minute).padStart(2, "0");
  return withSeconds ? `${hh}:${mm}:00` : `${hh}:${mm}`;
}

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
  /** Controlled time (`TimeValue`, `"HH:MM"`, or `null`). */
  value?: TimeValueInput;
  defaultValue?: TimeValueInput;
  /** Spinbutton increment for minutes: 1, 5 or 15. Anything else is 1. */
  minuteStep?: number | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  required?: boolean | undefined;
  name?: string | undefined;
  /** Accessible name of the time, used on the group and the single field. */
  label?: string | undefined;
  /** Show the hour as 1..12 with an AM/PM value text. */
  hour12?: boolean | undefined;
  hourCycle?: 12 | 24 | undefined;
  granularity?: "hour" | "minute" | "second" | undefined;
  /** Render one "HH:MM" text field instead of two spinbuttons. */
  singleField?: boolean | undefined;
  onChange?: ((value: any) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: any) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<TimeInputPartState>, TimeInputPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

function timeValueKey(input: TimeValueInput): string {
  if (input === undefined || input === null) return "";
  return typeof input === "string" ? input : `${input.hour}:${input.minute}`;
}

export function TimeInput(props: TimeInputProps): ReactNode {
  const {
    value: valueInput,
    defaultValue: defaultValueInput,
    minuteStep,
    disabled = false,
    readOnly = false,
    required,
    name,
    label = "Time",
    hour12: hour12Prop,
    hourCycle,
    granularity,
    singleField = false,
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const isStringMode =
    typeof valueInput === "string" ||
    valueInput === null ||
    typeof defaultValueInput === "string";
  const withSeconds = granularity === "second";
  const valueKey = timeValueKey(valueInput);
  const value = useMemo(() => toTimeValue(valueInput), [valueKey]);
  const defaultValueKey = timeValueKey(defaultValueInput);
  const defaultValue = useMemo(() => toTimeValue(defaultValueInput), [defaultValueKey]);
  const hour12 = hour12Prop ?? (hourCycle === 12);

  const changeStateRef = useRef({ isStringMode, withSeconds, onChange, onValueChange });
  changeStateRef.current = { isStringMode, withSeconds, onChange, onValueChange };
  const stableOnChange = useCallback((next: TimeValue | undefined) => {
    const s = changeStateRef.current;
    s.onChange?.(s.isStringMode ? (next ? toTimeString(next, s.withSeconds) : null) : next);
  }, []);
  const stableOnValueChange = useCallback((next: TimeValue | undefined) => {
    const s = changeStateRef.current;
    s.onValueChange?.(s.isStringMode ? (next ? toTimeString(next, s.withSeconds) : null) : next);
  }, []);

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
    ...(onChange === undefined ? {} : { onChange: stableOnChange }),
    ...(onValueChange === undefined ? {} : { onValueChange: stableOnValueChange }),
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
  const period = usePart<{ period?: string }>(handle as never, "period", {
    children: (partState: { period?: string }) => partState.period ?? "AM",
  });
  const single = usePart(handle as never, "input", {});
  const hiddenInput = name
    ? createElement("input", {
        type: "hidden",
        name,
        required,
        value: toTimeString(state.value, withSeconds),
      })
    : null;

  return usePart<TimeInputPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: state.singleField
        ? createElement(Fragment, null, single, hiddenInput)
        : createElement(Fragment, null, hour, separator, minute, period, hiddenInput),
    },
    render,
  );
}

TimeInput.displayName = "time-input";

export { TimeInputRoot, TimeInputInputSegment, TimeInputInput } from "./time-input-parts";
export type { TimeInputRootProps } from "./time-input-parts";
