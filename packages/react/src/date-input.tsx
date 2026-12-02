/**
 * @stable
 *
 * The date field on the headless path: the primitive owns the date, the raw text,
 * the commit rule, the arrow stepping, the derived picker name and every
 * attribute; React owns the elements and the one DOM fact the kernel cannot hold —
 * the input node `api.focus()` reaches.
 *
 * The markup is unchanged: `div[data-slot="date-input"][data-part="input"]`
 * containing the `input[type="text"]` and the disclosure button
 * (`button[data-picker-toggle]` with a decorative `▾`). The `▾` is placed here
 * because a slot carries attributes and not content.
 *
 * Host channels: `className`/`style`/`data-*`/`aria-*` land on the root, `id` on
 * the input (the element a label would name), and `ref` receives the root
 * element. The api, with `focus()` wired to the input, is attached to a
 * `controller` while the field is mounted.
 */
import {
  createContext,
  createElement,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import {
  dateInputPrimitive,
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

export type DateGranularity = "day" | "hour" | "minute" | "second";
export type DateUnavailable =
  | ((isoDate: string) => boolean)
  | { readonly weekday?: readonly number[] | undefined };

export interface DateSegmentData {
  readonly key: string;
  readonly type: "month" | "day" | "year" | "hour" | "minute" | "second" | "dayPeriod" | "literal";
  readonly editable: boolean;
  readonly text: string;
  readonly placeholder: string;
  readonly value: number | string | null;
}

/** The kernel api plus segmented & focus methods. */
export interface DateInputApi extends PrimitiveDateInputApi {
  focus(segment?: string): void;
  setValue(next: string | null): void;
  clear(): void;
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
  onChange?: (date: any) => void;
  /** Reports committed value changes. */
  onValueChange?: (value: any) => void;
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

interface ParsedSegments {
  year: number | null;
  month: number | null;
  day: number | null;
  hour: number | null;
  minute: number | null;
  second: number | null;
}

const EMPTY_SEGMENTS: ParsedSegments = {
  year: null,
  month: null,
  day: null,
  hour: null,
  minute: null,
  second: null,
};

function parseDateTimeValue(raw: unknown): ParsedSegments {
  if (raw === null || raw === undefined || raw === "") return { ...EMPTY_SEGMENTS };
  if (typeof raw === "object" && "year" in raw) {
    const c = raw as CivilDate;
    return { year: c.year, month: c.month, day: c.day, hour: 0, minute: 0, second: 0 };
  }
  if (typeof raw !== "string") return { ...EMPTY_SEGMENTS };
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(raw.trim());
  if (!m) return { ...EMPTY_SEGMENTS };
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour: m[4] !== undefined ? Number(m[4]) : null,
    minute: m[5] !== undefined ? Number(m[5]) : null,
    second: m[6] !== undefined ? Number(m[6]) : null,
  };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatIsoFromSegments(p: ParsedSegments, granularity: DateGranularity): string | null {
  if (p.year === null || p.month === null || p.day === null) return null;
  const datePart = `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  if (granularity === "day") return datePart;
  const hh = String(p.hour ?? 0).padStart(2, "0");
  const mm = String(p.minute ?? 0).padStart(2, "0");
  if (granularity === "hour" || granularity === "minute") return `${datePart}T${hh}:${mm}`;
  const ss = String(p.second ?? 0).padStart(2, "0");
  return `${datePart}T${hh}:${mm}:${ss}`;
}

function isUnavailableDate(iso: string | null, unavailable: DateUnavailable | undefined): boolean {
  if (!iso || !unavailable) return false;
  const dateOnly = iso.slice(0, 10);
  if (typeof unavailable === "function") return unavailable(dateOnly);
  if (unavailable.weekday && unavailable.weekday.length > 0) {
    const c = parseDate(dateOnly);
    if (!c) return false;
    const dow = new Date(Date.UTC(c.year, c.month - 1, c.day)).getUTCDay();
    return unavailable.weekday.includes(dow);
  }
  return false;
}

function toIsoDateOnly(input: CivilDate | string | undefined): string | undefined {
  if (input === undefined) return undefined;
  if (typeof input === "string") return input.slice(0, 10);
  return formatISODate(input);
}

interface SegmentedContextValue {
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly registerRef: (type: string, el: HTMLInputElement | null) => void;
  readonly onSegmentKeyDown: (seg: DateSegmentData, e: React.KeyboardEvent<HTMLInputElement>) => void;
}
const SegmentedDateContext = createContext<SegmentedContextValue | null>(null);

const SEGMENT_PLACEHOLDERS: Record<string, string> = {
  month: "mm",
  day: "dd",
  year: "yyyy",
  hour: "hh",
  minute: "mm",
  second: "ss",
  dayPeriod: "AM",
};

/** One segment of a compound/segmented `DateInput`. */
export function DateInputSegment({
  segment,
  children,
  className,
  style,
  ...rest
}: Omit<ComponentPropsWithoutRef<"input">, "value"> & {
  readonly segment: DateSegmentData;
  readonly children?: ReactNode;
}): ReactNode {
  const ctx = useContext(SegmentedDateContext);
  if (!segment.editable) {
    return createElement(
      "span",
      {
        "data-slot": "date-input-segment",
        "data-type": "literal",
        "aria-hidden": "true",
        className,
        style,
      },
      children ?? segment.text,
    );
  }
  return createElement("input", {
    type: "text",
    inputMode: segment.type === "dayPeriod" ? "text" : "numeric",
    readOnly: true,
    "aria-label": segment.type,
    "data-slot": "date-input-segment",
    "data-type": segment.type,
    placeholder: segment.placeholder,
    value: segment.text,
    disabled: ctx?.disabled,
    className,
    style,
    ref: (el: HTMLInputElement | null) => ctx?.registerRef(segment.type, el),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => ctx?.onSegmentKeyDown(segment, e),
    ...rest,
  });
}
DateInputSegment.displayName = "DateInputSegment";

function SegmentedDateInput(props: DateInputProps): ReactElement {
  const {
    value: controlledValue,
    defaultValue,
    min,
    max,
    disabled = false,
    readOnly = false,
    required = false,
    name,
    label = "Date",
    locale = "en-US",
    granularity = "day",
    hourCycle,
    unavailable,
    onChange,
    onValueChange,
    children,
    id,
    className,
    style,
    ref,
    controller,
    ...element
  } = props;

  const isControlled = controlledValue !== undefined;
  const [uncontrolledIso, setUncontrolledIso] = useState<string | null>(() => {
    const init = parseDateTimeValue(defaultValue);
    return formatIsoFromSegments(init, granularity);
  });
  const currentIso = isControlled
    ? formatIsoFromSegments(parseDateTimeValue(controlledValue), granularity)
    : uncontrolledIso;

  const [parts, setParts] = useState<ParsedSegments>(() =>
    parseDateTimeValue(isControlled ? controlledValue : defaultValue),
  );
  useEffect(() => {
    if (isControlled) {
      setParts(parseDateTimeValue(controlledValue));
    }
  }, [isControlled, controlledValue]);

  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const digitBuf = useRef<{ type: string; text: string }>({ type: "", text: "" });
  const rootRef = useRef<HTMLElement | null>(null);

  const registerRef = useCallback((type: string, el: HTMLInputElement | null) => {
    if (el) inputRefs.current.set(type, el);
    else inputRefs.current.delete(type);
  }, []);

  const useHour12 = useMemo(() => {
    if (hourCycle === 12) return true;
    if (hourCycle === 24) return false;
    return !locale.startsWith("de") && !locale.startsWith("ja") && locale === "en-US";
  }, [hourCycle, locale]);

  const segments = useMemo<readonly DateSegmentData[]>(() => {
    const opts: Intl.DateTimeFormatOptions = {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...(granularity !== "day"
        ? {
            hour: "2-digit",
            minute: "2-digit",
            ...(granularity === "second" ? { second: "2-digit" } : {}),
            hour12: useHour12,
          }
        : {}),
    };
    const fmt = new Intl.DateTimeFormat(locale, opts);
    const rawParts = fmt.formatToParts(new Date(Date.UTC(2026, 10, 2, 14, 30, 45)));
    const out: DateSegmentData[] = [];
    const seen = new Map<string, number>();
    for (const rp of rawParts) {
      const k = rp.type;
      const n = seen.get(k) ?? 0;
      seen.set(k, n + 1);
      const key = `${k}-${n}`;
      if (k === "month" || k === "day" || k === "year" || k === "hour" || k === "minute" || k === "second" || k === "dayPeriod") {
        let val: number | string | null = null;
        let text = "";
        if (k === "year" && parts.year !== null) {
          val = parts.year;
          text = String(parts.year).padStart(4, "0");
        } else if (k === "month" && parts.month !== null) {
          val = parts.month;
          text = String(parts.month).padStart(2, "0");
        } else if (k === "day" && parts.day !== null) {
          val = parts.day;
          text = String(parts.day).padStart(2, "0");
        } else if (k === "hour" && parts.hour !== null) {
          val = parts.hour;
          const shown = useHour12 ? ((parts.hour % 12) || 12) : parts.hour;
          text = String(shown).padStart(2, "0");
        } else if (k === "minute" && parts.minute !== null) {
          val = parts.minute;
          text = String(parts.minute).padStart(2, "0");
        } else if (k === "second" && parts.second !== null) {
          val = parts.second;
          text = String(parts.second).padStart(2, "0");
        } else if (k === "dayPeriod" && parts.hour !== null) {
          const p = parts.hour >= 12 ? "PM" : "AM";
          val = p;
          text = p;
        }
        out.push({
          key,
          type: k,
          editable: true,
          text,
          placeholder: SEGMENT_PLACEHOLDERS[k] ?? "",
          value: val,
        });
      } else if (rp.type === "literal") {
        out.push({
          key,
          type: "literal",
          editable: false,
          text: rp.value,
          placeholder: "",
          value: rp.value,
        });
      }
    }
    return out;
  }, [locale, granularity, useHour12, parts]);

  const commitSegments = useCallback(
    (nextParts: ParsedSegments) => {
      setParts(nextParts);
      const nextIso = formatIsoFromSegments(nextParts, granularity);
      if (nextIso !== currentIso) {
        if (!isControlled) setUncontrolledIso(nextIso);
        onValueChange?.(nextIso);
        onChange?.(nextIso);
      }
    },
    [granularity, currentIso, isControlled, onValueChange, onChange],
  );

  const editableTypes = useMemo(
    () => segments.filter((s) => s.editable).map((s) => s.type),
    [segments],
  );

  const moveFocus = useCallback(
    (currentType: string, delta: number) => {
      const idx = editableTypes.indexOf(currentType as DateSegmentData["type"]);
      if (idx === -1) return;
      const target = editableTypes[idx + delta];
      if (target) {
        digitBuf.current = { type: "", text: "" };
        inputRefs.current.get(target)?.focus();
      }
    },
    [editableTypes],
  );

  const onSegmentKeyDown = useCallback(
    (seg: DateSegmentData, e: React.KeyboardEvent<HTMLInputElement>) => {
      if (disabled || readOnly) return;
      const t = seg.type;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveFocus(t, -1);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        moveFocus(t, 1);
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        digitBuf.current = { type: "", text: "" };
        if (t !== "dayPeriod" && t !== "literal") {
          const next = { ...parts, [t]: null };
          commitSegments(next);
        }
        return;
      }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        digitBuf.current = { type: "", text: "" };
        const dir = e.key === "ArrowUp" ? 1 : -1;
        if (t === "dayPeriod") {
          const curHour = parts.hour ?? 9;
          const nextHour = (curHour + 12) % 24;
          commitSegments({ ...parts, hour: nextHour });
          return;
        }
        const curY = parts.year ?? 2026;
        const curM = parts.month ?? 1;
        let nextVal = 0;
        if (t === "year") nextVal = Math.max(1, Math.min(9999, (parts.year ?? 2026) + dir));
        else if (t === "month") nextVal = ((((parts.month ?? 1) - 1 + dir) % 12 + 12) % 12) + 1;
        else if (t === "day") {
          const maxD = daysInMonth(curY, curM);
          nextVal = ((((parts.day ?? 1) - 1 + dir) % maxD + maxD) % maxD) + 1;
        } else if (t === "hour") {
          const h = parts.hour ?? 0;
          nextVal = ((h + dir) % 24 + 24) % 24;
        } else if (t === "minute" || t === "second") {
          const v = parts[t] ?? 0;
          nextVal = ((v + dir) % 60 + 60) % 60;
        }
        if (t !== "literal") {
          commitSegments({ ...parts, [t]: nextVal });
        }
        return;
      }
      if (/^\d$/.test(e.key) && t !== "dayPeriod" && t !== "literal") {
        e.preventDefault();
        const maxLen = t === "year" ? 4 : 2;
        const buf = digitBuf.current.type === t ? digitBuf.current.text + e.key : e.key;
        let num = Number(buf);
        const curY = parts.year ?? 2026;
        const curM = parts.month ?? 1;
        const maxVal =
          t === "year" ? 9999 : t === "month" ? 12 : t === "day" ? daysInMonth(curY, curM) : t === "hour" ? (useHour12 ? 12 : 23) : 59;
        if (num > maxVal && buf.length > 1) {
          digitBuf.current = { type: t, text: e.key };
          num = Number(e.key);
        } else {
          digitBuf.current = { type: t, text: buf };
        }
        const minVal = t === "month" || t === "day" || (t === "hour" && useHour12) ? 1 : 0;
        const storedNum =
          t === "hour" && useHour12
            ? ((parts.hour ?? 0) >= 12 ? (num % 12) + 12 : num % 12)
            : Math.max(minVal, Math.min(maxVal, num));
        commitSegments({ ...parts, [t]: storedNum });
        if (digitBuf.current.text.length >= maxLen || (maxLen === 2 && Number(digitBuf.current.text) * 10 > maxVal)) {
          moveFocus(t, 1);
        }
      }
    },
    [disabled, readOnly, moveFocus, parts, commitSegments, useHour12],
  );

  const minIso = toIsoDateOnly(min);
  const maxIso = toIsoDateOnly(max);
  const dateIso = currentIso ? currentIso.slice(0, 10) : null;
  const outOfRange = Boolean(dateIso && ((minIso && dateIso < minIso) || (maxIso && dateIso > maxIso)));
  const blocked = isUnavailableDate(currentIso, unavailable);
  const invalid = outOfRange || blocked;

  const controllerApi = useMemo<DateInputApi>(
    () => ({
      value: () => (dateIso ? parseDate(dateIso) : undefined),
      text: () => currentIso ?? "",
      setText: (next: string) => commitSegments(parseDateTimeValue(next)),
      setValue: (next: string | null) => commitSegments(parseDateTimeValue(next)),
      clear: () => commitSegments({ ...EMPTY_SEGMENTS }),
      commit: () => (dateIso ? parseDate(dateIso) : undefined),
      step: () => (dateIso ? parseDate(dateIso) : undefined),
      openPicker: () => {},
      isInvalid: () => invalid,
      focus: (seg?: string) => {
        const target = seg ? inputRefs.current.get(seg) : inputRefs.current.get(editableTypes[0] ?? "month");
        target?.focus();
      },
    }),
    [dateIso, currentIso, commitSegments, invalid, editableTypes],
  );
  useControllerAttach(controller, controllerApi);

  const setRootRef = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref && typeof ref === "object") (ref as { current: HTMLElement | null }).current = node;
  };

  return createElement(
    SegmentedDateContext.Provider,
    { value: { disabled, readOnly, registerRef, onSegmentKeyDown } },
    createElement(
      "div",
      {
        role: "group",
        "aria-label": label,
        "aria-disabled": disabled ? "true" : undefined,
        "aria-invalid": invalid ? "true" : undefined,
        "data-slot": "date-input",
        "data-part": "input",
        "data-state": currentIso ? "filled" : "empty",
        "data-disabled": disabled ? "" : undefined,
        "data-readonly": readOnly ? "" : undefined,
        "data-invalid": invalid ? "" : undefined,
        id,
        className,
        style,
        ref: setRootRef,
        ...element,
      },
      typeof children === "function"
        ? (children as (s: { readonly segments: readonly DateSegmentData[] }) => ReactNode)({ segments })
        : segments.map((seg) => createElement(DateInputSegment, { key: seg.key, segment: seg })),
      name
        ? createElement("input", {
            type: "hidden",
            name,
            required,
            value: currentIso ?? "",
          })
        : null,
    ),
  );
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
    onValueChange,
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
    // Both names go in: the kernel folds the alias onto its canonical name and
    // calls it once, so the host's spelling reaches the same handler.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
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
      setValue: (next) => kernel.setText(next ?? ""),
      clear: () => kernel.setText(""),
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
  // content slot (plan W1-14).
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

export { DateInputRoot, DateInputInput } from "./date-input-parts";
export type { DateInputRootProps } from "./date-input-parts";
