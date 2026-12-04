/**
 * @stable
 *
 * The date picker on the headless path: the primitive owns the date, the raw
 * text, the open/close contract, the visible month, the bounds, the presets and
 * every attribute; React owns the elements, the inline calendar instance in the
 * panel, and focus restoration after close.
 */
import {
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ComponentPropsWithoutRef,
  CSSProperties,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import {
  INVALID_DATE_MESSAGE,
  calendarPrimitive,
  datePickerDateName,
  datePickerPrimitive,
  datePickerText,
  setComponentValidity,
  type DatePickerOpenChangeReason,
  type DatePickerValueChangeReason,
  positionElement,
  resolvePlacement,
  type DatePickerPartState,
  type Placement,
  type PopupPlacementProps,
  type PositionBinding,
  type PositionElementOptions,
  type PrimitiveDatePickerApi,
} from "@bevelo/core";
import { addMonths, compare, datePlaceholder, formatISODate, parseTypedDate, startOfMonth } from "@bevelo/date";
import type { CivilDate } from "@bevelo/date";
import { Calendar } from "./calendar";
import {
  CalendarCompoundContext,
  matchesDate,
  rangeHasUnavailable,
  toCivilDate,
  type CalendarCompoundScope,
  type CalendarMode,
  type DateMatcher,
  type LooseCalendarHandle,
} from "./calendar-context";
import * as DatePickerParts from "./date-picker-parts";
import { FieldContext, FieldNameContext } from "./field-context";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

interface DatePickerPresetItem {
  readonly label: string;
  readonly value: CivilDate;
}

/** The kernel api plus the methods that need the elements React owns. */
export interface DatePickerApi extends PrimitiveDatePickerApi {
  focus(): void;
  setValue(next: DatePickerValueInput): void;
}

export type DatePickerValueInput =
  | CivilDate
  | string
  | null
  | readonly (CivilDate | string)[]
  | { readonly start?: CivilDate | string | undefined; readonly end?: CivilDate | string | undefined }
  | undefined;
export type DatePickerValue = DatePickerValueInput;

export type DatePickerProps = PopupPlacementProps & {
  mode?: CalendarMode;
  value?: DatePickerValueInput;
  defaultValue?: DatePickerValueInput;
  min?: CivilDate | string;
  max?: CivilDate | string;
  unavailable?: DateMatcher | readonly DateMatcher[];
  allowUnavailable?: boolean;
  deselectable?: boolean;
  minDays?: number;
  maxDays?: number;
  closeOnSelect?: boolean;
  dismissible?: boolean;
  months?: number;
  pageBy?: "month" | "page";
  monthFormat?: "long" | "short" | "numeric";
  weekdayFormat?: "narrow" | "short" | "long";
  disabled?: boolean;
  readOnly?: boolean;
  name?: string;
  startName?: string;
  endName?: string;
  required?: boolean;
  label?: string;
  locale?: string;
  weekStartsOn?: number;
  today?: CivilDate | string;
  isDateDisabled?: (date: CivilDate) => boolean;
  hint?: string;
  clearable?: boolean;
  presets?: readonly DatePickerPresetItem[];
  onChange?: (date: any, details?: any) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: { readonly reason: DatePickerOpenChangeReason }) => void | boolean;
  placement?: Placement;
  offset?: number;
  arrowPadding?: number;
  container?: HTMLElement | DocumentFragment | null | (() => HTMLElement | DocumentFragment | null | undefined);
  arrow?: () => HTMLElement | undefined;
  id?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  render?: RenderProp<PartElementProps<DatePickerPartState>, DatePickerPartState>;
  ref?: Ref<HTMLElement>;
  controller?: Controller<DatePickerApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type LooseHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;
const NO_PRESETS: readonly DatePickerPresetItem[] = [];

function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

function DatePickerPresetRow(props: {
  readonly handle: LooseHandle;
  readonly index: number;
  readonly label: string;
}): ReactNode {
  const { handle, index, label } = props;
  return usePart(handle, "preset", { children: label }, undefined, { index });
}

function civilDateKey(input: CivilDate | string | null | undefined): string {
  if (input === undefined || input === null) return "";
  return typeof input === "string" ? input : `${input.year}-${input.month}-${input.day}`;
}

function extractRangePair(input: DatePickerValueInput): {
  start: CivilDate | undefined;
  end: CivilDate | undefined;
} {
  if (input === undefined || input === null) return { start: undefined, end: undefined };
  if (Array.isArray(input)) {
    return {
      start: toCivilDate(input[0]),
      end: toCivilDate(input[1]),
    };
  }
  if (typeof input === "object" && !("year" in input)) {
    const r = input as { start?: CivilDate | string; end?: CivilDate | string };
    return { start: toCivilDate(r.start), end: toCivilDate(r.end) };
  }
  return { start: toCivilDate(input as CivilDate | string), end: undefined };
}

function isObjectValue(input: DatePickerValueInput): boolean {
  return typeof input === "object" && input !== null && !Array.isArray(input) && "year" in input;
}

type RangeEnd = 0 | 1;

/**
 * What a range's inputs hold while they differ from its value: the text typed
 * in each, which of them was read and is not a date, and a start picked in the
 * calendar that waits for its end. `for` names the value they were made over,
 * so a value set from anywhere else leaves them behind.
 */
interface RangeDraft {
  readonly for: string;
  readonly texts: readonly [string | null, string | null];
  readonly invalid: readonly [boolean, boolean];
  readonly anchor: CivilDate | undefined;
}

const NO_DRAFT: RangeDraft = { for: "", texts: [null, null], invalid: [false, false], anchor: undefined };

function rangeKeyOf(start: CivilDate | undefined, end: CivilDate | undefined): string {
  return `${start ? formatISODate(start) : ""}/${end ? formatISODate(end) : ""}`;
}

function hasHintPart(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => hasHintPart(c as ReactNode));
  if (!isValidElement(node)) return false;
  if (node.type === DatePickerHint) return true;
  return hasHintPart((node.props as { children?: ReactNode }).children);
}

interface DatePickerCompoundScope {
  readonly handle: LooseHandle;
  readonly kernel: PrimitiveDatePickerApi;
  readonly mode: CalendarMode;
  readonly panelOpen: boolean;
  readonly openPanel: () => void;
  readonly closePanel: () => void;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly id: string | undefined;
  readonly hint: string;
  readonly locale: string;
  readonly weekStartsOn: number;
  readonly months: number;
  readonly pageBy: "month" | "page";
  readonly monthFormat: "long" | "short" | "numeric";
  readonly weekdayFormat: "narrow" | "short" | "long";
  readonly today: CivilDate | undefined;
  readonly min: CivilDate | undefined;
  readonly max: CivilDate | undefined;
  readonly isUnavailable: (date: CivilDate) => boolean;
  readonly isDayDisabled: (date: CivilDate) => boolean;
  readonly allowUnavailable: boolean;
  readonly rangeStart: CivilDate | undefined;
  readonly rangeEnd: CivilDate | undefined;
  readonly singleValue: CivilDate | undefined;
  readonly rangeTexts: readonly [string, string];
  readonly rangeInvalid: readonly [boolean, boolean];
  readonly setRangeText: (index: RangeEnd, text: string) => void;
  readonly commitRangeText: (index: RangeEnd) => void;
  readonly required: boolean;
  readonly describedBy: string | undefined;
  readonly fieldId: string | undefined;
  readonly triggerLabel: string | undefined;
  readonly onSelectDay: (date: CivilDate) => void;
  readonly onChoosePreset: (val: CivilDate | string | readonly (CivilDate | string)[]) => void;
  readonly onClear: () => void;
  readonly visibleMonth: CivilDate;
  readonly onVisibleMonthChange: (m: CivilDate) => void;
  readonly empty: boolean;
  readonly field: { current: HTMLInputElement | null };
  readonly endField: { current: HTMLInputElement | null };
  readonly trigger: { current: HTMLButtonElement | null };
  readonly panelNode: { current: HTMLElement | null };
  readonly panelRef: (node: HTMLElement | null) => void;
  readonly anchorEl: { current: HTMLElement | null };
  readonly containerElement: HTMLElement | DocumentFragment | undefined;
  readonly placement: Placement;
  readonly offset: number;
  readonly alignOffset: number | undefined;
  readonly padding: PopupPlacementProps["padding"];
  readonly boundary: PopupPlacementProps["boundary"];
  readonly arrow: (() => HTMLElement | undefined) | undefined;
  readonly arrowPadding: number | undefined;
}
const DatePickerCompoundContext = createContext<DatePickerCompoundScope | null>(null);

function hasCompoundParts(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => hasCompoundParts(c as ReactNode));
  if (!isValidElement(node)) return false;
  if (node.type === Fragment) return hasCompoundParts((node.props as { children?: ReactNode }).children);
  return (
    node.type === DatePickerInput ||
    node.type === DatePickerTrigger ||
    node.type === DatePickerContent ||
    node.type === DatePickerHint ||
    node.type === DatePickerClear ||
    node.type === DatePickerPreset ||
    hasCompoundParts((node.props as { children?: ReactNode }).children)
  );
}

export function DatePicker(props: DatePickerProps): ReactElement {
  const {
    mode = "single",
    value: valueInput,
    defaultValue: defaultValueInput,
    min: minInput,
    max: maxInput,
    unavailable,
    allowUnavailable = false,
    deselectable = false,
    minDays,
    maxDays,
    closeOnSelect = true,
    dismissible = true,
    months = 1,
    pageBy = "month",
    monthFormat = "long",
    weekdayFormat = "short",
    disabled: disabledProp = false,
    readOnly = false,
    name: nameProp,
    startName,
    endName,
    required = false,
    label = "",
    locale = "en-US",
    weekStartsOn = 0,
    today: todayInput,
    isDateDisabled,
    hint = "",
    clearable = false,
    presets = NO_PRESETS,
    onChange,
    open,
    defaultOpen = false,
    onOpenChange,
    placement: placementProp,
    offset: offsetProp,
    side,
    align,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    container,
    id,
    className,
    style,
    children,
    render,
    ref,
    controller,
    ...element
  } = props;

  const fieldHandle = useContext(FieldContext);
  const fieldName = useContext(FieldNameContext);
  const fieldState = (fieldHandle?.state ?? {}) as { readonly disabled?: boolean };
  const disabled = disabledProp || fieldState.disabled === true;
  const name = nameProp ?? fieldName ?? "";
  const isCompound = hasCompoundParts(children);
  const hinted = isCompound && hasHintPart(children);
  const resolved = resolvePlacement({
    placement: placementProp,
    side,
    align,
    offset: offsetProp,
    alignOffset,
    padding,
    boundary,
    defaultPlacement: "bottom-start",
    defaultOffset: 4,
  });
  const rawContainer = typeof container === "function" ? container() : container;
  const containerElement = rawContainer ?? undefined;

  const singleStringMode =
    mode === "single" &&
    (typeof valueInput === "string" ||
      valueInput === null ||
      typeof defaultValueInput === "string" ||
      defaultValueInput === null ||
      (isCompound && valueInput === undefined && defaultValueInput === undefined));

  const initialPair = useMemo(() => extractRangePair(defaultValueInput), []);
  const controlledPair = useMemo(
    () => (valueInput !== undefined ? extractRangePair(valueInput) : undefined),
    [valueInput],
  );
  const [uncontrolledRange, setUncontrolledRange] = useState<{
    start: CivilDate | undefined;
    end: CivilDate | undefined;
  }>(initialPair);
  const effectiveRange =
    mode === "range" ? (controlledPair ?? uncontrolledRange) : { start: undefined, end: undefined };

  const singleValueKey = mode === "single" ? civilDateKey(valueInput as CivilDate | string) : "";
  const singleValue = useMemo(
    () => (mode === "single" ? toCivilDate(valueInput as CivilDate | string) : undefined),
    [mode, singleValueKey],
  );
  const singleDefaultKey =
    mode === "single" ? civilDateKey(defaultValueInput as CivilDate | string) : "";
  const singleDefaultValue = useMemo(
    () => (mode === "single" ? toCivilDate(defaultValueInput as CivilDate | string) : undefined),
    [mode, singleDefaultKey],
  );
  const minKey = civilDateKey(minInput);
  const min = useMemo(() => toCivilDate(minInput), [minKey]);
  const maxKey = civilDateKey(maxInput);
  const max = useMemo(() => toCivilDate(maxInput), [maxKey]);
  const todayKey = civilDateKey(todayInput);
  const today = useMemo(() => toCivilDate(todayInput), [todayKey]);

  const unavailableRef = useRef(unavailable);
  unavailableRef.current = unavailable;
  const isUnavailable = useCallback(
    (d: CivilDate) => matchesDate(d, unavailableRef.current),
    [],
  );

  const reasonOverride = useRef<DatePickerValueChangeReason | undefined>(undefined);
  const emitSingleRef = useRef({ onChange, singleStringMode });
  emitSingleRef.current = { onChange, singleStringMode };
  const handleKernelChange = useCallback(
    (next: CivilDate | undefined, details: { readonly reason: DatePickerValueChangeReason }) => {
      const s = emitSingleRef.current;
      if (!s.onChange) return;
      const emitted = s.singleStringMode && !isObjectValue(valueInput)
        ? (next ? formatISODate(next) : null)
        : next;
      const reason = reasonOverride.current ?? details.reason;
      if (s.onChange.length >= 2) {
        s.onChange(emitted, { reason });
      } else {
        s.onChange(emitted);
      }
    },
    [valueInput],
  );

  const primitiveValue =
    mode === "range" ? effectiveRange.start : singleValue;
  const primitiveDefaultValue =
    mode === "range" ? initialPair.start : singleDefaultValue;

  const isDateDisabledRef = useRef(isDateDisabled);
  isDateDisabledRef.current = isDateDisabled;
  const combinedDisabled = useCallback(
    (date: CivilDate) => isDateDisabledRef.current?.(date) ?? false,
    [],
  );

  const handle = usePrimitive(datePickerPrimitive, {
    ...(primitiveValue === undefined ? {} : { value: primitiveValue }),
    ...(primitiveDefaultValue === undefined ? {} : { defaultValue: primitiveDefaultValue }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(today === undefined ? {} : { today }),
    ...(isDateDisabled !== undefined ? { isDateDisabled: combinedDisabled } : {}),
    ...(open === undefined ? {} : { open }),
    disabled,
    readOnly,
    name: mode === "range" ? "" : name,
    required,
    label,
    locale,
    weekStartsOn,
    hint: hint !== "" ? hint : hinted ? datePlaceholder(locale) : "",
    clearable,
    presets,
    defaultOpen,
    ...(onChange === undefined ? {} : { onChange: handleKernelChange }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
  });

  const kernel = handle.api;
  const state = handle.state as unknown as DatePickerPartState;
  const panelOpen = state.open;

  const rangeKey = rangeKeyOf(effectiveRange.start, effectiveRange.end);
  const [storedDraft, setDraft] = useState<RangeDraft>(NO_DRAFT);
  const draft = mode === "range" && storedDraft.for === rangeKey ? storedDraft : NO_DRAFT;
  const anchor = draft.anchor;
  const rangeDateAt = (index: RangeEnd): CivilDate | undefined =>
    anchor !== undefined ? (index === 0 ? anchor : undefined) : index === 0 ? effectiveRange.start : effectiveRange.end;
  const rangeTexts: readonly [string, string] = [
    draft.texts[0] ?? datePickerText(rangeDateAt(0), locale),
    draft.texts[1] ?? datePickerText(rangeDateAt(1), locale),
  ];

  const [compoundMonth, setCompoundMonth] = useState<CivilDate | undefined>(undefined);
  const rawMonth = compoundMonth ?? kernel.visibleMonth();
  const effectiveMonth = useMemo(() => rawMonth, [rawMonth.year, rawMonth.month, rawMonth.day]);

  const field = useRef<HTMLInputElement | null>(null);
  const endField = useRef<HTMLInputElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const rootNode = useRef<HTMLElement | null>(null);
  const panelNode = useRef<HTMLElement | null>(null);
  const anchorEl = useRef<HTMLElement | null>(null);
  const panelRef = useCallback((node: HTMLElement | null) => {
    panelNode.current = node;
  }, []);
  const assignRootRef = useCallback(
    (node: HTMLElement | null) => {
      rootNode.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref !== undefined && ref !== null && "current" in ref) {
        (ref as { current: HTMLElement | null }).current = node;
      }
    },
    [ref],
  );
  const binding = useRef<PositionBinding | null>(null);

  useEffect(() => {
    if (!panelOpen || !dismissible) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootNode.current?.contains(target) || panelNode.current?.contains(target)) return;
      kernel.close("outside-press");
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [panelOpen, dismissible, kernel]);

  useIsomorphicLayoutEffect(() => {
    if (isCompound) return;
    const panel = panelNode.current;
    const anchor = anchorEl.current ?? field.current ?? trigger.current;
    if (!panelOpen || panel === null || anchor === null) {
      binding.current?.destroy();
      binding.current = null;
      return;
    }
    binding.current?.destroy();
    const options: PositionElementOptions = {
      placement: resolved.placement,
      offset: resolved.offset,
      alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
      arrow,
      arrowPadding,
    };
    binding.current = positionElement(anchor, panel, options);
    return () => {
      binding.current?.destroy();
      binding.current = null;
    };
  }, [
    isCompound,
    panelOpen,
    resolved.placement,
    resolved.offset,
    alignOffset,
    resolved.padding,
    resolved.boundary,
    arrow,
    arrowPadding,
  ]);

  const rangeRef = useRef({ effectiveRange, rangeKey, draft, onChange, valueInput });
  rangeRef.current = { effectiveRange, rangeKey, draft, onChange, valueInput };

  /** Sets a range's value, reporting it when it changed; both ends or neither. */
  const emitRange = useCallback(
    (start: CivilDate | undefined, end: CivilDate | undefined, reason: DatePickerValueChangeReason) => {
      const current = rangeRef.current;
      const pair = start && end ? { start, end } : { start: undefined, end: undefined };
      if (current.valueInput === undefined) {
        setUncontrolledRange(pair);
      }
      const changed = rangeKeyOf(pair.start, pair.end) !== current.rangeKey;
      const handler = current.onChange;
      if (changed && handler) {
        const tuple = pair.start && pair.end ? [formatISODate(pair.start), formatISODate(pair.end)] : null;
        if (handler.length >= 2) {
          handler(tuple, { reason });
        } else {
          handler(tuple);
        }
      }
      return rangeKeyOf(pair.start, pair.end);
    },
    [],
  );

  const focusOpener = useCallback(() => {
    if (kernel.openedFrom() === "button" && trigger.current !== null) {
      trigger.current.focus();
    } else {
      field.current?.focus();
    }
  }, [kernel]);

  const rangeAllowed = useCallback(
    (s: CivilDate, e: CivilDate): boolean => {
      if (
        !allowUnavailable &&
        rangeHasUnavailable(s, e, isUnavailable, (d) => kernel.calendarDisabled(d), false)
      ) {
        return false;
      }
      const daysCount =
        Math.round((Date.parse(formatISODate(e)) - Date.parse(formatISODate(s))) / 86_400_000) + 1;
      if (minDays !== undefined && daysCount < minDays) return false;
      if (maxDays !== undefined && daysCount > maxDays) return false;
      return true;
    },
    [allowUnavailable, isUnavailable, kernel, minDays, maxDays],
  );

  const controllerApi = useMemo<DatePickerApi>(
    () => ({
      value: () => kernel.value(),
      text: () => kernel.text(),
      setText: (next) => kernel.setText(next),
      commitField: () => kernel.commitField(),
      visibleMonth: () => kernel.visibleMonth(),
      isOpen: () => kernel.isOpen(),
      open: (reason) => kernel.open(reason),
      close: (reason) => {
        kernel.close(reason);
        field.current?.focus();
      },
      toggleFromButton: () => kernel.toggleFromButton(),
      fieldKey: (k, modifiers) => kernel.fieldKey(k, modifiers),
      openedFrom: () => kernel.openedFrom(),
      choose: (date, options) => kernel.choose(date, options),
      choosePreset: (index) => kernel.choosePreset(index),
      clearDate: (reason) => kernel.clearDate(reason),
      reset: () => kernel.reset(),
      stepMonth: (delta) => kernel.stepMonth(delta),
      calendarDisabled: (date) => kernel.calendarDisabled(date),
      calendarLabel: () => kernel.calendarLabel(),
      hintId: () => kernel.hintId(),
      isInvalid: () => kernel.isInvalid(),
      focus: () => field.current?.focus(),
      setValue: (next) => {
        if (mode === "range") {
          const pair = extractRangePair(next);
          emitRange(pair.start, pair.end, "imperative");
          setDraft(NO_DRAFT);
          if (pair.start) {
            setCompoundMonth(startOfMonth(pair.start));
          }
          return;
        }
        reasonOverride.current = "imperative";
        try {
          const parsed = next === null || next === undefined || next === "" ? undefined : toCivilDate(next as CivilDate | string);
          if (parsed) {
            kernel.choose(parsed, { close: false });
            setCompoundMonth(startOfMonth(parsed));
          } else if (next === null || next === undefined || next === "") {
            kernel.clearDate("imperative");
          }
        } finally {
          reasonOverride.current = undefined;
        }
      },
    }),
    [kernel, mode, emitRange],
  );
  useControllerAttach(controller, controllerApi);

  const onCompoundSelectDay = useCallback(
    (date: CivilDate) => {
      if (disabled || readOnly) return;
      if (!allowUnavailable && isUnavailable(date)) return;
      if (kernel.calendarDisabled(date)) return;
      if (mode === "range") {
        const current = rangeRef.current;
        const start = current.draft.anchor;
        if (start === undefined) {
          setDraft({ ...NO_DRAFT, for: current.rangeKey, anchor: date });
          return;
        }
        const [s, e] = compare(date, start) < 0 ? [date, start] : [start, date];
        if (!rangeAllowed(s, e)) {
          setDraft({ ...NO_DRAFT, for: current.rangeKey, anchor: date });
          return;
        }
        emitRange(s, e, "item-press");
        setDraft(NO_DRAFT);
        if (closeOnSelect) {
          kernel.close("item-press");
          focusOpener();
        }
        return;
      }
      const cur = kernel.value();
      if (deselectable && cur && compare(cur, date) === 0) {
        kernel.clearDate("item-press");
        if (closeOnSelect) kernel.close("item-press");
        return;
      }
      kernel.choose(date, { close: closeOnSelect });
      setCompoundMonth(startOfMonth(date));
    },
    [
      disabled,
      readOnly,
      allowUnavailable,
      isUnavailable,
      kernel,
      mode,
      rangeAllowed,
      closeOnSelect,
      deselectable,
      emitRange,
      focusOpener,
    ],
  );

  const onChoosePreset = useCallback(
    (presetVal: CivilDate | string | readonly (CivilDate | string)[]) => {
      if (disabled || readOnly) return;
      if (Array.isArray(presetVal)) {
        const s = toCivilDate(presetVal[0]);
        const e = toCivilDate(presetVal[1]);
        if (s && e) {
          emitRange(s, e, "preset-press");
          setDraft(NO_DRAFT);
          setCompoundMonth(startOfMonth(s));
        }
        if (closeOnSelect) {
          kernel.close("preset-press");
          focusOpener();
        }
        return;
      }
      const d = toCivilDate(presetVal as CivilDate | string);
      if (d) {
        kernel.choose(d, { close: false });
        setCompoundMonth(startOfMonth(d));
        if (closeOnSelect) {
          kernel.close("preset-press");
          focusOpener();
        }
      }
    },
    [disabled, readOnly, emitRange, kernel, closeOnSelect, focusOpener],
  );

  const onClear = useCallback(() => {
    if (disabled || readOnly) return;
    if (mode === "range") {
      emitRange(undefined, undefined, "clear-press");
      setDraft(NO_DRAFT);
      field.current?.focus();
      return;
    }
    kernel.clearDate("clear-press");
    field.current?.focus();
  }, [disabled, readOnly, mode, emitRange, kernel]);

  const readTyped = useCallback(
    (text: string): CivilDate | null | undefined =>
      text.trim() === ""
        ? null
        : parseTypedDate(text, locale, today === undefined ? {} : { referenceDate: today }),
    [locale, today],
  );

  const setRangeText = useCallback((index: RangeEnd, text: string) => {
    const current = rangeRef.current;
    const fresh = current.draft.for === current.rangeKey ? current.draft : { ...NO_DRAFT, for: current.rangeKey };
    const texts: [string | null, string | null] = [fresh.texts[0], fresh.texts[1]];
    texts[index] = text;
    setDraft({ ...fresh, texts });
  }, []);

  /** Enter or blur in a range's input: both ends that are dates become the value; anything else marks that input. */
  const commitRangeText = useCallback(
    (index: RangeEnd) => {
      if (disabled || readOnly) return;
      const current = rangeRef.current;
      const { draft: drafted, rangeKey: key } = current;
      const text = drafted.texts[index];
      if (text === null) return;
      const markInvalid = () => {
        const invalid: [boolean, boolean] = [drafted.invalid[0], drafted.invalid[1]];
        invalid[index] = true;
        setDraft({ ...drafted, for: key, invalid });
      };
      const blockedDay = (d: CivilDate) =>
        kernel.calendarDisabled(d) || (!allowUnavailable && isUnavailable(d));
      const parsed = readTyped(text);
      if (parsed === undefined || (parsed !== null && blockedDay(parsed))) {
        markInvalid();
        return;
      }
      const held = (at: RangeEnd): CivilDate | undefined =>
        drafted.anchor !== undefined
          ? at === 0
            ? drafted.anchor
            : undefined
          : at === 0
            ? current.effectiveRange.start
            : current.effectiveRange.end;
      const ends = ([0, 1] as const).map((at) => {
        if (at === index) return parsed;
        const other = drafted.texts[at];
        return other === null ? (held(at) ?? null) : readTyped(other);
      });
      const [start, end] = ends;
      if (start && end) {
        if (compare(start, end) > 0 || !rangeAllowed(start, end)) {
          markInvalid();
          return;
        }
        emitRange(start, end, "input-commit");
        setDraft(NO_DRAFT);
        if (parsed) setCompoundMonth(startOfMonth(parsed));
        return;
      }
      const nextKey = emitRange(undefined, undefined, "input-commit");
      if (start === null && end === null) {
        setDraft(NO_DRAFT);
        return;
      }
      // One end: no value yet. The other end waits in its input, and a start waits in the calendar for its end.
      const texts = ends.map((date, at) =>
        date ? datePickerText(date, locale) : date === null ? "" : drafted.texts[at as RangeEnd] ?? null,
      ) as [string | null, string | null];
      const invalid: [boolean, boolean] = [false, false];
      invalid[index === 0 ? 1 : 0] = drafted.invalid[index === 0 ? 1 : 0];
      setDraft({ for: nextKey, texts, invalid, anchor: start ?? undefined });
      if (parsed) setCompoundMonth(startOfMonth(parsed));
    },
    [disabled, readOnly, kernel, allowUnavailable, isUnavailable, readTyped, rangeAllowed, emitRange, locale],
  );

  // A range's inputs report text that is not a date as their own validity, so it blocks their form until fixed.
  const startInvalid = draft.invalid[0];
  const endInvalid = draft.invalid[1];
  useIsomorphicLayoutEffect(() => {
    if (mode !== "range") return;
    if (field.current !== null) setComponentValidity(field.current, startInvalid ? INVALID_DATE_MESSAGE : "");
    if (endField.current !== null) setComponentValidity(endField.current, endInvalid ? INVALID_DATE_MESSAGE : "");
  });

  // A form reset puts a range's starting value back.
  useEffect(() => {
    if (mode !== "range") return;
    const form = field.current?.form;
    if (!form) return;
    const onReset = () => {
      emitRange(initialPair.start, initialPair.end, "reset");
      setDraft(NO_DRAFT);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [mode, emitRange, initialPair]);

  // Each open shows the selected date's month, wherever browsing left it, in
  // the same render that opens the panel, so focus lands in the right month.
  const [seenOpen, setSeenOpen] = useState(panelOpen);
  if (seenOpen !== panelOpen) {
    setSeenOpen(panelOpen);
    if (panelOpen) {
      const shown = mode === "range" ? (anchor ?? effectiveRange.start) : undefined;
      setCompoundMonth(shown === undefined ? undefined : startOfMonth(shown));
    }
  }

  // An open after the first render moves focus into the calendar: to the
  // selected date, else today, else the first day that can be picked.
  const openedBefore = useRef(panelOpen);
  useIsomorphicLayoutEffect(() => {
    const opening = panelOpen && !openedBefore.current;
    openedBefore.current = panelOpen;
    const panel = panelNode.current;
    if (!opening || panel === null) return;
    const preferred = mode === "range" ? (anchor ?? effectiveRange.start) : kernel.value();
    const candidates = [preferred, today].filter((d): d is CivilDate => d !== undefined);
    const day =
      candidates
        .map((d) => panel.querySelector<HTMLElement>(`[data-date="${formatISODate(d)}"]:not([data-outside])`))
        .find((cell) => cell !== null && cell.getAttribute("aria-disabled") !== "true") ??
      panel.querySelector<HTMLElement>('[data-date]:not([data-outside]):not([aria-disabled="true"])');
    day?.focus();
  }, [panelOpen]);

  if (isCompound) {
    const rangeStartShown = mode === "range" ? (anchor ?? effectiveRange.start) : undefined;
    const rangeEndShown = mode === "range" && anchor === undefined ? effectiveRange.end : undefined;
    const triggerLabel =
      mode !== "range"
        ? undefined
        : effectiveRange.start && effectiveRange.end
          ? `Choose dates, ${datePickerDateName(effectiveRange.start, locale)} to ${datePickerDateName(effectiveRange.end, locale)}`
          : "Choose dates";
    const startCarrierName = mode === "range" ? (startName ?? name) : name;
    const endCarrierName = mode === "range" ? (endName ?? name) : "";
    const curSingle = kernel.value();
    const isEmpty =
      mode === "range" ? !effectiveRange.start && !effectiveRange.end : curSingle === undefined;

    const scope: DatePickerCompoundScope = {
      handle: handle as unknown as LooseHandle,
      kernel,
      mode,
      panelOpen,
      openPanel: () => kernel.open(),
      closePanel: () => kernel.close(),
      disabled,
      readOnly,
      id,
      hint,
      locale,
      weekStartsOn,
      months: Math.max(1, Math.floor(months) || 1),
      pageBy,
      monthFormat,
      weekdayFormat,
      today,
      min,
      max,
      isUnavailable,
      isDayDisabled: (d) => kernel.calendarDisabled(d),
      allowUnavailable,
      rangeStart: rangeStartShown,
      rangeEnd: rangeEndShown,
      singleValue: curSingle,
      rangeTexts,
      rangeInvalid: draft.invalid,
      setRangeText,
      commitRangeText,
      required,
      describedBy: hint !== "" || hinted ? kernel.hintId() : undefined,
      fieldId: fieldHandle?.api.controlId(),
      triggerLabel,
      onSelectDay: onCompoundSelectDay,
      onChoosePreset,
      onClear,
      visibleMonth: effectiveMonth,
      onVisibleMonthChange: (m) => setCompoundMonth(startOfMonth(m)),
      empty: isEmpty,
      field,
      endField,
      trigger,
      panelNode,
      panelRef,
      anchorEl,
      containerElement,
      placement: resolved.placement,
      offset: resolved.offset ?? 4,
      alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
      arrow,
      arrowPadding,
    };

    const startCarrier = startCarrierName
      ? createElement("input", {
          type: "hidden",
          name: startCarrierName,
          disabled: disabled ? true : undefined,
          value:
            mode === "range"
              ? effectiveRange.start
                ? formatISODate(effectiveRange.start)
                : ""
              : curSingle
                ? formatISODate(curSingle)
                : "",
        })
      : null;
    const endCarrier = endCarrierName
      ? createElement("input", {
          type: "hidden",
          name: endCarrierName,
          disabled: disabled ? true : undefined,
          value: effectiveRange.end ? formatISODate(effectiveRange.end) : "",
        })
      : null;

    return createElement(
      PortalTargetProvider,
      { container: containerElement },
      createElement(
        DatePickerCompoundContext.Provider,
        { value: scope },
        usePart<DatePickerPartState>(
          handle as never,
          "root",
          {
            ...element,
            className,
            style,
            ref: assignRootRef,
            children: createElement(Fragment, null, children, startCarrier, endCarrier),
          },
          render as never,
        ),
      ),
    ) as ReactElement;
  }

  // Non-compound DatePicker (unchanged contract for date-picker.test.tsx).
  const fieldNode = usePart<DatePickerPartState>(handle as never, "input", {
    id,
    ref: elementRef(field, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });
  const clearIcon = usePart(handle as never, "clear-icon", { children: "\u00d7" });
  const clear = usePart(handle as never, "clear", { children: clearIcon });
  const triggerIcon = usePart(handle as never, "trigger-icon", { children: "\u25be" });
  const triggerNode = usePart(handle as never, "trigger", {
    ref: elementRef(trigger, (node): node is HTMLButtonElement => node instanceof HTMLButtonElement),
    children: triggerIcon,
  });
  const hintNode = usePart(handle as never, "hint", { children: hint });

  const previous = usePart(handle as never, "previous", {
    children: createElement("span", { "aria-hidden": "true" }, "\u2039"),
  });
  const panelHeading = usePart(handle as never, "panel-heading", {
    children: (partState: { text?: string }) => partState.text ?? "",
  });
  const next = usePart(handle as never, "next", {
    children: createElement("span", { "aria-hidden": "true" }, "\u203a"),
  });
  const nav = usePart(handle as never, "panel-nav", {
    children: createElement(Fragment, null, previous, panelHeading, next),
  });
  const selectedValue = kernel.value();
  const calendar = panelOpen
    ? createElement(Calendar, {
        month: kernel.visibleMonth(),
        weekStartsOn,
        locale,
        label: kernel.calendarLabel(),
        isDateDisabled: (date: CivilDate) => kernel.calendarDisabled(date),
        onSelect: (date: CivilDate) => kernel.choose(date, { close: closeOnSelect }),
        ...(selectedValue === undefined ? {} : { selected: selectedValue }),
        ...(today === undefined ? {} : { today }),
      })
    : null;
  const calendarHost = usePart(handle as never, "calendar-host", { children: calendar });
  const presetRows = presets.map((preset, index) =>
    createElement(DatePickerPresetRow, {
      key: `preset:${preset.label}:${String(preset.value.year)}-${String(preset.value.month)}-${String(preset.value.day)}`,
      handle: handle as unknown as LooseHandle,
      index,
      label: preset.label,
    }),
  );
  const panelContent = usePart(handle as never, "panel-content", { children });
  const panel = usePart(
    handle as never,
    "panel",
    {
      ref: panelRef,
      style: { position: "fixed", left: 0, top: 0 },
      children: createElement(Fragment, null, nav, calendarHost, ...presetRows, panelContent),
    },
    undefined,
    { portal: true, portalTarget: containerElement },
  );
  const carrier = usePart(handle as never, "carrier", {});
  const row = createElement("div", { "data-slot": "row" }, fieldNode, clear, triggerNode);

  return createElement(
    PortalTargetProvider,
    { container: containerElement },
    usePart<DatePickerPartState>(
      handle as never,
      "root",
      {
        ...element,
        className,
        style,
        ref: assignRootRef,
        children: createElement(Fragment, null, row, hintNode, panel, carrier),
      },
      render as never,
    ),
  ) as ReactElement;
}

DatePicker.displayName = "date-picker";

/** A controller for a `DatePicker`: its api, once the field is mounted. */
export function createDatePickerController(): Controller<DatePickerApi> {
  return createController<DatePickerApi>();
}

export function DatePickerInput({
  end = false,
  onChange,
  onKeyDown,
  onBlur,
  ...props
}: ComponentPropsWithoutRef<"input"> & { readonly end?: boolean | undefined }): ReactNode {
  const scope = useContext(DatePickerCompoundContext);
  if (scope === null) {
    return createElement("input", { "data-part": "input", "data-slot": "date-picker-input", ...props });
  }
  if (scope.mode === "range") {
    const index: RangeEnd = end ? 1 : 0;
    const invalid = scope.rangeInvalid[index];
    return createElement("input", {
      type: "text",
      autoComplete: "off",
      disabled: scope.disabled ? true : undefined,
      readOnly: scope.readOnly ? true : undefined,
      required: scope.required ? true : undefined,
      "aria-haspopup": "dialog",
      "aria-expanded": scope.panelOpen ? "true" : "false",
      "aria-invalid": invalid ? "true" : undefined,
      "aria-describedby": scope.describedBy,
      "data-invalid": invalid ? "" : undefined,
      "data-slot": "date-picker-input",
      ...(end ? { "data-end": "" } : {}),
      placeholder: datePlaceholder(scope.locale),
      ...props,
      ...(end ? {} : { id: props.id ?? scope.id ?? scope.fieldId }),
      value: scope.rangeTexts[index],
      ref: elementRef(end ? scope.endField : scope.field, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        onChange?.(event);
        scope.setRangeText(index, event.currentTarget.value);
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;
        if (event.key === "Enter") {
          scope.commitRangeText(index);
        } else if (event.key === "ArrowDown" && event.altKey && !scope.panelOpen) {
          event.preventDefault();
          scope.openPanel();
        }
      },
      onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
        onBlur?.(event);
        scope.commitRangeText(index);
      },
    });
  }
  return usePart<DatePickerPartState>(scope.handle as never, "input", {
    placeholder: datePlaceholder(scope.locale),
    ...props,
    ...(onChange ? { onChange } : {}),
    ...(onKeyDown ? { onKeyDown } : {}),
    ...(onBlur ? { onBlur } : {}),
    id: props.id ?? scope.id ?? scope.fieldId,
    ref: elementRef(scope.field, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });
}

const DEFAULT_TRIGGER_ICON = createElement(
  "svg",
  { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "aria-hidden": "true" },
  createElement("rect", { x: 2, y: 3, width: 12, height: 11, rx: 1.5 }),
  createElement("path", { d: "M2 6.5h12M5.5 1.5v3M10.5 1.5v3" }),
);

export function DatePickerTrigger({ children, ...rest }: ComponentPropsWithoutRef<"button">): ReactNode {
  const scope = useContext(DatePickerCompoundContext);
  if (scope === null) {
    return createElement("button", { type: "button", "data-part": "trigger", ...rest }, children);
  }
  return usePart(scope.handle as never, "trigger", {
    ...(scope.triggerLabel === undefined ? {} : { "aria-label": scope.triggerLabel }),
    ...rest,
    ref: elementRef(scope.trigger, (node): node is HTMLButtonElement => node instanceof HTMLButtonElement),
    children: children ?? DEFAULT_TRIGGER_ICON,
  });
}

function DatePickerCalendarProvider({
  scope,
  children,
}: {
  readonly scope: DatePickerCompoundScope;
  readonly children: ReactNode;
}): ReactNode {
  const isRange = scope.mode === "range";
  const [hoveredIso, setHoveredIso] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!scope.panelOpen || (isRange && scope.rangeEnd !== undefined)) {
      setHoveredIso(undefined);
    }
  }, [scope.panelOpen, isRange, scope.rangeEnd]);

  const selectedSet = useMemo(() => {
    const set = new Set<string>();
    if (isRange) {
      if (scope.rangeStart) set.add(formatISODate(scope.rangeStart));
      if (scope.rangeEnd) set.add(formatISODate(scope.rangeEnd));
    } else if (scope.singleValue) {
      set.add(formatISODate(scope.singleValue));
    }
    return set;
  }, [isRange, scope.rangeStart, scope.rangeEnd, scope.singleValue]);

  const primary = isRange ? undefined : scope.singleValue;
  const stableMonth = useMemo(
    () => scope.visibleMonth,
    [scope.visibleMonth.year, scope.visibleMonth.month, scope.visibleMonth.day],
  );
  const stablePrimary = useMemo(
    () => primary,
    [primary?.year, primary?.month, primary?.day],
  );
  const calHandle = usePrimitive(calendarPrimitive, {
    month: stableMonth,
    ...(scope.today === undefined ? {} : { today: scope.today }),
    weekStartsOn: scope.weekStartsOn,
    locale: scope.locale,
    ...(scope.min === undefined ? {} : { min: scope.min }),
    ...(scope.max === undefined ? {} : { max: scope.max }),
    ...(stablePrimary === undefined ? {} : { selected: stablePrimary }),
    isDateDisabled: scope.isDayDisabled,
    onMonthChange: scope.onVisibleMonthChange,
    onSelect: scope.onSelectDay,
    disabled: scope.disabled,
    readOnly: scope.readOnly,
    header: true,
  });

  const shown = startOfMonth(scope.visibleMonth);
  const canStepBackward =
    !scope.disabled &&
    (scope.min === undefined || compare(addMonths(shown, -1), startOfMonth(scope.min)) >= 0);
  const forwardStepCheck = scope.months > 1 ? scope.months : 1;
  const canStepForward =
    !scope.disabled &&
    (scope.max === undefined || compare(addMonths(shown, forwardStepCheck), startOfMonth(scope.max)) <= 0);

  const calScope: CalendarCompoundScope = {
    handle: calHandle as unknown as LooseCalendarHandle,
    api: calHandle.api,
    month: shown,
    locale: scope.locale,
    weekStartsOn: scope.weekStartsOn,
    showOutsideDays: true,
    fixedWeeks: false,
    months: scope.months,
    pageBy: scope.pageBy,
    monthFormat: scope.monthFormat,
    weekdayFormat: scope.weekdayFormat,
    mode: scope.mode,
    allowUnavailable: scope.allowUnavailable,
    selectedSet,
    rangeStart: isRange && scope.rangeStart ? formatISODate(scope.rangeStart) : undefined,
    rangeEnd: isRange && scope.rangeEnd ? formatISODate(scope.rangeEnd) : undefined,
    hoveredIso,
    today: scope.today,
    canStepBackward,
    canStepForward,
    isUnavailable: scope.isUnavailable,
    isDisabled: scope.isDayDisabled,
    onStepMonth: (delta) => scope.onVisibleMonthChange(addMonths(shown, delta)),
    onSelectDay: scope.onSelectDay,
    onHoverDay: (iso) => {
      if (isRange) {
        setHoveredIso((cur) => (cur === iso ? cur : iso));
      }
    },
    onSelectMonth: (y, m) => scope.onVisibleMonthChange({ year: y, month: m, day: 1 }),
  };

  return createElement(CalendarCompoundContext.Provider, { value: calScope }, children);
}

export function DatePickerContent({
  children,
  style,
  anchor: anchorProp,
  side,
  align,
  alignOffset,
  padding,
  boundary,
  arrow,
  arrowPadding,
  container,
  ...rest
}: ComponentPropsWithoutRef<"div"> &
  PopupPlacementProps & {
    readonly anchor?: Element | null | (() => Element | undefined) | undefined;
    readonly arrow?: (() => HTMLElement | undefined) | undefined;
    readonly arrowPadding?: number | undefined;
    readonly container?: HTMLElement | DocumentFragment | undefined;
  }): ReactNode {
  const scope = useContext(DatePickerCompoundContext);
  const binding = useRef<PositionBinding | null>(null);
  const resolvedPlacement = resolvePlacement({
    placement: scope?.placement,
    side,
    align,
    offset: scope?.offset,
    alignOffset: alignOffset ?? scope?.alignOffset,
    padding: padding ?? scope?.padding,
    boundary: boundary ?? scope?.boundary,
    defaultPlacement: "bottom-start",
    defaultOffset: 4,
  });

  useIsomorphicLayoutEffect(() => {
    const panel = scope?.panelNode.current ?? null;
    const anchor =
      typeof anchorProp === "function"
        ? anchorProp()
        : (anchorProp ?? scope?.field.current ?? scope?.trigger.current ?? null);
    if (!scope?.panelOpen || panel === null || anchor === null || anchor === undefined) {
      binding.current?.destroy();
      binding.current = null;
      return;
    }
    binding.current?.destroy();
    binding.current = positionElement(anchor, panel, {
      placement: resolvedPlacement.placement,
      offset: resolvedPlacement.offset,
      alignOffset: alignOffset ?? scope.alignOffset,
      padding: resolvedPlacement.padding,
      boundary: resolvedPlacement.boundary,
      arrow: arrow ?? scope.arrow,
      arrowPadding: arrowPadding ?? scope.arrowPadding,
    });
    return () => {
      binding.current?.destroy();
      binding.current = null;
    };
  }, [
    scope?.panelOpen,
    anchorProp,
    resolvedPlacement.placement,
    resolvedPlacement.offset,
    alignOffset,
    scope?.alignOffset,
    resolvedPlacement.padding,
    resolvedPlacement.boundary,
    arrow,
    arrowPadding,
    scope?.arrow,
    scope?.arrowPadding,
  ]);

  if (scope === null) return null;

  const content = createElement(DatePickerCalendarProvider, { scope, children });
  return usePart(
    scope.handle as never,
    "panel",
    {
      ...(scope.mode === "range" ? { "aria-label": "Choose dates" } : {}),
      ...rest,
      ref: scope.panelRef,
      style: { position: "fixed", left: 0, top: 0, ...(style ?? {}) },
      children: content,
    },
    undefined,
    { portal: true, portalTarget: container ?? scope.containerElement },
  );
}

export function DatePickerHint({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: { readonly example: string; readonly placeholder: string }) => ReactNode);
}): ReactNode {
  const scope = useContext(DatePickerCompoundContext);
  if (scope === null) {
    return DatePickerParts.DatePickerHintPart({
      children: typeof children === "function" ? children({ example: "", placeholder: "" }) : children,
      ...rest,
    } as never);
  }
  const placeholder = datePlaceholder(scope.locale);
  const content =
    typeof children === "function"
      ? children({ example: placeholder, placeholder })
      : (children ?? (scope.hint === "" ? placeholder : scope.hint));
  return usePart(scope.handle as never, "hint", { ...rest, children: content });
}

export function DatePickerClear({
  children,
  onClick,
  ...rest
}: ComponentPropsWithoutRef<"button">): ReactNode {
  const scope = useContext(DatePickerCompoundContext);
  if (scope === null) {
    return DatePickerParts.DatePickerClearPart({ children, onClick, ...rest } as never);
  }
  return createElement(
    "button",
    {
      type: "button",
      "aria-label": "Clear date",
      disabled: scope.disabled ? true : undefined,
      "data-part": "clear",
      "data-slot": "date-picker-clear",
      "data-empty": scope.empty ? "" : undefined,
      ...rest,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          scope.onClear();
        }
      },
    },
    children ?? "\u00d7",
  );
}

export function DatePickerPreset({
  value,
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "value"> & {
  readonly value: CivilDate | string | readonly (CivilDate | string)[];
}): ReactNode {
  const scope = useContext(DatePickerCompoundContext);
  if (scope === null) {
    return DatePickerParts.DatePickerPresetPart({ value, children, onClick, ...rest } as never);
  }
  let selected = false;
  if (Array.isArray(value)) {
    const s = toCivilDate(value[0]);
    const e = toCivilDate(value[1]);
    selected = Boolean(
      s &&
        scope.rangeStart &&
        formatISODate(s) === formatISODate(scope.rangeStart) &&
        (!e || (scope.rangeEnd && formatISODate(e) === formatISODate(scope.rangeEnd))),
    );
  } else {
    const d = toCivilDate(value as CivilDate | string);
    selected = Boolean(d && scope.singleValue && formatISODate(d) === formatISODate(scope.singleValue));
  }
  return createElement(
    "button",
    {
      type: "button",
      "aria-pressed": selected ? "true" : "false",
      "data-part": "preset",
      "data-slot": "date-picker-preset",
      ...(selected ? { "data-selected": "" } : {}),
      ...rest,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          scope.onChoosePreset(value);
        }
      },
    },
    children,
  );
}

export {
  CalendarPrevious,
  CalendarHeading,
  CalendarNext,
  CalendarGrid,
  CalendarWeekdays,
  CalendarWeekday,
  CalendarWeeks,
  CalendarDay,
} from "./calendar";

