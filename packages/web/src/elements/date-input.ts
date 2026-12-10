// <bevelo-date-input> — strict custom element: a typed date field that parses the
// locale's order, with an optional picker button (`pickable`) that reports
// `bevelo-open-picker`. Form-associated: the date is submitted as `YYYY-MM-DD`.
//
// A `granularity`, an `hour-cycle`, `unavailable` days, `required` or ISO text
// in `value`/`default-value` asks for the segmented field instead: one input
// per part of the locale's format, driven by the segment reducer in
// @bevelo/core. It reports ISO text (or `null`) through `bevelo-change`,
// submits that text, and `renderSegment` replaces each segment's element.
//
// @stable — follows semver.

import { dateInputPrimitive } from "@bevelo/core/primitives/date-input";
import {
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
  DateSegment,
  DateSegmentBuffer,
  DateSegmentValues,
  DateUnavailable,
  PrimitiveDateInputApi,
} from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import type { FormAssociation, StrictElementContext } from "../strict/element";
import { toFormValue } from "../strict/form-value";
import type { StrictElementDescription, StrictTreeChild } from "../strict/element";

/** The kernel api plus the methods that need the element. */
export interface DateInputApi extends PrimitiveDateInputApi {
  focus(segment?: string): void;
  setValue(next: string | null): void;
  clear(): void;
}

/** What a `renderSegment` property receives: the segment and the props its input needs. */
export interface DateInputSegmentRender {
  readonly segment: DateSegment;
  /** The attributes and listeners of the default element; spread them on your own. */
  readonly element: StrictTreeChild;
}

interface Segmented {
  values: DateSegmentValues;
  ownIso: string | null;
  buffer: DateSegmentBuffer;
  readonly inputs: Map<string, HTMLElement>;
}

type Instance = StrictElementContext["instance"];
type Options = Record<string, unknown>;

const fields = new WeakMap<object, Segmented>();

function segmentedOptions(options: Options): boolean {
  return (
    typeof options.value === "string" ||
    typeof options.defaultValue === "string" ||
    options.granularity !== undefined ||
    options.hourCycle !== undefined ||
    options.unavailable !== undefined ||
    options.required === true
  );
}

function fieldOf(instance: Instance): Segmented {
  let field = fields.get(instance);
  if (field === undefined) {
    const options = instance.options() as Options;
    const granularity = (options.granularity as DateGranularity | undefined) ?? "day";
    const start = parseDateSegments(options.rawValue ?? options.rawDefault);
    field = {
      values: start,
      ownIso: dateSegmentsIso(parseDateSegments(options.rawDefault), granularity),
      buffer: EMPTY_SEGMENT_BUFFER,
      inputs: new Map(),
    };
    fields.set(instance, field);
  }
  return field;
}

function currentIso(instance: Instance): string | null {
  const options = instance.options() as Options;
  const granularity = (options.granularity as DateGranularity | undefined) ?? "day";
  return typeof options.rawValue === "string" || options.rawValue === null
    ? dateSegmentsIso(parseDateSegments(options.rawValue), granularity)
    : fieldOf(instance).ownIso;
}

function commit(host: HTMLElement, instance: Instance, next: DateSegmentValues): void {
  const field = fieldOf(instance);
  const options = instance.options() as Options;
  field.values = next;
  const iso = dateSegmentsIso(next, (options.granularity as DateGranularity | undefined) ?? "day");
  const before = currentIso(instance);
  if (options.rawValue === undefined) field.ownIso = iso;
  (host as unknown as { renderNow(): void }).renderNow();
  if (iso !== before) (options.onChange as ((value: string | null) => void) | undefined)?.(iso);
}

function invalidOf(instance: Instance): boolean {
  const options = instance.options() as Options;
  return dateSegmentsInvalid(currentIso(instance), {
    min: options.min as { year: number; month: number; day: number } | undefined,
    max: options.max as { year: number; month: number; day: number } | undefined,
    unavailable: options.unavailable as DateUnavailable | undefined,
  });
}

const dateField: FormAssociation = {
  value: (instance) => {
    const options = instance.options() as Options;
    if (options.segmented === true) return currentIso(instance);
    const controlled = options.value;
    return toFormValue(controlled !== undefined ? controlled : (instance.get() as { internal?: unknown }).internal);
  },
};

function composeSegmented({ instance, host, options }: StrictElementContext): readonly StrictTreeChild[] {
  const field = fieldOf(instance);
  if (typeof options.rawValue === "string") field.values = parseDateSegments(options.rawValue);
  const locale = (options.locale as string | undefined) ?? "en-US";
  const granularity = (options.granularity as DateGranularity | undefined) ?? "day";
  const hour12 = dateSegmentsHour12(options.hourCycle as 12 | 24 | undefined, locale);
  const segments = dateSegmentList(field.values, { locale, granularity, hour12 });
  const editable = segments.filter((segment) => segment.editable).map((segment) => segment.type);
  const disabled = options.disabled === true;
  const iso = currentIso(instance);
  const invalid = invalidOf(instance);
  const render = (host as unknown as { renderSegment?: (input: DateInputSegmentRender) => StrictTreeChild } | undefined)
    ?.renderSegment;

  const segmentNode = (segment: DateSegment): StrictElementDescription => {
    if (!segment.editable) {
      return {
        tag: "span",
        key: segment.key,
        attrs: { "data-slot": "date-input-segment", "data-type": "literal", "aria-hidden": "true" },
        children: [segment.text],
      };
    }
    return {
      tag: "input",
      key: segment.key,
      attrs: {
        type: "text",
        inputmode: segment.type === "dayPeriod" ? "text" : "numeric",
        readonly: true,
        "aria-label": segment.type,
        "data-slot": "date-input-segment",
        "data-type": segment.type,
        placeholder: segment.placeholder,
        value: segment.text,
        disabled: disabled ? true : undefined,
      },
      ref: (node) => {
        if (node instanceof HTMLElement) field.inputs.set(segment.type, node);
        else field.inputs.delete(segment.type);
      },
      on: {
        keydown: (event) => {
          if (disabled || options.readOnly === true || host === undefined) return;
          const result = dateSegmentKey(field.values, segment.type, (event as KeyboardEvent).key, field.buffer, hour12);
          if (result === undefined) return;
          event.preventDefault();
          field.buffer = result.buffer;
          if (result.changed) commit(host, instance, result.values);
          if (result.move !== 0) field.inputs.get(editable[editable.indexOf(segment.type) + result.move] ?? "")?.focus();
        },
      },
    };
  };

  return [
    {
      tag: "div",
      key: "segmented",
      attrs: {
        role: "group",
        "aria-label": (options.label as string | undefined) ?? "Date",
        "aria-disabled": disabled ? "true" : undefined,
        "aria-invalid": invalid ? "true" : undefined,
        "data-slot": "date-input",
        "data-part": "input",
        "data-state": iso ? "filled" : "empty",
        "data-disabled": disabled ? "" : undefined,
        "data-readonly": options.readOnly === true ? "" : undefined,
        "data-invalid": invalid ? "" : undefined,
      },
      children: segments.map((segment) => {
        const element = segmentNode(segment);
        return render === undefined ? element : render({ segment, element });
      }),
    },
  ];
}

export const UiDateInputElement = defineStrictElement(dateInputPrimitive, {
  tag: "bevelo-date-input",
  form: dateField,
  bindings: {
    value: "text",
    defaultValue: "text",
    min: "text",
    max: "text",
    granularity: "text",
    hourCycle: "number",
    required: "boolean",
  },
  properties: ["renderSegment", "unavailable"],
  events: {
    onChange: "bevelo-change",
    onInvalid: "bevelo-invalid",
    onOpenPicker: "bevelo-open-picker",
  },
  mapOptions: (options, host) => {
    const unavailable = (host as unknown as { unavailable?: DateUnavailable } | undefined)?.unavailable;
    const segmented = segmentedOptions({ ...options, unavailable });
    const civil = (input: unknown) => (typeof input === "string" ? toCivilDate(input) : (input ?? undefined));
    return {
      ...options,
      unavailable,
      segmented,
      rawValue: options.value,
      rawDefault: options.defaultValue,
      value: segmented ? undefined : civil(options.value),
      defaultValue: segmented ? undefined : civil(options.defaultValue),
      min: civil(options.min),
      max: civil(options.max),
    };
  },
  compose: (context) =>
    context.options.segmented === true
      ? composeSegmented(context)
      : [context.part("root", [context.part("input"), context.part("picker", [context.part("picker-icon", ["▾"])])])],
  // The segmented field answers through its own inputs; the options decide
  // which shape is live, so every read picks it afresh.
  extendApi: (base, host): DateInputApi => {
    const instance = (host as unknown as { instance: Instance }).instance;
    const kernel = base as PrimitiveDateInputApi;
    const plain: DateInputApi = {
      ...kernel,
      setValue: (next) => kernel.setText(next ?? ""),
      clear: () => kernel.setText(""),
      focus: () => host.querySelector("input")?.focus(),
    };
    return new Proxy(plain, {
      get: (target, key) => ((instance.options() as Options).segmented === true ? segmentedApi(host, instance) : target)[key as keyof DateInputApi],
    });
  },
});

function segmentedApi(host: HTMLElement, instance: Instance): DateInputApi {
  const field = fieldOf(instance);
  const dateOf = () => toCivilDate(currentIso(instance)?.slice(0, 10));
  const set = (next: string | null) => commit(host, instance, parseDateSegments(next));
  const first = () => [...field.inputs.keys()][0];
  return {
    value: dateOf,
    text: () => currentIso(instance) ?? "",
    setText: set,
    setValue: set,
    clear: () => commit(host, instance, EMPTY_DATE_SEGMENTS),
    commit: dateOf,
    step: dateOf,
    openPicker: () => {},
    isInvalid: () => invalidOf(instance),
    focus: (segment) => field.inputs.get(segment ?? first() ?? "")?.focus(),
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-date-input": InstanceType<typeof UiDateInputElement>;
  }
}
