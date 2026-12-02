// The Vue adapter for `DatePicker`: the primitive owns
// the text machine and the calendar month; the position binding anchors the
// panel; the panel nests the Vue Calendar; Vue owns the focus
// hand-back (close returns focus to whichever control opened the panel).
//
// A default slot that holds the picker's parts (./date-picker-compound) is the
// composed picker: the host places the field(s), the trigger, the hint and the
// panel with the calendar parts inside. That shape carries what the parts make
// room for: a range (`mode="range"`, two fields, `startName`/`endName`
// carriers), unavailable days, deselecting, range limits, `closeOnSelect`,
// several months and the formats. Any other slot content lands in the panel.
// `change` carries the value and `{ reason }`; text values report text.
//
// @stable — follows semver.

import { computed, defineComponent, ref, h, Fragment, watchPostEffect, onBeforeUnmount, shallowRef, watch } from "vue";
import type { PropType } from "vue";
import { calendarSelection, datePickerPrimitive, matchesDate, selectCalendarDay, toCivilDate } from "@bevelo/core";
import type { CalendarMode, DateMatcher, PrimitiveDatePickerApi } from "@bevelo/core";
import type { CivilDate } from "@bevelo/date";
import { compare, formatISODate, startOfMonth } from "@bevelo/date";
import { positionElement } from "@bevelo/core";
import type { PositionBinding, PositionElementOptions } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { Calendar } from "./calendar";
import { vueOptions } from "./options";
import { placementProps, usePlacement } from "./placement";
import { hasPickerParts, provideDatePickerScope } from "./date-picker-compound";

const schema = vueOptions(datePickerPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
  open: ["open", "onOpenChange"],
});

const NO_PRESETS: readonly { label: string; value: CivilDate }[] = [];

type DayInput = CivilDate | string;
type PickerValue = DayInput | null | readonly DayInput[] | { start?: DayInput; end?: DayInput } | undefined;

/** The kernel api plus the methods that need the elements Vue owns. */
export interface DatePickerApi extends PrimitiveDatePickerApi {
  focus(): void;
  setValue(next: PickerValue): void;
}

/** Receives a `DatePicker`'s api while it is mounted. */
export interface DatePickerController {
  api?: DatePickerApi;
}

/** A controller for a `DatePicker`: pass it as `controller`, read `api` once mounted. */
export function createDatePickerController(): DatePickerController {
  return {};
}

export const DatePicker = defineComponent({
  name: "DatePicker",
  inheritAttrs: false,
  props: {
    ...schema.props,
    ...placementProps,
    modelValue: { type: [Object, String, Array] as PropType<PickerValue>, default: undefined },
    value: { type: [Object, String, Array] as PropType<PickerValue>, default: undefined },
    defaultValue: { type: [Object, String, Array] as PropType<PickerValue>, default: undefined },
    min: { type: [Object, String] as PropType<DayInput>, required: false },
    max: { type: [Object, String] as PropType<DayInput>, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    name: { type: String, default: "" },
    required: { type: Boolean, default: false },
    label: { type: String, default: "Date" },
    locale: { type: String, default: "en-US" },
    weekStartsOn: { type: Number, default: 0 },
    today: { type: [Object, String] as PropType<DayInput>, required: false },
    isDateDisabled: { type: Function, required: false },
    hint: { type: String, default: "" },
    clearable: { type: Boolean, default: false },
    presets: { type: Array, required: false },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, default: false },
    arrow: { type: Function as PropType<() => HTMLElement | undefined>, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    id: { type: String, required: false },
    /** `"range"` holds a start and an end, each with its own field. */
    mode: { type: String as PropType<CalendarMode>, default: "single" },
    unavailable: {
      type: [String, Array, Object, Function] as PropType<DateMatcher | readonly DateMatcher[]>,
      default: undefined,
    },
    allowUnavailable: { type: Boolean, default: false },
    deselectable: { type: Boolean, default: false },
    minDays: { type: Number, default: undefined },
    maxDays: { type: Number, default: undefined },
    /** Close the panel after a day press. */
    closeOnSelect: { type: Boolean, default: true },
    /** Close the panel on a press outside the picker and its panel. */
    dismissible: { type: Boolean, default: true },
    months: { type: Number, default: 1 },
    pageBy: { type: String as PropType<"month" | "page">, default: "month" },
    monthFormat: { type: String as PropType<"long" | "short" | "numeric">, default: "long" },
    weekdayFormat: { type: String as PropType<"narrow" | "short" | "long">, default: "short" },
    /** A range's start carrier name (default `name`). */
    startName: { type: String, default: undefined },
    /** A range's end carrier name (default `name`). */
    endName: { type: String, default: undefined },
    controller: { type: Object as PropType<DatePickerController>, default: undefined },
  },
  emits: {
    ...schema.emits,
    change: (_value: unknown, _details?: { reason: string }) => true,
    "update:modelValue": (_value: unknown) => true,
    "update:value": (_value: unknown) => true,
  },
  setup(props, { attrs, slots, emit, expose }) {
    const resolved = usePlacement(props, "bottom-start", 4);
    const compound = (): boolean => hasPickerParts(slots.default?.());
    const range = (): boolean => props.mode === "range";
    const controlled = (): PickerValue => (props.modelValue !== undefined ? props.modelValue : props.value);
    const textMode = (): boolean =>
      typeof controlled() === "string" ||
      controlled() === null ||
      typeof props.defaultValue === "string" ||
      (compound() && controlled() === undefined && props.defaultValue === undefined);
    let reason = "change";

    const pairOf = (input: PickerValue) => {
      const selection = calendarSelection(input as never, "range");
      return { start: toCivilDate(selection.start), end: toCivilDate(selection.end) };
    };
    const ownRange = shallowRef(pairOf(props.defaultValue));
    const pair = () => (controlled() !== undefined ? pairOf(controlled()) : ownRange.value);
    const iso = (date: CivilDate | undefined) => (date === undefined ? "" : formatISODate(date));
    const startText = ref(iso(pair().start));
    const endText = ref(iso(pair().end));
    watch(
      () => (range() && controlled() !== undefined ? `${iso(pair().start)}|${iso(pair().end)}` : undefined),
      (key) => {
        if (key === undefined) return;
        startText.value = iso(pair().start);
        endText.value = iso(pair().end);
      },
    );
    const visible = shallowRef<CivilDate | undefined>(undefined);

    const report = (value: unknown, why: string): void => {
      emit("change", value, { reason: why });
      emit("update:modelValue", value);
      emit("update:value", value);
    };

    const handle = usePrimitive(
      datePickerPrimitive,
      schema.bind(props, () => {
        const single = range() ? undefined : toCivilDate(controlled() as DayInput | null | undefined);
        const singleDefault = range() ? undefined : toCivilDate(props.defaultValue as DayInput | undefined);
        return {
          presets: (props.presets as typeof NO_PRESETS | undefined) ?? NO_PRESETS,
          value: range() ? pair().start : single,
          defaultValue: range() ? pairOf(props.defaultValue).start : singleDefault,
          min: toCivilDate(props.min),
          max: toCivilDate(props.max),
          today: toCivilDate(props.today),
          name: range() ? "" : props.name,
          onChange: (next: CivilDate | undefined) => {
            const value = textMode() && typeof controlled() !== "object" ? (next ? formatISODate(next) : null) : next;
            const why = reason;
            reason = "change";
            report(value, why);
          },
        };
      }),
    );
    const kernel = handle.api as PrimitiveDatePickerApi;

    const field = ref<HTMLInputElement | null>(null);
    const trigger = ref<HTMLButtonElement | null>(null);
    const panelNode = ref<HTMLElement | null>(null);
    const rootNode = ref<HTMLElement | null>(null);
    const isOpen = () => {
      void handle.revision.value;
      return (handle.state as unknown as { open?: boolean }).open === true;
    };

    const emitRange = (start: CivilDate | undefined, end: CivilDate | undefined, why: string): void => {
      if (controlled() === undefined) ownRange.value = { start, end };
      startText.value = iso(start);
      endText.value = iso(end);
      kernel.setText(iso(start));
      report(start && end ? [iso(start), iso(end)] : start ? [iso(start)] : null, why);
    };
    const isUnavailable = (date: CivilDate): boolean => matchesDate(date, props.unavailable);
    const selection = computed(() =>
      range()
        ? calendarSelection([iso(pair().start), iso(pair().end)].filter(Boolean), "range")
        : calendarSelection(singleValue() === undefined ? undefined : formatISODate(singleValue()!), "single"),
    );
    const singleValue = () => {
      void handle.revision.value;
      return kernel.value();
    };

    const selectDay = (date: CivilDate): void => {
      if (props.disabled || props.readOnly) return;
      const outcome = selectCalendarDay(selection.value, date, {
        mode: range() ? "range" : "single",
        deselectable: props.deselectable,
        allowUnavailable: props.allowUnavailable,
        minDays: props.minDays,
        maxDays: props.maxDays,
        isUnavailable,
        isDisabled: (day) => kernel.calendarDisabled(day),
      });
      if (outcome === undefined || kernel.calendarDisabled(date)) return;
      if (range()) {
        const [start, end] = (outcome.value as readonly string[]).map((day) => toCivilDate(day));
        emitRange(start, end, "day-press");
        if (end !== undefined && props.closeOnSelect) {
          kernel.close();
          field.value?.focus();
        }
        return;
      }
      reason = "day-press";
      if (outcome.value === undefined) {
        kernel.clearDate();
        if (props.closeOnSelect) kernel.close();
        return;
      }
      if (props.closeOnSelect) kernel.choose(date);
      else {
        kernel.setText(formatISODate(date));
        kernel.commitField();
      }
      visible.value = startOfMonth(date);
    };

    const commitText = (end: boolean): void => {
      if (!range()) return;
      const text = end ? endText.value : startText.value;
      const parsed = toCivilDate(text);
      const { start: s, end: e } = pair();
      if (parsed !== undefined) {
        if (end) {
          if (s && compare(parsed, s) < 0) emitRange(parsed, s, "input");
          else emitRange(s, parsed, "input");
        } else {
          if (e && compare(parsed, e) > 0) emitRange(e, parsed, "input");
          else emitRange(parsed, e, "input");
          visible.value = startOfMonth(parsed);
        }
      } else if (text.trim() === "") {
        if (end) emitRange(s, undefined, "input");
        else emitRange(undefined, e, "input");
      }
    };

    const choosePreset = (value: DayInput | readonly DayInput[]): void => {
      if (props.disabled || props.readOnly) return;
      if (Array.isArray(value)) {
        const start = toCivilDate(value[0]);
        if (start !== undefined) {
          emitRange(start, toCivilDate(value[1]), "preset");
          visible.value = startOfMonth(start);
        }
        if (props.closeOnSelect) kernel.close();
        return;
      }
      const day = toCivilDate(value as DayInput);
      if (day === undefined) return;
      reason = "preset";
      kernel.choose(day);
      visible.value = startOfMonth(day);
    };

    const clear = (): void => {
      if (props.disabled || props.readOnly) return;
      if (range()) emitRange(undefined, undefined, "clear");
      else {
        reason = "clear";
        kernel.clearDate();
      }
      field.value?.focus();
    };

    provideDatePickerScope({
      handle,
      kernel,
      mode: () => (range() ? "range" : "single"),
      open: isOpen,
      disabled: () => props.disabled,
      readOnly: () => props.readOnly,
      id: () => props.id,
      hint: () => props.hint,
      locale: () => props.locale,
      weekStartsOn: () => props.weekStartsOn,
      count: () => Math.max(1, Math.floor(props.months) || 1),
      pageBy: () => props.pageBy,
      monthFormat: () => props.monthFormat,
      weekdayFormat: () => props.weekdayFormat,
      today: () => toCivilDate(props.today),
      min: () => toCivilDate(props.min),
      max: () => toCivilDate(props.max),
      allowUnavailable: () => props.allowUnavailable,
      isUnavailable,
      selection: () => selection.value,
      single: singleValue,
      empty: () => (range() ? pair().start === undefined && pair().end === undefined : singleValue() === undefined),
      startText: () => startText.value,
      endText: () => endText.value,
      setText: (end, text) => {
        if (end) endText.value = text;
        else startText.value = text;
      },
      commitText,
      selectDay,
      choosePreset,
      clear,
      visibleMonth: () => {
        void handle.revision.value;
        return visible.value ?? kernel.visibleMonth();
      },
      setVisibleMonth: (month) => {
        visible.value = startOfMonth(month);
      },
      placement: () => ({
        placement: resolved.value.placement,
        offset: resolved.value.offset,
        alignOffset: props.alignOffset,
        padding: resolved.value.padding,
        boundary: resolved.value.boundary,
        arrow: props.arrow,
        arrowPadding: props.arrowPadding,
      }),
      field,
      trigger,
      panel: panelNode,
    });

    const controllerApi: DatePickerApi = {
      ...kernel,
      close: () => {
        kernel.close();
        field.value?.focus();
      },
      focus: () => field.value?.focus(),
      setValue: (next) => {
        if (range()) {
          const { start, end } = pairOf(next);
          emitRange(start, end, "imperative");
          if (start) visible.value = startOfMonth(start);
          return;
        }
        reason = "imperative";
        const day = toCivilDate(next as DayInput | null | undefined);
        if (day !== undefined) {
          kernel.choose(day);
          visible.value = startOfMonth(day);
        } else kernel.clearDate();
      },
    };
    if (props.controller !== undefined) props.controller.api = controllerApi;
    expose({ api: controllerApi });

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootNode.value?.contains(target) || panelNode.value?.contains(target)) return;
      kernel.close();
    };
    watch(
      () => isOpen() && props.dismissible,
      (on, _was, cleanup) => {
        if (!on) return;
        document.addEventListener("pointerdown", onPointerDown, true);
        cleanup(() => document.removeEventListener("pointerdown", onPointerDown, true));
      },
      { immediate: true },
    );

    let binding: PositionBinding | null = null;
    watchPostEffect(() => {
      void handle.revision.value;
      const panelOpen = (handle.state as unknown as { open?: boolean }).open === true;
      const panel = panelNode.value;
      const anchor = field.value ?? trigger.value;
      binding?.destroy();
      binding = null;
      if (compound() || !panelOpen || panel === null || anchor === null) {
        return;
      }
      const options: PositionElementOptions = {
        placement: resolved.value.placement,
        offset: resolved.value.offset,
        alignOffset: props.alignOffset,
        padding: resolved.value.padding,
        boundary: resolved.value.boundary,
        arrow: props.arrow,
        arrowPadding: props.arrowPadding,
      } as PositionElementOptions;
      binding = positionElement(anchor, panel, options);
    });
    onBeforeUnmount(() => {
      binding?.destroy();
      binding = null;
      if (props.controller?.api === controllerApi) delete props.controller.api;
    });

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }
    const rootRef = (node: unknown) => {
      rootNode.value = node instanceof HTMLElement ? node : null;
    };

    const renderCompound = () => {
      const startName = range() ? (props.startName ?? props.name) : props.name;
      const endName = range() ? (props.endName ?? props.name) : "";
      const carrier = (name: string, value: CivilDate | undefined, key: string) =>
        name
          ? h("input", { key, type: "hidden", name, required: props.required || undefined, disabled: props.disabled || undefined, value: iso(value) })
          : null;
      return renderPart(handle, "root", { ...attrs, ref: rootRef }, [
        h(Fragment, null, [
          slots.default?.(),
          carrier(startName, range() ? pair().start : singleValue(), "start"),
          carrier(endName, pair().end, "end"),
        ]),
      ]);
    };

    return () => {
      void handle.revision.value;
      if (compound()) return renderCompound();
      const state = handle.state as unknown as { open?: boolean };
      const panelOpen = state.open === true;

      const fieldNode = renderPart(handle, "input", {
        key: "input",
        id: props.id,
        ref: (node: unknown) => {
          field.value = node instanceof HTMLInputElement ? node : null;
        },
      });
      const clearIcon = renderPart(handle, "clear-icon", { key: "clear-icon" }, "×");
      const clearNode = renderPart(handle, "clear", { key: "clear" }, [clearIcon]);
      const triggerIcon = renderPart(handle, "trigger-icon", { key: "trigger-icon" }, "▾");
      const triggerNode = renderPart(handle, "trigger", {
        key: "trigger",
        ref: (node: unknown) => {
          trigger.value = node instanceof HTMLButtonElement ? node : null;
        },
      }, [triggerIcon]);
      const hintNode = renderPart(handle, "hint", { key: "hint" }, props.hint);
      const previous = renderPart(handle, "previous", { key: "previous" }, [
        h("span", { "aria-hidden": "true" }, "‹"),
      ]);
      const next = renderPart(handle, "next", { key: "next" }, [
        h("span", { "aria-hidden": "true" }, "›"),
      ]);
      const nav = renderPart(handle, "panel-nav", { key: "panel-nav" }, [
        h(Fragment, null, [previous, next]),
      ]);

      const selectedValue = kernel.value();
      const calendar = panelOpen
        ? h(Calendar, {
            month: kernel.visibleMonth(),
            weekStartsOn: props.weekStartsOn,
            locale: props.locale,
            label: kernel.calendarLabel(),
            isDateDisabled: (date: CivilDate) => kernel.calendarDisabled(date),
            onSelect: (date: CivilDate) => kernel.choose(date),
            ...(selectedValue === undefined ? {} : { selected: selectedValue }),
            ...(props.today === undefined ? {} : { today: toCivilDate(props.today) as CivilDate }),
          })
        : null;
      const calendarHost = renderPart(handle, "calendar-host", { key: "calendar-host" },
        calendar === null ? undefined : [calendar]);

      const presets = (props.presets as typeof NO_PRESETS | undefined) ?? NO_PRESETS;
      const presetRows = presets.map((preset, index) =>
        renderPart(handle, "preset", {
          key: `preset:${preset.label}:${String(preset.value.year)}-${String(preset.value.month)}-${String(preset.value.day)}`,
        }, preset.label, { index }),
      );

      const slotContent = slots.default?.();
      const panelContent = renderPart(handle, "panel-content", { key: "panel-content" }, slotContent);
      const panel = renderPart(handle, "panel", {
        key: "panel",
        ref: (node: unknown) => {
          panelNode.value = node instanceof HTMLElement ? node : null;
        },
        // The binding writes a viewport transform, so the panel is fixed.
        style: { position: "fixed", left: "0", top: "0" },
      }, [h(Fragment, null, [nav, calendarHost, ...(presetRows), panelContent])], { portal: true });
      const carrier = renderPart(handle, "carrier", { key: "carrier" });

      const host: Record<string, unknown> = { ...attrs, ref: rootRef };
      return renderPart(handle, "root", host, [
        h(Fragment, null, [fieldNode, clearNode, triggerNode, hintNode, panel, carrier]),
      ]);
    };
  },
});

/** Props for `DatePicker`. */
export type DatePickerProps = InstanceType<typeof DatePicker>["$props"];
