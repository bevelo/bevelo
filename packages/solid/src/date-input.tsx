// The Solid adapter for the date-input primitive.
//
// The primitive owns the date, the raw text, the commit rule, the arrow stepping,
// the derived picker name and every attribute; Solid owns the elements and the
// input node a host ref reaches.
//
// The markup: `div[data-slot="date-input"][data-part="input"]`
// containing the text input and the disclosure button (`button[data-picker-toggle]`
// with a decorative `▾`). The `▾` is placed here because a slot carries
// attributes and not content.
//
// @stable — follows semver.

import { createContext, createEffect, createMemo, createSignal, For, Show, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import {
  dateInputPrimitive,
  dateSegmentKey,
  dateSegmentList,
  dateSegmentsHour12,
  dateSegmentsInvalid,
  dateSegmentsIso,
  EMPTY_DATE_SEGMENTS,
  EMPTY_SEGMENT_BUFFER,
  parseDateSegments,
  toCivilDate,
} from "@bevelo/core";
import type {
  DateGranularity,
  DateInputPartState,
  DateSegment,
  DateSegmentValues,
  DateUnavailable,
  PrimitiveDateInputApi,
  PrimitiveDateInputOptions,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

/**
 * A civil date. `@bevelo/date` is not a Solid dependency, so the wrapper names
 * the shape structurally; a host's `CivilDate` from that package is the same type.
 */
interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** The kernel api plus the methods that need the elements Solid owns. */
export interface DateInputApi extends PrimitiveDateInputApi {
  focus(segment?: string): void;
  setValue(next: string | null): void;
  clear(): void;
}

export type DateInputProps = {
  /** A civil date, or ISO text for the segmented field (which reports ISO text or `null`). */
  value?: CivilDate | string | null;
  defaultValue?: CivilDate | string;
  min?: CivilDate | string;
  max?: CivilDate | string;
  /** Segmented field: how much of a date-time it edits. */
  granularity?: DateGranularity;
  /** Segmented field: `12` adds the day period segment, `24` drops it. */
  hourCycle?: 12 | 24;
  /** Segmented field: days that mark the field invalid. */
  unavailable?: DateUnavailable;
  /** Segmented field: a named field renders a hidden ISO input. */
  name?: string;
  required?: boolean;
  /** Segmented field: the host's own segment markup, usually one `DateInputSegment` each. */
  children?: (state: { readonly segments: readonly DateSegment[] }) => JSX.Element;
  /** Receives the field's api while it is mounted. */
  controller?: Controller<DateInputApi>;
  disabled?: boolean;
  readOnly?: boolean;
  /** Accessible name of the field. */
  label?: string;
  /** BCP 47 tag whose numeric field order `parseDate` uses. */
  locale?: string;
  /** What arrows step from when there is no value; never the host clock. */
  today?: CivilDate;
  /** Whether the picker button is rendered. */
  pickable?: boolean;
  /** Overrides the picker button's accessible name. */
  pickerLabel?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a civil date, or the segmented field's ISO text
  onChange?: (date: any) => void;
  /** Called with the raw text when a commit cannot be parsed or is out of range. */
  onInvalid?: (text: string) => void;
  /** The picker button's only job: say that a panel was requested. */
  onOpenPicker?: () => void;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<DateInputPartState>;
  /** The text input (the control a label would name). */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "min",
  "max",
  "disabled",
  "readOnly",
  "label",
  "locale",
  "today",
  "pickable",
  "pickerLabel",
  "onChange",
  "onInvalid",
  "onOpenPicker",
  "id",
  "render",
  "ref",
] as const;

const SEGMENTED_KEYS = ["granularity", "hourCycle", "unavailable", "name", "required", "children", "controller"] as const;

interface SegmentScope {
  readonly disabled: () => boolean;
  readonly register: (type: string, node: HTMLInputElement | null) => void;
  readonly keydown: (segment: DateSegment, event: KeyboardEvent) => void;
}

const SegmentContext = createContext<SegmentScope>();

/** One segment of a segmented `DateInput`: an input for an editable part, a hidden span for a literal. */
export function DateInputSegment(
  props: { readonly segment: DateSegment; readonly children?: JSX.Element } & Omit<
    JSX.InputHTMLAttributes<HTMLInputElement>,
    "value" | "children"
  >,
): JSX.Element {
  const scope = useContext(SegmentContext);
  const [local, rest] = splitProps(props, ["segment", "children"]);
  return (
    <Show
      when={local.segment.editable}
      fallback={
        <span data-slot="date-input-segment" data-type="literal" aria-hidden="true">
          {local.children ?? local.segment.text}
        </span>
      }
    >
      <input
        type="text"
        inputMode={local.segment.type === "dayPeriod" ? "text" : "numeric"}
        readOnly
        aria-label={local.segment.type}
        data-slot="date-input-segment"
        data-type={local.segment.type}
        placeholder={local.segment.placeholder}
        value={local.segment.text}
        disabled={scope?.disabled() === true ? true : undefined}
        ref={(node) => scope?.register(local.segment.type, node)}
        onKeyDown={(event) => scope?.keydown(local.segment, event)}
        {...rest}
      />
    </Show>
  );
}

function SegmentedDateInput(props: DateInputProps): JSX.Element {
  const [local, element] = splitProps(props, [...OPTION_KEYS, ...SEGMENTED_KEYS]);
  const granularity = (): DateGranularity => local.granularity ?? "day";
  const locale = (): string => local.locale ?? "en-US";
  const [values, setValues] = createSignal<DateSegmentValues>(
    parseDateSegments(local.value !== undefined ? local.value : local.defaultValue),
  );
  const [ownIso, setOwnIso] = createSignal(dateSegmentsIso(parseDateSegments(local.defaultValue), granularity()));
  createEffect(() => {
    if (local.value !== undefined) setValues(parseDateSegments(local.value));
  });
  const currentIso = (): string | null =>
    local.value !== undefined ? dateSegmentsIso(parseDateSegments(local.value), granularity()) : ownIso();
  const hour12 = (): boolean => dateSegmentsHour12(local.hourCycle, locale());
  const segments = createMemo(() =>
    dateSegmentList(values(), { locale: locale(), granularity: granularity(), hour12: hour12() }),
  );
  const invalid = (): boolean =>
    dateSegmentsInvalid(currentIso(), { min: local.min, max: local.max, unavailable: local.unavailable });
  const inputs = new Map<string, HTMLInputElement>();
  let buffer = EMPTY_SEGMENT_BUFFER;

  const commit = (next: DateSegmentValues): void => {
    setValues(next);
    const iso = dateSegmentsIso(next, granularity());
    if (iso === currentIso()) return;
    if (local.value === undefined) setOwnIso(iso);
    local.onChange?.(iso);
  };
  const editable = (): string[] => segments().filter((s) => s.editable).map((s) => s.type);
  const focusSegment = (type: string | undefined): void => {
    if (type !== undefined) inputs.get(type)?.focus();
  };
  const scope: SegmentScope = {
    disabled: () => local.disabled === true,
    register: (type, node) => {
      if (node === null) inputs.delete(type);
      else inputs.set(type, node);
    },
    keydown: (segment, event) => {
      if (local.disabled === true || local.readOnly === true) return;
      const result = dateSegmentKey(values(), segment.type, event.key, buffer, hour12());
      if (result === undefined) return;
      event.preventDefault();
      buffer = result.buffer;
      if (result.changed) commit(result.values);
      if (result.move !== 0) {
        const order = editable();
        focusSegment(order[order.indexOf(segment.type) + result.move]);
      }
    },
  };
  const dateOf = () => toCivilDate(currentIso()?.slice(0, 10));
  useControllerAttach(local.controller, {
    value: dateOf,
    text: () => currentIso() ?? "",
    setText: (next: string) => commit(parseDateSegments(next)),
    setValue: (next: string | null) => commit(parseDateSegments(next)),
    clear: () => commit(EMPTY_DATE_SEGMENTS),
    commit: dateOf,
    step: dateOf,
    openPicker: () => {},
    isInvalid: invalid,
    focus: (segment?: string) => focusSegment(segment ?? editable()[0]),
  });

  return (
    <SegmentContext.Provider value={scope}>
      <div
        role="group"
        aria-label={local.label ?? "Date"}
        aria-disabled={local.disabled === true ? "true" : undefined}
        aria-invalid={invalid() ? "true" : undefined}
        data-slot="date-input"
        data-part="input"
        data-state={currentIso() ? "filled" : "empty"}
        data-disabled={local.disabled === true ? "" : undefined}
        data-readonly={local.readOnly === true ? "" : undefined}
        data-invalid={invalid() ? "" : undefined}
        id={local.id}
        {...(element as JSX.HTMLAttributes<HTMLDivElement>)}
      >
        {local.children !== undefined ? (
          local.children({
            get segments() {
              return segments();
            },
          })
        ) : (
          <For each={segments()}>{(segment) => <DateInputSegment segment={segment} />}</For>
        )}
        <Show when={local.name !== undefined}>
          <input
            type="hidden"
            name={local.name}
            required={local.required === true || undefined}
            value={currentIso() ?? ""}
          />
        </Show>
      </div>
    </SegmentContext.Provider>
  );
}

/**
 * The date field. A `granularity`, `hourCycle`, `unavailable`, `name`,
 * `required`, ISO text or a `children` function asks for the segmented field:
 * one input per part of the locale's format, driven by the segment reducer in
 * @bevelo/core. Read at setup, as the field's shape is fixed.
 */
export function DateInput(props: DateInputProps): JSX.Element {
  const segmented =
    typeof props.value === "string" ||
    props.value === null ||
    typeof props.defaultValue === "string" ||
    typeof props.min === "string" ||
    typeof props.max === "string" ||
    props.children !== undefined ||
    props.granularity !== undefined ||
    props.hourCycle !== undefined ||
    props.unavailable !== undefined ||
    props.name !== undefined ||
    props.required !== undefined;
  return segmented ? <SegmentedDateInput {...props} /> : <PlainDateInput {...props} />;
}

function PlainDateInput(props: DateInputProps): JSX.Element {
  const [local, element] = splitProps(props, [...OPTION_KEYS, "controller"]);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const civil = (input: CivilDate | string | null | undefined): CivilDate | undefined =>
    typeof input === "object" && input !== null ? input : undefined;
  const options = (): Partial<PrimitiveDateInputOptions> => ({
    ...(civil(local.value) === undefined ? {} : { value: civil(local.value) }),
    ...(civil(local.defaultValue) === undefined ? {} : { defaultValue: civil(local.defaultValue) }),
    ...(civil(local.min) === undefined ? {} : { min: civil(local.min) }),
    ...(civil(local.max) === undefined ? {} : { max: civil(local.max) }),
    ...(local.today === undefined ? {} : { today: local.today }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    label: local.label ?? "Date",
    locale: local.locale ?? "en-US",
    pickable: local.pickable !== false,
    pickerLabel: local.pickerLabel ?? "",
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onInvalid === undefined ? {} : { onInvalid: local.onInvalid }),
    ...(local.onOpenPicker === undefined ? {} : { onOpenPicker: local.onOpenPicker }),
  });

  const handle = usePrimitive(dateInputPrimitive, options);

  // The `▾` is component-owned content, so it is placed here: the kernel has no
  // content slot.
  const icon = usePart(handle, "picker-icon", () => ({ children: "\u25be" }));
  const picker = usePart(handle, "picker", () => ({ children: icon }));

  const hostRef = local.ref as
    | ((node: HTMLInputElement | null) => void)
    | { current: HTMLInputElement | null }
    | null
    | undefined;
  let field: HTMLInputElement | null = null;
  const kernel = handle.api;
  useControllerAttach(local.controller, {
    ...kernel,
    setValue: (next: string | null) => kernel.setText(next ?? ""),
    clear: () => kernel.setText(""),
    focus: () => field?.focus(),
  });
  const input = usePart(handle, "input", () => ({
    id: local.id,
    ref: (node: HTMLInputElement | null) => {
      field = node;
      if (typeof hostRef === "function") {
        hostRef(node);
      } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
        hostRef.current = node;
      }
    },
  }));

  return usePart<DateInputPartState>(
    handle,
    "root",
    () => ({ ...element, children: [input, picker] }),
    local.render,
  );
}

/** A controller for a `DateInput`: its api, once the field is mounted. */
export function createDateInputController(): Controller<DateInputApi> {
  return createController<DateInputApi>();
}
