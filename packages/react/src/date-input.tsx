/**
 * @stable
 *
 * The date field on the headless path: the primitive owns the date, the raw text,
 * the commit rule, the arrow stepping, the derived picker name and every
 * attribute; React owns the elements and the one DOM fact the kernel cannot hold —
 * the input node `api.focus()` reaches.
 *
 * The markup: `div[data-slot="date-input"][data-part="input"]`
 * containing the `input[type="text"]` and the disclosure button
 * (`button[data-picker-toggle]` with a decorative `▾`). The `▾` is placed here
 * because a slot carries attributes and not content.
 *
 * Host channels: `className`/`style`/`data-*`/`aria-*` land on the root, `id` on
 * the input (the element a label would name), and `ref` receives the root
 * element. The api, with `focus()` wired to the input, is attached to a
 * `controller` while the field is mounted.
 */
import { createElement, Fragment, useContext, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import {
  createDetails,
  dateInputPrimitive,
  type ChangeDetails,
  type DateInputPartState,
  type PrimitiveDateInputApi,
} from "@bevelo/core";
import { formatISODate, parseDate } from "@bevelo/date";
import type { CivilDate } from "@bevelo/date";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { FieldContext } from "./field-context";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import { SegmentContext, useSegmentedInput } from "./segmented-input";
import type { SegmentChangeReason, SegmentData } from "./segmented-input";

export type DateGranularity = "day" | "hour" | "minute" | "second";
export type DateUnavailable =
  | ((isoDate: string) => boolean)
  | { readonly weekday?: readonly number[] | undefined };

/** One segment of a segmented `DateInput`, in the order the locale shows them. */
export type DateSegmentData = SegmentData;

/** Why a `DateInput`'s value wants to change. */
export type DateInputChangeReason = SegmentChangeReason;

/** What `onChange` receives after the value: why, the event, and `cancel()`. */
export type DateInputChangeDetails = ChangeDetails<DateInputChangeReason>;

/** Options every write method on a controller takes. */
export type DateInputChangeOptions = { readonly reason?: DateInputChangeReason; readonly event?: Event };

/** The kernel api plus segmented & focus methods. */
export interface DateInputApi extends PrimitiveDateInputApi {
  focus(segment?: string): void;
  /** Returns false when the date can't be shown, or when the change was canceled. */
  setValue(next: string | null, options?: DateInputChangeOptions): boolean;
  clear(options?: DateInputChangeOptions): boolean;
}

export type DateInputProps = {
  /** Controlled date (`CivilDate`, ISO string, or `null`). */
  value?: any;
  /** Starting date when uncontrolled (`CivilDate` or ISO string). */
  defaultValue?: any;
  /** Earliest selectable day. */
  min?: CivilDate | string;
  /** Latest selectable day. */
  max?: CivilDate | string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  /** Accessible name of the field. */
  label?: string;
  /** BCP 47 tag whose field order `Intl.DateTimeFormat` uses. */
  locale?: string;
  /** Granularity when using segmented date/datetime values. */
  granularity?: DateGranularity;
  hourCycle?: 12 | 24;
  unavailable?: DateUnavailable;
  /** What arrows step from when there is no value; never the host clock. */
  today?: CivilDate;
  /** Whether the picker button is rendered. */
  pickable?: boolean;
  /** Overrides the picker button's accessible name. */
  pickerLabel?: string;
  /** Reports the value: an ISO string or `null` when segmented, a `CivilDate` otherwise. */
  onChange?: (date: any, details: DateInputChangeDetails) => void;
  /** Called with the raw text when a commit cannot be parsed or is out of range. */
  onInvalid?: (text: string) => void;
  /** The picker button's only job: say that a panel was requested. */
  onOpenPicker?: () => void;
  children?: ((state: { readonly segments: readonly DateSegmentData[] }) => ReactNode) | ReactNode;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<DateInputPartState>, DateInputPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api while mounted. */
  controller?: Controller<DateInputApi>;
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

const isoBound = (input: CivilDate | string | undefined): string | undefined =>
  input === undefined || typeof input === "string" ? input : formatISODate(input);

/** One segment of a `DateInput` whose children lay the segments out. */
export function DateInputSegment({
  segment,
  ...rest
}: Omit<ComponentPropsWithoutRef<"input">, "value" | "children"> & {
  readonly segment: DateSegmentData;
  /** What the text between segments shows instead of the locale's own. */
  readonly children?: ReactNode;
}): ReactNode {
  const context = useContext(SegmentContext);
  if (context === null) {
    throw new Error("<DateInputSegment> must be rendered by a DateInput's children.");
  }
  return context.render(segment, rest);
}
DateInputSegment.displayName = "DateInputSegment";

function SegmentedDateInput(props: DateInputProps): ReactElement {
  const {
    value,
    defaultValue,
    min,
    max,
    disabled = false,
    readOnly = false,
    required = false,
    name,
    label,
    locale = "en-US",
    granularity = "day",
    hourCycle,
    unavailable,
    onChange,
    children,
    id,
    className,
    style,
    ref,
    controller,
    today: _today,
    pickable: _pickable,
    pickerLabel: _pickerLabel,
    onInvalid: _onInvalid,
    onOpenPicker: _onOpenPicker,
    render: _render,
    ...element
  } = props;
  const isoValue = (input: unknown): string | null | undefined =>
    input === undefined || input === null || typeof input === "string" ? input : formatISODate(input as CivilDate);
  const { api, element: group } = useSegmentedInput({
    kind: "date",
    value: isoValue(value),
    defaultValue: isoValue(defaultValue),
    granularity,
    hourCycle,
    locale,
    min: isoBound(min),
    max: isoBound(max),
    unavailable,
    disabled,
    readOnly,
    required,
    name,
    label,
    onChange,
    slot: "date-input",
    id,
    className,
    style,
    ref,
    children:
      typeof children === "function"
        ? (segments) => children({ segments })
        : children === undefined
          ? undefined
          : () => children,
    element,
  });

  const controllerApi = useMemo<DateInputApi>(() => {
    const date = (): CivilDate | undefined => {
      const current = api.getValue();
      return current === null ? undefined : parseDate(current.slice(0, 10));
    };
    return {
      value: date,
      text: () => api.getValue() ?? "",
      setText: (next) => {
        api.setValue(next === "" ? null : next);
      },
      setValue: (next, options) => api.setValue(next, options),
      clear: (options) => api.clear(options),
      commit: date,
      step: date,
      openPicker: () => {},
      isInvalid: () => api.isInvalid(),
      focus: (segment) => api.focus(segment),
    };
  }, [api]);
  useControllerAttach(controller, controllerApi);
  return group;
}

export function DateInput(props: DateInputProps): ReactElement {
  const field = useContext(FieldContext);
  const {
    value,
    defaultValue,
    min,
    max,
    granularity,
    hourCycle,
    unavailable,
    name,
    required,
    children,
  } = props;

  const isSegmented =
    typeof value === "string" ||
    value === null ||
    typeof defaultValue === "string" ||
    typeof min === "string" ||
    typeof max === "string" ||
    children !== undefined ||
    granularity !== undefined ||
    hourCycle !== undefined ||
    unavailable !== undefined ||
    name !== undefined ||
    required !== undefined ||
    field !== null;

  if (isSegmented) {
    return createElement(SegmentedDateInput, props);
  }
  return createElement(LegacyDateInput, props);
}

function LegacyDateInput(props: DateInputProps): ReactElement {
  const {
    value,
    defaultValue,
    min,
    max,
    disabled = false,
    readOnly = false,
    label = "Date",
    locale = "en-US",
    today,
    pickable = true,
    pickerLabel = "",
    onChange,
    onInvalid,
    onOpenPicker,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const minKey = min === undefined ? "" : typeof min === "string" ? min : `${min.year}-${min.month}-${min.day}`;
  const maxKey = max === undefined ? "" : typeof max === "string" ? max : `${max.year}-${max.month}-${max.day}`;
  const resolvedMin = useMemo(() => (typeof min === "string" ? parseDate(min) : min), [minKey]);
  const resolvedMax = useMemo(() => (typeof max === "string" ? parseDate(max) : max), [maxKey]);
  const handle = usePrimitive(dateInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(resolvedMin === undefined ? {} : { min: resolvedMin }),
    ...(resolvedMax === undefined ? {} : { max: resolvedMax }),
    ...(today === undefined ? {} : { today }),
    disabled,
    readOnly,
    label,
    locale,
    pickable,
    pickerLabel,
    ...(onChange === undefined
      ? {}
      : {
          onChange: (date: CivilDate | undefined) =>
            onChange(date, createDetails<DateInputChangeReason>({ reason: "input-change" })),
        }),
    ...(onInvalid === undefined ? {} : { onInvalid }),
    ...(onOpenPicker === undefined ? {} : { onOpenPicker }),
  });

  const kernel = handle.api;
  const control = useRef<HTMLInputElement | null>(null);

  // The controller api: the kernel's, plus focus, which reads the node at call
  // time so the api stays valid for the instance's lifetime.
  const controllerApi = useMemo<DateInputApi>(
    () => ({
      value: () => kernel.value(),
      text: () => kernel.text(),
      setText: (next) => kernel.setText(next),
      setValue: (next) => {
        kernel.setText(next ?? "");
        return true;
      },
      clear: () => {
        kernel.setText("");
        return true;
      },
      commit: () => kernel.commit(),
      step: (direction, weeks) => kernel.step(direction, weeks),
      openPicker: () => kernel.openPicker(),
      isInvalid: () => kernel.isInvalid(),
      focus: () => control.current?.focus(),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  // The `▾` is component-owned content, so it is placed here: the kernel has no
  // content slot.
  const icon = usePart(handle as never, "picker-icon", { children: "\u25be" });
  const picker = usePart(handle as never, "picker", { children: icon });
  const field = usePart<DateInputPartState>(handle as never, "input", {
    id,
    ref: elementRef(control, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });

  return usePart<DateInputPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, field, picker),
    },
    render as never,
  ) as ReactElement;
}

DateInput.displayName = "date-input";

/** A controller for a `DateInput`: its api, once the field is mounted. */
export function createDateInputController(): Controller<DateInputApi> {
  return createController<DateInputApi>();
}

