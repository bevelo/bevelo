// A time input, on the headless kernel — the Solid wrapper.
//
// The primitive owns the field text, the parsing, the wrapping steps and the
// value it reports; Solid owns every input. The two shapes are `when`-gated
// parts keyed off the state's `singleField`, so this wrapper places the ones the
// current state publishes.
//
// @stable — follows semver.

import { Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { parseTimeText, timeInputPrimitive, timeValueText } from "@bevelo/core";
import type { TimeValue } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

/** The root's part state, as a render function sees it. */
interface TimeInputPartState {
  readonly value: TimeValue | undefined;
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly hour12: boolean;
  readonly singleField: boolean;
}

/** A time as a `TimeValue`, or as `"HH:MM"` text. */
export type TimeInputValue = TimeValue | string | null;

export type TimeInputProps = {
  /** Controlled time. Text in means text out: `onChange` then reports `"HH:MM"` or `null`. */
  value?: TimeInputValue | undefined;
  defaultValue?: TimeInputValue | undefined;
  /** Spinbutton increment for minutes: 1, 5 or 15. Anything else is 1. */
  minuteStep?: number | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name of the time, used on the group and the single field. */
  label?: string | undefined;
  /** Show the hour as 1..12 with an AM/PM value text. */
  hour12?: boolean | undefined;
  /** `12` shows a 12-hour clock, `24` a 24-hour one; `hour12` wins when both are set. */
  hourCycle?: 12 | 24 | undefined;
  /** `"second"` submits `HH:MM:00`; the fields stay hour and minute. */
  granularity?: "hour" | "minute" | "second" | undefined;
  /** Render one "HH:MM" text field instead of two spinbuttons. */
  singleField?: boolean | undefined;
  /** Form field name: a named time renders a hidden `HH:MM` input. */
  name?: string | undefined;
  required?: boolean | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a `TimeValue` or `"HH:MM"` text, following the value the host passed
  onChange?: ((value: any) => void) | undefined;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<TimeInputPartState> | undefined;
  /** The root element. */
  ref?: unknown | undefined;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "minuteStep",
  "disabled",
  "readOnly",
  "label",
  "hour12",
  "singleField",
  "hourCycle",
  "granularity",
  "name",
  "required",
  "onChange",
  "render",
] as const;

function toTime(input: TimeInputValue | undefined): TimeValue | undefined {
  if (input === undefined || input === null) return undefined;
  return typeof input === "string" ? parseTimeText(input) : input;
}

export function TimeInput(props: TimeInputProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const textMode = (): boolean =>
    typeof local.value === "string" || local.value === null || typeof local.defaultValue === "string";
  const report = (next: TimeValue | undefined): void => {
    local.onChange?.(textMode() ? (next === undefined ? null : timeValueText(next)) : next);
  };
  const optionsOf = () => {
    const value = toTime(local.value);
    const defaultValue = toTime(local.defaultValue);
    return {
      ...(value === undefined ? {} : { value }),
      ...(defaultValue === undefined ? {} : { defaultValue }),
      ...(local.minuteStep === undefined ? {} : { minuteStep: local.minuteStep }),
      disabled: local.disabled === true,
      readOnly: local.readOnly === true,
      label: local.label ?? "Time",
      hour12: local.hour12 ?? local.hourCycle === 12,
      singleField: local.singleField === true,
      ...(local.onChange === undefined ? {} : { onChange: report }),
    };
  };
  const handle = usePrimitive(timeInputPrimitive, optionsOf);
  const state = (): TimeInputPartState => handle.state() as unknown as TimeInputPartState;

  // A controlled time the host refused must show the host's value again. React's
  // adapter calls `update` after every render, which re-runs the primitive's
  // option sync; Solid only calls it when an option changes, and a refused value
  // never became the prop. Re-asserting the host's options after a gesture is
  // the same rule, from the adapter that has the event.
  const restoreControlled = (): void => {
    if (local.value === undefined) {
      return;
    }
    handle.instance.update(optionsOf());
  };

  // Every part is read unconditionally; `when`-gated parts render nothing. The
  // host handlers chain after the primitive's own input/blur listeners.
  const hour = usePart(handle, "input-segment", () => ({
    onInput: restoreControlled,
    onBlur: restoreControlled,
  }), undefined, { index: 0 });
  const minute = usePart(handle, "input-segment", () => ({
    onInput: restoreControlled,
    onBlur: restoreControlled,
  }), undefined, { index: 1 });
  const separator = usePart(handle, "separator", () => ({ children: ":" }));
  const period = usePart(handle, "period", () => ({
    children: ((): string =>
      (handle.part("period")?.state as { period?: string } | undefined)?.period ?? "AM") as unknown as JSX.Element,
  }));
  const carrier = (): JSX.Element =>
    local.name === undefined ? null : (
      <input
        type="hidden"
        name={local.name}
        required={local.required === true || undefined}
        value={timeValueText(state().value, local.granularity === "second")}
      />
    );
  const single = usePart(handle, "input", () => ({
    onInput: restoreControlled,
    onBlur: restoreControlled,
  }));

  return usePart<TimeInputPartState>(
    handle,
    "root",
    () => ({
      ...element,
      children: (
        <>
          <Show
            when={state().singleField}
            fallback={
              <>
                {hour}
                {separator}
                {minute}
                {period}
              </>
            }
          >
            {single}
          </Show>
          {carrier()}
        </>
      ),
    }),
    local.render,
  );
}
