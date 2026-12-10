// A time input: an hour, a minute and, on a 12-hour clock, AM or PM, each a
// spinbutton segment, or one "HH:MM" text field in the single-field shape.
//
// The segments are the same ones a segmented `DateInput` shows. The single
// field is the headless primitive's: it owns the text, the parsing and the
// wrapping steps, and React writes its `value` only when it changed, so the
// caret stays put.
//
// @stable — follows semver.

import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { createDetails, timeInputPrimitive } from "@bevelo/core";
import type { ChangeDetails, TimeValue } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import type { TimeInputApi } from "./compat/time-input";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import { useSegmentedInput } from "./segmented-input";
import type { SegmentChangeReason } from "./segmented-input";

export type TimeValueInput = TimeValue | string | null | undefined;

/** Why a `TimeInput`'s value wants to change. */
export type TimeInputChangeReason = SegmentChangeReason;

/** What `onChange` receives after the value: why, the event, and `cancel()`. */
export type TimeInputChangeDetails = ChangeDetails<TimeInputChangeReason>;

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

/** A time as the segments take it: `HH:mm[:ss]`, `null` for empty, `undefined` for left out. */
function toSegmentValue(input: TimeValueInput): string | null | undefined {
  if (input === undefined || input === null || typeof input === "string") return input;
  return toTimeString(input, false);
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
  /** Accessible name of the time. Inside a `Field` with none, the field's label names it. */
  label?: string | undefined;
  /** BCP 47 tag whose order, day period names and default clock the segments use. */
  locale?: string | undefined;
  /** Show the hour as 1..12 with AM or PM. */
  hour12?: boolean | undefined;
  /** 12 or 24 hours; left out, the locale's clock. */
  hourCycle?: 12 | 24 | undefined;
  granularity?: "hour" | "minute" | "second" | undefined;
  /** Render one "HH:MM" text field instead of segments. */
  singleField?: boolean | undefined;
  /** Reports the time: `"HH:mm"` or `null` when the host passed a string or
   * `null`, a `TimeValue` or `undefined` otherwise. */
  onChange?: ((value: any, details: TimeInputChangeDetails) => void) | undefined;
  /** Drives the time from outside, once it is mounted. */
  controller?: Controller<TimeInputApi> | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element in the single-field shape. It receives the part's props and state. */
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

const isStringMode = (props: TimeInputProps): boolean =>
  typeof props.value === "string" || props.value === null || typeof props.defaultValue === "string";

export function TimeInput(props: TimeInputProps): ReactNode {
  return props.singleField === true ? createElement(SingleFieldTimeInput, props) : createElement(SegmentedTimeInput, props);
}

TimeInput.displayName = "time-input";

function SegmentedTimeInput(props: TimeInputProps): ReactNode {
  const {
    value,
    defaultValue,
    minuteStep,
    disabled = false,
    readOnly = false,
    required = false,
    name,
    label,
    locale = "en-US",
    hour12,
    hourCycle,
    granularity = "minute",
    singleField: _singleField,
    onChange,
    controller,
    className,
    style,
    render: _render,
    ref,
    ...element
  } = props;
  const strings = isStringMode(props);
  const report = useCallback(
    (next: string | null, details: TimeInputChangeDetails) => {
      if (onChange === undefined) return;
      onChange(strings ? next : toTimeValue(next), details);
    },
    [onChange, strings],
  );
  const { api, element: group } = useSegmentedInput({
    kind: "time",
    value: toSegmentValue(value),
    defaultValue: toSegmentValue(defaultValue),
    granularity,
    hourCycle: hourCycle ?? (hour12 === undefined ? undefined : hour12 ? 12 : 24),
    locale,
    min: undefined,
    max: undefined,
    unavailable: undefined,
    steps: { minute: minuteStep === 5 || minuteStep === 15 ? minuteStep : 1 },
    disabled,
    readOnly,
    required,
    name,
    label,
    onChange: report,
    slot: "time-input",
    id: undefined,
    className,
    style,
    ref: ref as Ref<HTMLElement> | undefined,
    element,
  });
  useControllerAttach(controller, api);
  return group;
}

function SingleFieldTimeInput(props: TimeInputProps): ReactNode {
  const {
    value: valueInput,
    defaultValue: defaultValueInput,
    minuteStep,
    disabled = false,
    readOnly = false,
    required,
    name,
    label = "Time",
    locale: _locale,
    hour12: hour12Prop,
    hourCycle,
    granularity,
    singleField = true,
    onChange,
    controller,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const strings = isStringMode(props);
  const withSeconds = granularity === "second";
  const valueKey = timeValueKey(valueInput);
  const value = useMemo(() => toTimeValue(valueInput), [valueKey]);
  const defaultValueKey = timeValueKey(defaultValueInput);
  const defaultValue = useMemo(() => toTimeValue(defaultValueInput), [defaultValueKey]);
  const hour12 = hour12Prop ?? (hourCycle === 12);

  const changeStateRef = useRef({ strings, withSeconds, onChange });
  changeStateRef.current = { strings, withSeconds, onChange };
  const stableOnChange = useCallback((next: TimeValue | undefined) => {
    const s = changeStateRef.current;
    s.onChange?.(
      s.strings ? (next ? toTimeString(next, s.withSeconds) : null) : next,
      createDetails<TimeInputChangeReason>({ reason: "input-change" }),
    );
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
    ...(onChange === undefined ? {} : { onChange: stableOnChange }),
  });
  const state = handle.state as unknown as TimeInputPartState;
  useControllerAttach(controller, {
    getValue: () => (state.value === undefined ? null : toTimeString(state.value, withSeconds)),
    setValue: (next) => {
      if (next === null) {
        handle.api.setSingleText("");
        handle.api.commit();
        return true;
      }
      const parsed = toTimeValue(next);
      if (parsed === undefined) return false;
      handle.api.setSingleText(toTimeString(parsed, withSeconds));
      handle.api.commit();
      return true;
    },
    clear: () => {
      handle.api.setSingleText("");
      handle.api.commit();
      return true;
    },
    focus: () => {},
  } satisfies TimeInputApi);

  const single = usePart(handle, "input", {});
  const hiddenInput = name
    ? createElement("input", {
        type: "hidden",
        name,
        required,
        value: toTimeString(state.value, withSeconds),
      })
    : null;

  return usePart<TimeInputPartState>(
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, single, hiddenInput),
    },
    render,
  );
}

// The compatibility names for this entry.
export * from "./compat/time-input";

export { DateInputSegment as TimeInputSegment } from "./date-input";

/** A controller for a time input, attached while its field is mounted. */
export function createTimeInputController(): Controller<TimeInputApi> {
  return createController<TimeInputApi>();
}
