// The Vue adapter for `DateInput`: the primitive owns the
// text machine, validity and stepping; the wrapper composes the field with the
// picker button, whose `▾` glyph is component-owned content placed here.
//
// A host that asks for a `granularity`, an `hourCycle`, `unavailable` days, a
// form `name`, `required`, ISO text values or its own segment markup gets the
// segmented field instead: one input per part of the locale's format, driven
// by the segment reducer in @bevelo/core. The default slot receives
// `{ segments }` and places `DateInputSegment` for each, the way React's
// render-function children do.
//
// Both shapes expose `{ api }` (template ref) and fill a `controller`.
//
// @stable — follows semver.

import { computed, defineComponent, h, inject, onBeforeUnmount, provide, ref, shallowRef, watch } from "vue";
import type { InjectionKey, PropType, SlotsType, VNodeChild } from "vue";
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
  DateSegment,
  DateSegmentValues,
  DateUnavailable,
  PrimitiveDateInputApi,
} from "@bevelo/core";
import type { CivilDate } from "@bevelo/date";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(dateInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

/** The kernel api plus the methods that need the elements Vue owns. */
export interface DateInputApi extends PrimitiveDateInputApi {
  focus(segment?: string): void;
  setValue(next: string | null): void;
  clear(): void;
}

/** Receives a `DateInput`'s api while it is mounted. */
export interface DateInputController {
  api?: DateInputApi;
}

/** A controller for a `DateInput`: pass it as `controller`, read `api` once mounted. */
export function createDateInputController(): DateInputController {
  return {};
}

type DateValueInput = CivilDate | string | null | undefined;

/** The value a `DateInput` reports: a civil date in object mode, ISO text or `null` in text mode. */
export type DateInputChangeValue = CivilDate | string | null | undefined;

interface SegmentScope {
  readonly disabled: () => boolean;
  readonly register: (type: string, node: HTMLInputElement | null) => void;
  readonly keydown: (segment: DateSegment, event: KeyboardEvent) => void;
}

const segmentScope: InjectionKey<SegmentScope> = Symbol("date-input-segments");

/** One segment of a segmented `DateInput`: an input for an editable part, a hidden span for a literal. */
export const DateInputSegment = defineComponent({
  name: "DateInputSegment",
  props: {
    segment: { type: Object as PropType<DateSegment>, required: true },
  },
  setup(props, { slots }) {
    const scope = inject(segmentScope, null);
    return () => {
      const segment = props.segment;
      if (!segment.editable) {
        return h(
          "span",
          { "data-slot": "date-input-segment", "data-type": "literal", "aria-hidden": "true" },
          slots.default?.() ?? segment.text,
        );
      }
      return h("input", {
        type: "text",
        inputmode: segment.type === "dayPeriod" ? "text" : "numeric",
        readonly: true,
        "aria-label": segment.type,
        "data-slot": "date-input-segment",
        "data-type": segment.type,
        placeholder: segment.placeholder,
        value: segment.text,
        disabled: scope?.disabled() === true ? true : undefined,
        ref: (node: unknown) => scope?.register(segment.type, node instanceof HTMLInputElement ? node : null),
        onKeydown: (event: KeyboardEvent) => scope?.keydown(segment, event),
      });
    };
  },
});

const SegmentedDateInput = defineComponent({
  name: "SegmentedDateInput",
  inheritAttrs: false,
  props: {
    value: { type: [Object, String] as PropType<DateValueInput>, default: undefined },
    defaultValue: { type: [Object, String] as PropType<DateValueInput>, default: undefined },
    min: { type: [Object, String] as PropType<CivilDate | string | undefined>, default: undefined },
    max: { type: [Object, String] as PropType<CivilDate | string | undefined>, default: undefined },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    required: { type: Boolean, default: false },
    name: { type: String as PropType<string | undefined>, default: undefined },
    label: { type: String, default: "Date" },
    locale: { type: String, default: "en-US" },
    granularity: { type: String as PropType<DateGranularity>, default: "day" },
    hourCycle: { type: Number as PropType<12 | 24 | undefined>, default: undefined },
    unavailable: { type: [Function, Object] as PropType<DateUnavailable | undefined>, default: undefined },
    id: { type: String as PropType<string | undefined>, default: undefined },
    controller: { type: Object as PropType<DateInputController>, default: undefined },
  },
  emits: { change: (_value: string | null) => true },
  setup(props, { attrs, slots, emit, expose }) {
    const controlled = (): boolean => props.value !== undefined;
    const values = shallowRef<DateSegmentValues>(
      parseDateSegments(controlled() ? props.value : props.defaultValue),
    );
    const ownIso = ref(dateSegmentsIso(parseDateSegments(props.defaultValue), props.granularity));
    watch(
      () => props.value,
      (next) => {
        if (next !== undefined) values.value = parseDateSegments(next);
      },
    );
    const currentIso = (): string | null =>
      controlled() ? dateSegmentsIso(parseDateSegments(props.value), props.granularity) : ownIso.value;
    const hour12 = computed(() => dateSegmentsHour12(props.hourCycle, props.locale));
    const segments = computed(() =>
      dateSegmentList(values.value, { locale: props.locale, granularity: props.granularity, hour12: hour12.value }),
    );
    const inputs = new Map<string, HTMLInputElement>();
    let buffer = EMPTY_SEGMENT_BUFFER;

    const commit = (next: DateSegmentValues): void => {
      values.value = next;
      const iso = dateSegmentsIso(next, props.granularity);
      if (iso === currentIso()) return;
      if (!controlled()) ownIso.value = iso;
      emit("change", iso);
    };
    const editable = (): string[] => segments.value.filter((s) => s.editable).map((s) => s.type);
    const focusSegment = (type: string | undefined): void => {
      if (type !== undefined) inputs.get(type)?.focus();
    };

    provide(segmentScope, {
      disabled: () => props.disabled,
      register: (type, node) => {
        if (node === null) inputs.delete(type);
        else inputs.set(type, node);
      },
      keydown: (segment, event) => {
        if (props.disabled || props.readOnly) return;
        const result = dateSegmentKey(values.value, segment.type, event.key, buffer, hour12.value);
        if (result === undefined) return;
        event.preventDefault();
        buffer = result.buffer;
        if (result.changed) commit(result.values);
        if (result.move !== 0) {
          const order = editable();
          focusSegment(order[order.indexOf(segment.type) + result.move]);
        }
      },
    });

    const invalid = (): boolean =>
      dateSegmentsInvalid(currentIso(), { min: props.min, max: props.max, unavailable: props.unavailable });
    const dateOf = (): CivilDate | undefined => toCivilDate(currentIso()?.slice(0, 10));
    const api: DateInputApi = {
      value: dateOf,
      text: () => currentIso() ?? "",
      setText: (next) => commit(parseDateSegments(next)),
      setValue: (next) => commit(parseDateSegments(next)),
      clear: () => commit(EMPTY_DATE_SEGMENTS),
      commit: dateOf,
      step: dateOf,
      openPicker: () => {},
      isInvalid: invalid,
      focus: (segment) => focusSegment(segment ?? editable()[0]),
    };
    if (props.controller !== undefined) props.controller.api = api;
    onBeforeUnmount(() => {
      if (props.controller?.api === api) delete props.controller.api;
    });
    expose({ api });

    return () => {
      const iso = currentIso();
      const bad = invalid();
      const children: VNodeChild[] =
        slots.default !== undefined
          ? [slots.default({ segments: segments.value })]
          : segments.value.map((segment) => h(DateInputSegment, { key: segment.key, segment }));
      if (props.name !== undefined) {
        children.push(
          h("input", { type: "hidden", name: props.name, required: props.required || undefined, value: iso ?? "" }),
        );
      }
      return h(
        "div",
        {
          role: "group",
          "aria-label": props.label,
          "aria-disabled": props.disabled ? "true" : undefined,
          "aria-invalid": bad ? "true" : undefined,
          "data-slot": "date-input",
          "data-part": "input",
          "data-state": iso ? "filled" : "empty",
          "data-disabled": props.disabled ? "" : undefined,
          "data-readonly": props.readOnly ? "" : undefined,
          "data-invalid": bad ? "" : undefined,
          id: props.id,
          ...attrs,
        },
        children,
      );
    };
  },
});

export const DateInput = defineComponent({
  name: "DateInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: [Object, String] as PropType<DateValueInput>, required: false, default: undefined },
    modelValue: { type: [Object, String] as PropType<DateValueInput>, required: false, default: undefined },
    defaultValue: { type: [Object, String] as PropType<DateValueInput>, required: false, default: undefined },
    min: { type: [Object, String] as PropType<CivilDate | string>, required: false },
    max: { type: [Object, String] as PropType<CivilDate | string>, required: false },
    today: { type: Object as PropType<CivilDate>, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "Date" },
    locale: { type: String, default: "en-US" },
    pickable: { type: Boolean, default: true },
    pickerLabel: { type: String, default: "" },
    id: { type: String, required: false },
    /** Segmented field: how much of a date-time it edits. */
    granularity: { type: String as PropType<DateGranularity>, default: undefined },
    /** Segmented field: `12` adds the day period segment, `24` drops it. */
    hourCycle: { type: Number as PropType<12 | 24>, default: undefined },
    /** Segmented field: days that mark the field invalid. */
    unavailable: { type: [Function, Object] as PropType<DateUnavailable>, default: undefined },
    /** Segmented field: a named field renders a hidden ISO input. */
    name: { type: String, default: undefined },
    required: { type: Boolean, default: undefined },
    controller: { type: Object as PropType<DateInputController>, default: undefined },
  },
  emits: {
    change: (_value: DateInputChangeValue) => true,
    "update:modelValue": (_value: DateInputChangeValue) => true,
    "update:value": (_value: DateInputChangeValue) => true,
    invalid: (_text: string) => true,
    openPicker: () => true,
  },
  slots: Object as SlotsType<{ default?: (props: { segments: readonly DateSegment[] }) => VNodeChild }>,
  setup(props, { attrs, slots, emit, expose }) {
    const controlledValue = (): DateValueInput => (props.modelValue !== undefined ? props.modelValue : props.value);
    const segmented = (): boolean =>
      typeof controlledValue() === "string" ||
      controlledValue() === null ||
      typeof props.defaultValue === "string" ||
      typeof props.min === "string" ||
      typeof props.max === "string" ||
      slots.default !== undefined ||
      props.granularity !== undefined ||
      props.hourCycle !== undefined ||
      props.unavailable !== undefined ||
      props.name !== undefined ||
      props.required !== undefined;

    const control = ref<HTMLInputElement | null>(null);
    const handle = usePrimitive(
      dateInputPrimitive,
      schema.bind(props, () => {
        const civil = (input: DateValueInput): CivilDate | undefined =>
          typeof input === "object" && input !== null ? input : undefined;
        return {
          value: civil(controlledValue()),
          defaultValue: civil(props.defaultValue),
          min: toCivilDate(props.min),
          max: toCivilDate(props.max),
        };
      }),
    );
    const kernel = handle.api;
    const plainApi: DateInputApi = {
      ...kernel,
      setValue: (next) => kernel.setText(next ?? ""),
      clear: () => kernel.setText(""),
      focus: () => control.value?.focus(),
    };
    const segmentedRef = ref<{ api: DateInputApi } | null>(null);
    const api = new Proxy(plainApi, {
      get: (target, key) => (segmented() ? segmentedRef.value?.api : target)?.[key as keyof DateInputApi],
    });
    if (props.controller !== undefined) props.controller.api = api;
    onBeforeUnmount(() => {
      if (props.controller?.api === api) delete props.controller.api;
    });
    expose({ api });

    return () => {
      if (segmented()) {
        const report = (iso: string | null): void => {
          emit("change", iso);
          emit("update:modelValue", iso);
          emit("update:value", iso);
        };
        return h(
          SegmentedDateInput,
          {
            ...attrs,
            ref: segmentedRef,
            value: controlledValue(),
            defaultValue: props.defaultValue,
            min: props.min,
            max: props.max,
            disabled: props.disabled,
            readOnly: props.readOnly,
            required: props.required === true,
            name: props.name,
            label: props.label,
            locale: props.locale,
            granularity: props.granularity ?? "day",
            hourCycle: props.hourCycle,
            unavailable: props.unavailable,
            id: props.id,
            onChange: report,
          },
          slots.default === undefined ? undefined : { default: slots.default },
        );
      }
      // The `▾` is component-owned content, so it is placed here: the kernel
      // has no content slot.
      const icon = renderPart(handle, "picker-icon", { key: "picker-icon" }, "▾");
      const picker = renderPart(handle, "picker", { key: "picker" }, [icon]);
      const field = renderPart(handle, "input", {
        key: "input",
        id: props.id,
        ref: (node: unknown) => {
          control.value = node as HTMLInputElement | null;
        },
      });
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [field, picker]);
    };
  },
});

/** Props for `DateInput`. */
export type DateInputProps = InstanceType<typeof DateInput>["$props"];
