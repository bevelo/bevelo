// A date or a time as a row of segments, one input per unit, in the locale's
// order. Shared by the segmented `DateInput` and `TimeInput`.
//
// Values are the strings native inputs submit: `YYYY-MM-DD`,
// `YYYY-MM-DDTHH:mm[:ss]` and `HH:mm[:ss]`. The segments hold `fields`, one
// number per unit or `null` while empty. Fields typed over a value differ from
// it until every segment is filled, so the edit is kept beside the value with
// the value it was typed over (`fieldsFor`); a value from anywhere else leaves
// the edit behind.
//
// The browser never writes a segment's text: `beforeinput` is canceled and the
// typed characters go through `insert`, and text an input method commits anyway
// is read back by `adopt`.
//
// Internal: not exported from any public subpath.

import { createContext, createElement, useContext, useEffect, useLayoutEffect, useReducer, useRef } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactElement, ReactNode, Ref } from "react";
import { createDetails } from "@bevelo/core";
import type { ChangeDetails } from "@bevelo/core";
import { daysInMonth, parseDateInput } from "@bevelo/date";
import { FieldContext, FieldNameContext } from "./field-context";
import { cachedDateTimeFormat, cachedDisplayNames } from "./intl-cache";

export type SegmentKind = "date" | "time";
export type SegmentGranularity = "day" | "hour" | "minute" | "second";
export type HourCycle = 12 | 24;
export type SegmentType = "year" | "month" | "day" | "hour" | "minute" | "second" | "dayPeriod" | "literal";
type EditableType = Exclude<SegmentType, "literal">;
type Fields = Record<EditableType, number | null>;
type Buffer = { readonly type: EditableType; readonly text: string } | null;
type Format = {
  readonly kind: SegmentKind;
  readonly granularity: SegmentGranularity;
  readonly hourCycle: HourCycle;
  readonly locale: string;
};

/** Why a segmented value wants to change. */
export type SegmentChangeReason = "input-change" | "step-key" | "paste" | "reset" | "imperative";

/** Days a date marks invalid: a predicate over ISO day text, or weekdays (0 is Sunday). */
export type SegmentUnavailable =
  | ((isoDate: string) => boolean)
  | { readonly weekday?: readonly number[] | undefined };

/** One segment, as a renderer needs it, in the order the locale shows them. */
export interface SegmentData {
  /** The type, or `literal-<n>` for the text between segments. */
  readonly key: string;
  readonly type: SegmentType;
  /** False for the text between segments. */
  readonly editable: boolean;
  /** What it shows: the padded number, or the day period's name. Empty while it holds nothing. */
  readonly text: string;
  readonly placeholder: string;
  /** The number it holds, or `null` while empty. AM is 0 and PM is 1. */
  readonly value: number | null;
  readonly min: number;
  readonly max: number;
  /** Whether it holds nothing yet. */
  readonly empty: boolean;
  /** Its name in the locale, like "month". */
  readonly label: string;
}

const emptyFields = (): Fields => ({
  year: null,
  month: null,
  day: null,
  hour: null,
  minute: null,
  second: null,
  dayPeriod: null,
});

const pad = (value: number, length: number): string => String(value).padStart(length, "0");
const bidiMarks = /[‎‏؜]/g;

// A time always shows minutes.
function typesOf({ kind, granularity, hourCycle }: Omit<Format, "locale">): EditableType[] {
  const unit = kind === "time" && granularity === "day" ? "minute" : granularity;
  const types: EditableType[] = kind === "date" ? ["year", "month", "day"] : [];
  if (unit === "day") {
    return types;
  }
  types.push("hour");
  if (unit !== "hour") {
    types.push("minute");
  }
  if (unit === "second") {
    types.push("second");
  }
  if (hourCycle === 12) {
    types.push("dayPeriod");
  }
  return types;
}

const hourCycles = new Map<string, HourCycle>();

/** The clock a locale uses when none is given. */
export function hourCycleOf(locale: string): HourCycle {
  let cycle = hourCycles.get(locale);
  if (cycle === undefined) {
    const { hourCycle } = cachedDateTimeFormat(locale, { hour: "numeric" }).resolvedOptions();
    cycle = hourCycle === "h11" || hourCycle === "h12" ? 12 : 24;
    hourCycles.set(locale, cycle);
  }
  return cycle;
}

type LayoutItem = { readonly type: SegmentType; text: string };
const layouts = new Map<string, LayoutItem[]>();

function layoutOf(format: Format): readonly LayoutItem[] {
  const key = JSON.stringify(format);
  const cached = layouts.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const types = typesOf(format);
  const has = (type: EditableType): boolean => types.includes(type);
  const formatter = cachedDateTimeFormat(format.locale, {
    timeZone: "UTC",
    calendar: "gregory",
    numberingSystem: "latn",
    ...(has("year") ? { year: "numeric", month: "2-digit", day: "2-digit" } : {}),
    ...(has("hour") ? { hour: "2-digit", hourCycle: format.hourCycle === 12 ? "h12" : "h23" } : {}),
    ...(has("minute") ? { minute: "2-digit" } : {}),
    ...(has("second") ? { second: "2-digit" } : {}),
  });
  const layout: LayoutItem[] = [];
  for (const part of formatter.formatToParts(Date.UTC(2001, 1, 3, 16, 5, 6))) {
    if (part.type === "literal") {
      // Engines differ on the space before AM or PM, so every one shows a plain space.
      const text = part.value.replace(bidiMarks, "").replace(/\s/g, " ");
      const last = layout[layout.length - 1];
      if (last?.type === "literal") {
        last.text += text;
      } else if (text !== "") {
        layout.push({ type: "literal", text });
      }
    } else if (has(part.type as EditableType)) {
      layout.push({ type: part.type as EditableType, text: "" });
    }
  }
  while (layout[0]?.type === "literal") {
    layout.shift();
  }
  while (layout[layout.length - 1]?.type === "literal") {
    layout.pop();
  }
  layouts.set(key, layout);
  return layout;
}

const periodNames = new Map<string, readonly [string, string]>();

function dayPeriodsOf(locale: string): readonly [string, string] {
  let names = periodNames.get(locale);
  if (names === undefined) {
    const formatter = cachedDateTimeFormat(locale, { hour: "numeric", hourCycle: "h12", timeZone: "UTC" });
    const name = (hour: number): string | undefined =>
      formatter.formatToParts(Date.UTC(2001, 0, 1, hour)).find((part) => part.type === "dayPeriod")?.value;
    names = [name(0) ?? "AM", name(12) ?? "PM"];
    periodNames.set(locale, names);
  }
  return names;
}

const englishNames: Record<EditableType, string> = {
  year: "year",
  month: "month",
  day: "day",
  hour: "hour",
  minute: "minute",
  second: "second",
  dayPeriod: "AM/PM",
};
const fieldNames = new Map<string, string>();

function labelOf(type: EditableType, locale: string): string {
  const key = `${locale}|${type}`;
  let name = fieldNames.get(key);
  if (name === undefined) {
    try {
      name = cachedDisplayNames(locale, { type: "dateTimeField" }).of(type) ?? englishNames[type];
    } catch {
      name = englishNames[type];
    }
    fieldNames.set(key, name);
  }
  return name;
}

const placeholders: Record<EditableType, string> = {
  year: "yyyy",
  month: "mm",
  day: "dd",
  hour: "hh",
  minute: "mm",
  second: "ss",
  dayPeriod: "AM",
};

// A day takes what its month has, or 31 before the month is known, and
// February 29 before the year is.
function boundsOf(type: EditableType, fields: Fields, hourCycle: HourCycle): readonly [number, number] {
  switch (type) {
    case "year":
      return [1, 9999];
    case "month":
      return [1, 12];
    case "day":
      return [1, fields.month === null ? 31 : daysInMonth(fields.year ?? 2000, fields.month)];
    case "hour":
      return hourCycle === 12 ? [1, 12] : [0, 23];
    case "dayPeriod":
      return [0, 1];
    default:
      return [0, 59];
  }
}

const digitsOf = (type: EditableType): number => (type === "year" ? 4 : 2);

// A day past its month's end becomes the month's last day.
function clampDay(fields: Fields): Fields {
  if (fields.day === null || fields.month === null) {
    return fields;
  }
  const last = daysInMonth(fields.year ?? 2000, fields.month);
  return fields.day > last ? { ...fields, day: last } : fields;
}

function textOf(type: EditableType, value: number | null, locale: string): string {
  if (value === null) {
    return "";
  }
  return type === "dayPeriod" ? dayPeriodsOf(locale)[value] ?? "" : pad(value, digitsOf(type));
}

// What's being typed shows as typed, unpadded, until the segment is done.
function segmentsOf(format: Format, fields: Fields, buffer: Buffer): SegmentData[] {
  let literals = 0;
  return layoutOf(format).map(({ type, text }): SegmentData => {
    if (type === "literal") {
      return {
        key: `literal-${literals++}`,
        type,
        editable: false,
        text,
        placeholder: "",
        value: null,
        min: 0,
        max: 0,
        empty: false,
        label: "",
      };
    }
    const value = fields[type];
    const [min, max] = boundsOf(type, fields, format.hourCycle);
    const typing = buffer?.type === type ? buffer.text : null;
    return {
      key: type,
      type,
      editable: true,
      text: typing ?? textOf(type, value, format.locale),
      placeholder: placeholders[type],
      value,
      min,
      max,
      empty: value === null && typing === null,
      label: labelOf(type, format.locale),
    };
  });
}

// A digit adds to what's being typed while the number still fits, else starts
// over, and the segment is done once no other digit could follow, like "4" for
// a month.
function typeDigit(fields: Fields, buffer: Buffer, type: EditableType, digit: string, hourCycle: HourCycle) {
  const [min, max] = boundsOf(type, fields, hourCycle);
  const digits = digitsOf(type);
  let text = buffer?.type === type ? buffer.text + digit : digit;
  if (text.length > digits || Number(text) > max) {
    text = digit;
  }
  const number = Number(text);
  const done = text.length >= digits || number * 10 > max;
  const next = { ...fields, [type]: number >= min && number <= max ? number : null };
  return {
    // 2, 20 and 202 aren't leap years, so a year still being typed keeps February 29.
    fields: type === "year" && !done ? next : clampDay(next),
    buffer: done ? null : { type, text },
    done,
  };
}

// The period whose name starts with the letter, in the locale or in English.
function typePeriod(fields: Fields, letter: string, locale: string): Fields | undefined {
  const lower = letter.toLowerCase();
  const names = dayPeriodsOf(locale);
  const shared = names.every((name) => name.toLowerCase().startsWith(lower));
  const index = names.findIndex((name, at) =>
    [shared ? "" : name, at === 1 ? "pm" : "am"].some(
      (candidate) => candidate !== "" && candidate.toLowerCase().startsWith(lower),
    ),
  );
  return index === -1 ? undefined : { ...fields, dayPeriod: index };
}

// Steps a segment, wrapping at its ends without touching the others. An empty
// segment starts at `start`.
function stepField(fields: Fields, type: EditableType, delta: number, hourCycle: HourCycle, start: number): Fields {
  const [min, max] = boundsOf(type, fields, hourCycle);
  const current = fields[type];
  const span = max - min + 1;
  const value = current === null ? start : min + ((((current - min + delta) % span) + span) % span);
  return clampDay({ ...fields, [type]: value });
}

const pageSteps: Record<EditableType, number> = {
  year: 5,
  month: 3,
  day: 7,
  hour: 3,
  minute: 15,
  second: 15,
  dayPeriod: 1,
};

function isoDay(year: number, month: number, day: number): string | null {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** The value the fields make, or `null` while any segment shown is empty. */
function valueOf(fields: Fields, format: Omit<Format, "locale">): string | null {
  const types = typesOf(format);
  if (types.some((type) => fields[type] === null)) {
    return null;
  }
  let date = "";
  if (format.kind === "date") {
    date = isoDay(fields.year!, fields.month!, fields.day!) ?? "";
    if (date === "") {
      return null;
    }
    if (!types.includes("hour")) {
      return date;
    }
  }
  const hour = format.hourCycle === 12 ? (fields.hour! % 12) + (fields.dayPeriod === 1 ? 12 : 0) : fields.hour!;
  let time = `${pad(hour, 2)}:${pad(fields.minute ?? 0, 2)}`;
  if (types.includes("second")) {
    time += `:${pad(fields.second!, 2)}`;
  }
  return format.kind === "date" ? `${date}T${time}` : time;
}

type Parts = {
  date?: { year: number; month: number; day: number };
  hour?: number;
  minute?: number;
  second?: number;
};

const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const timePattern = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

function partsOf(value: unknown): Parts | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const [datePart = "", timePart = ""] = value.includes("T")
    ? value.split("T")
    : timePattern.test(value)
      ? ["", value]
      : [value, ""];
  const parts: Parts = {};
  if (datePart !== "") {
    const match = datePattern.exec(datePart);
    if (match === null) {
      return undefined;
    }
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (isoDay(year, month, day) === null) {
      return undefined;
    }
    parts.date = { year, month, day };
  }
  if (timePart !== "") {
    const match = timePattern.exec(timePart);
    if (match === null) {
      return undefined;
    }
    const [hour, minute, second] = [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
    if (hour > 23 || minute > 59 || second > 59) {
      return undefined;
    }
    Object.assign(parts, { hour, minute, second });
  }
  return parts.date !== undefined || parts.hour !== undefined ? parts : undefined;
}

/** The fields an ISO value fills, for the segments an input shows. */
function fieldsOf(value: string | null, format: Omit<Format, "locale">): Fields {
  const fields = emptyFields();
  const parts = partsOf(value);
  if (parts === undefined) {
    return fields;
  }
  const types = typesOf(format);
  if (format.kind === "date") {
    if (parts.date === undefined) {
      return fields;
    }
    Object.assign(fields, parts.date);
  }
  if (types.includes("hour")) {
    if (parts.hour === undefined) {
      if (format.kind === "time") {
        return fields;
      }
      Object.assign(parts, { hour: 0, minute: 0, second: 0 });
    }
    const hour = parts.hour!;
    fields.hour = format.hourCycle === 12 ? hour % 12 || 12 : hour;
    if (format.hourCycle === 12) {
      fields.dayPeriod = hour >= 12 ? 1 : 0;
    }
    if (types.includes("minute")) {
      fields.minute = parts.minute!;
    }
    if (types.includes("second")) {
      fields.second = parts.second!;
    }
  }
  return fields;
}

/** A value in the input's own shape, or `null` when it isn't one it can show. */
export function normalizeSegmentValue(value: unknown, format: Omit<Format, "locale">): string | null {
  return valueOf(fieldsOf(typeof value === "string" ? value : null, format), format);
}

// Sorts as text: `YYYY-MM-DDTHH:mm:ss`, or `HH:mm:ss` for a time.
function sortKey(parts: Parts): string {
  const time =
    parts.hour === undefined ? "" : `${pad(parts.hour, 2)}:${pad(parts.minute!, 2)}:${pad(parts.second!, 2)}`;
  if (parts.date === undefined) {
    return time;
  }
  const { year, month, day } = parts.date;
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}${time === "" ? "" : `T${time}`}`;
}

// A bound with a date alone compares dates, so `max: "2026-12-31"` takes any time that day.
function compareTo(value: string, bound: string): number {
  const a = partsOf(value);
  const b = partsOf(bound);
  if (a === undefined || b === undefined) {
    return 0;
  }
  let left = sortKey(a);
  let right = sortKey(b);
  if (a.date !== undefined && b.date !== undefined && (b.hour === undefined || a.hour === undefined)) {
    left = left.slice(0, 10);
    right = right.slice(0, 10);
  }
  return left < right ? -1 : left > right ? 1 : 0;
}

function isUnavailable(value: string, unavailable: SegmentUnavailable | undefined): boolean {
  const day = value.slice(0, 10);
  if (unavailable === undefined || !datePattern.test(day)) {
    return false;
  }
  if (typeof unavailable === "function") {
    return unavailable(day);
  }
  const weekdays = unavailable.weekday ?? [];
  const parts = partsOf(day)!.date!;
  return weekdays.includes(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay());
}

const separators = /[\s/.,:\-–]/u;

// A browser counts every segment as a text field that blocks implicit
// submission, which a native date input doesn't.
const segmentInputs = new WeakSet<HTMLInputElement>();
const blocksImplicitSubmission = new Set([
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "date",
  "month",
  "week",
  "time",
  "datetime-local",
  "number",
]);

function hasDefaultButton(form: HTMLFormElement): boolean {
  return Array.from(
    (form.getRootNode() as ParentNode).querySelectorAll<HTMLButtonElement | HTMLInputElement>(
      "button, input[type=submit], input[type=image]",
    ),
  ).some((el) => el.form === form && (el.type === "submit" || el.type === "image"));
}

// Enter in a segment of a form with no other text field, or in a form's one
// text field beside segments, submits the form, which the browser doesn't.
const nudged = new WeakSet<Event>();
function submitOnEnter(event: KeyboardEvent): void {
  const target = event.composedPath()[0];
  if (
    event.key !== "Enter" ||
    event.defaultPrevented ||
    event.isComposing ||
    nudged.has(event) ||
    !(target instanceof HTMLInputElement) ||
    target.form === null ||
    !blocksImplicitSubmission.has(target.type)
  ) {
    return;
  }
  nudged.add(event);
  const form = target.form;
  const fields = Array.from(form.elements).filter(
    (el): el is HTMLInputElement => el instanceof HTMLInputElement && blocksImplicitSubmission.has(el.type),
  );
  if (!hasDefaultButton(form) && fields.length > 1 && fields.filter((el) => !segmentInputs.has(el)).length <= 1) {
    form.requestSubmit();
  }
}

type Edit = { readonly fields: Fields; readonly buffer: Buffer; readonly fieldsFor: string };

export type SegmentedInputOptions = {
  readonly kind: SegmentKind;
  /** The value when controlled, already in the input's ISO shape; `undefined` leaves it uncontrolled. */
  readonly value: string | null | undefined;
  readonly defaultValue: string | null | undefined;
  readonly granularity: SegmentGranularity;
  readonly hourCycle: HourCycle | undefined;
  readonly locale: string;
  readonly min: string | undefined;
  readonly max: string | undefined;
  readonly unavailable: SegmentUnavailable | undefined;
  /** How far an arrow key steps each unit; 1 when left out. */
  readonly steps?: Partial<Record<EditableType, number>> | undefined;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly name: string | undefined;
  /** The group's name; inside a `Field` with none, the field's label names it. */
  readonly label: string | undefined;
  readonly onChange: ((value: string | null, details: ChangeDetails<SegmentChangeReason>) => void) | undefined;
  /** `data-slot` of the group; each segment takes `<slot>-segment`. */
  readonly slot: string;
  readonly id: string | undefined;
  readonly className: string | undefined;
  readonly style: CSSProperties | undefined;
  readonly ref: Ref<HTMLElement> | undefined;
  /** Lays the segments out; each one is rendered through `renderSegment`. */
  readonly children?: ((segments: readonly SegmentData[]) => ReactNode) | undefined;
  readonly element: Record<string, unknown>;
};

/** What a host can do to a segmented input. */
export interface SegmentedInputApi {
  /** The value, or `null` while empty or partly filled. */
  getValue(): string | null;
  /** Sets the value. Returns false when the input can't show it, or when the change was canceled. */
  setValue(value: string | null, options?: { readonly reason?: SegmentChangeReason; readonly event?: Event }): boolean;
  /** Empties every segment. */
  clear(options?: { readonly reason?: SegmentChangeReason; readonly event?: Event }): boolean;
  /** Focuses a segment, like `"month"`, or the first one. */
  focus(type?: string): void;
  /** Whether the value is before `min`, after `max` or an unavailable date. */
  isInvalid(): boolean;
}

type Store = { value: string | null; initial: string | null; edit: Edit };

const keyOf = (value: string | null): string => String(value);
const noEdit: Edit = { fields: emptyFields(), buffer: null, fieldsFor: "" };

// The engine behind one input. It reads the latest options and a mutable
// store, so a burst of characters in one event sees its own edits.
function createEngine(host: {
  readonly options: () => SegmentedInputOptions;
  readonly store: Store;
  readonly root: () => HTMLElement | null;
  readonly hidden: () => HTMLInputElement | null;
  readonly render: () => void;
}) {
  const { store } = host;
  const format = (): Format => {
    const { kind, granularity, hourCycle, locale } = host.options();
    return { kind, granularity, hourCycle: hourCycle ?? hourCycleOf(locale), locale };
  };
  const editing = (): boolean => store.edit.fieldsFor === keyOf(store.value);
  const shownFields = (): Fields => (editing() ? store.edit.fields : fieldsOf(store.value, format()));
  const buffer = (): Buffer => (editing() ? store.edit.buffer : null);
  const segments = (): SegmentData[] => segmentsOf(format(), shownFields(), buffer());
  const editable = (): boolean => {
    const { disabled, readOnly } = host.options();
    return !disabled && !readOnly;
  };
  const segmentElements = (): { el: HTMLInputElement; type: EditableType }[] =>
    Array.from(host.root()?.querySelectorAll<HTMLInputElement>("input[data-type]") ?? []).map((el) => ({
      el,
      type: el.dataset["type"] as EditableType,
    }));
  // The segment focus moved to once the last one was done, so the separator
  // typed next, as in 12/25, doesn't skip it.
  let advancedTo: HTMLElement | null = null;

  function change(next: string | null, reason: SegmentChangeReason, event?: Event): boolean {
    const options = host.options();
    const details = createDetails<SegmentChangeReason>({ reason, event });
    options.onChange?.(next, details);
    if (details.canceled) {
      return false;
    }
    if (options.value === undefined) {
      store.value = next;
      // The form may submit before the next render, as Enter does.
      const hidden = host.hidden();
      if (hidden !== null) {
        hidden.value = next ?? "";
      }
    }
    return true;
  }

  // A segment that may take another digit holds its value back, so typing a
  // year reports 2026 once, not 2, 20 and 202 on the way.
  function edit(fields: Fields, nextBuffer: Buffer, reason: SegmentChangeReason, event?: Event): void {
    const current = store.value;
    if (nextBuffer !== null) {
      store.edit = { fields, buffer: nextBuffer, fieldsFor: keyOf(current) };
    } else {
      const next = valueOf(fields, format());
      if (next !== current) {
        change(next, reason, event);
      }
      store.edit = { fields, buffer: null, fieldsFor: keyOf(next) };
    }
    host.render();
  }

  function finish(event?: Event): void {
    if (store.edit.buffer === null) {
      return;
    }
    if (!editing()) {
      store.edit = { ...store.edit, buffer: null };
      host.render();
      return;
    }
    edit(clampDay(store.edit.fields), null, "input-change", event);
  }

  function setValue(value: string | null, reason: SegmentChangeReason, event?: Event): boolean {
    const { kind, granularity } = format();
    const next = value === null ? null : normalizeSegmentValue(value, { kind, granularity, hourCycle: 24 });
    if (value !== null && next === null) {
      return false;
    }
    const changed = next === store.value || change(next, reason, event);
    store.edit = noEdit;
    host.render();
    return changed;
  }

  function moveFocus(from: HTMLElement, offset: number): void {
    const list = segmentElements().map(({ el }) => el);
    list[list.indexOf(from as HTMLInputElement) + offset]?.focus({ preventScroll: true });
  }

  // An empty segment starts from today's date, or the start of the day.
  function startOf(type: EditableType, direction: 1 | -1, fields: Fields): number {
    const now = new Date();
    if (type === "year") {
      return now.getFullYear();
    }
    if (type === "month") {
      return now.getMonth() + 1;
    }
    const [min, max] = boundsOf(type, fields, format().hourCycle);
    if (type === "day") {
      return Math.min(now.getDate(), max);
    }
    return direction === 1 ? min : max;
  }

  function step(type: EditableType, key: string, event: Event): void {
    const fields = shownFields();
    const { hourCycle } = format();
    let next: Fields;
    if (key === "Home" || key === "End") {
      const [min, max] = boundsOf(type, fields, hourCycle);
      next = clampDay({ ...fields, [type]: key === "Home" ? min : max });
    } else {
      const direction = key === "ArrowUp" || key === "PageUp" ? 1 : -1;
      const size = key.startsWith("Page") ? pageSteps[type] : (host.options().steps?.[type] ?? 1);
      next = stepField(fields, type, direction * size, hourCycle, startOf(type, direction, fields));
    }
    edit(next, null, "step-key", event);
  }

  // Digits fill a segment, a letter picks AM or PM, and a separator moves on.
  // Once a segment is done the rest go to the next.
  function insert(type: EditableType, el: HTMLElement, text: string, event: Event): void {
    const { hourCycle, locale } = format();
    let target = el;
    let current = type;
    const advance = (): boolean => {
      const list = segmentElements();
      const following = list[list.findIndex((item) => item.el === target) + 1];
      if (following === undefined) {
        finish(event);
        return false;
      }
      following.el.focus({ preventScroll: true });
      target = following.el;
      current = following.type;
      return true;
    };
    for (const char of text) {
      const fields = shownFields();
      const typing = buffer();
      const advanced = advancedTo === target;
      advancedTo = null;
      if (/\d/u.test(char) && current !== "dayPeriod") {
        const typed = typeDigit(fields, typing, current, char, hourCycle);
        edit(typed.fields, typed.buffer, "input-change", event);
        if (typed.done && advance()) {
          advancedTo = target;
        } else if (typed.done) {
          break;
        }
      } else if (separators.test(char)) {
        if (advanced || (typing?.type !== current && fields[current] === null)) {
          continue;
        }
        finish(event);
        if (!advance()) {
          break;
        }
      } else if (/\p{L}/u.test(char)) {
        const period = typePeriod(fields, char, locale);
        if (period !== undefined && (current === "dayPeriod" || hourCycle === 12)) {
          edit(period, null, "input-change", event);
          if (current === "dayPeriod" && !advance()) {
            break;
          }
        }
      }
    }
  }

  // Backspace removes the last digit typed, then empties the segment, then
  // moves back. Delete empties it.
  function remove(type: EditableType, el: HTMLElement, backward: boolean, event: Event): void {
    const fields = shownFields();
    const typing = buffer();
    if (backward && typing?.type === type && typing.text.length > 1) {
      const text = typing.text.slice(0, -1);
      const typed = typeDigit({ ...fields, [type]: null }, null, type, text, format().hourCycle);
      edit(typed.fields, { type, text }, "input-change", event);
      return;
    }
    if (fields[type] !== null || typing?.type === type) {
      edit({ ...fields, [type]: null }, null, "input-change", event);
      return;
    }
    if (backward) {
      moveFocus(el, -1);
    }
  }

  function paste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData("text/plain").trim() ?? "";
    event.preventDefault();
    if (text === "" || !editable()) {
      return;
    }
    const { kind, granularity, locale } = format();
    const shape = { kind, granularity, hourCycle: 24 as const };
    let value = normalizeSegmentValue(text, shape);
    if (value === null && kind === "date") {
      const date = parseDateInput(text, locale);
      if (date !== undefined) {
        value = normalizeSegmentValue(isoDay(date.year, date.month, date.day), shape);
      }
    }
    if (value !== null) {
      setValue(value, "paste", event);
    }
  }

  function keydown(event: KeyboardEvent, type: EditableType, el: HTMLElement): void {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const { key } = event;
    if (key === "ArrowLeft" || key === "ArrowRight") {
      event.preventDefault();
      const rtl = getComputedStyle(el).direction === "rtl";
      moveFocus(el, (key === "ArrowRight") !== rtl ? 1 : -1);
    } else if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(key)) {
      event.preventDefault();
      if (editable()) {
        step(type, key, event);
      }
    } else if (key === "Backspace" || key === "Delete") {
      // WebKit sends no beforeinput when a segment has nothing left to delete.
      event.preventDefault();
      if (editable()) {
        remove(type, el, key === "Backspace", event);
      }
    } else if (key === "Enter") {
      // The form submits right after this key, so the digits typed so far count.
      finish(event);
    }
  }

  function beforeinput(event: InputEvent, type: EditableType, el: HTMLElement): void {
    if (event.isComposing && !event.cancelable) {
      return;
    }
    if (event.inputType === "insertLineBreak") {
      finish(event);
      return;
    }
    event.preventDefault();
    if (!editable()) {
      return;
    }
    const kind = event.inputType;
    if (kind.startsWith("insert") && kind !== "insertFromPaste" && kind !== "insertFromDrop" && event.data) {
      insert(type, el, event.data, event);
    } else if (kind.startsWith("delete")) {
      remove(type, el, kind.includes("Backward"), event);
    }
  }

  // Text the browser wrote anyway, like an input method's: its digits fill the segment.
  function adopt(type: EditableType, el: HTMLInputElement, event: Event): void {
    const shown = segments().find((segment) => segment.key === type)?.text ?? "";
    const typed = el.value;
    if (typed === shown) {
      return;
    }
    if (!editable()) {
      host.render();
      return;
    }
    // East Asian input methods commit full-width digits and letters.
    const text = typed.normalize("NFKC");
    const digits = text.replace(/\D/gu, "");
    if (type === "dayPeriod" || digits === "") {
      const letter = text.replace(/[^\p{L}]/gu, "").slice(-1);
      if (letter !== "") {
        insert(type, el, letter, event);
      } else {
        edit({ ...shownFields(), [type]: null }, null, "input-change", event);
      }
    } else {
      const added = shown !== "" && text.startsWith(shown) ? digits.slice(shown.replace(/\D/gu, "").length) : digits;
      insert(type, el, added || digits.slice(-1), event);
    }
    host.render();
  }

  // A press on the box or the text between segments goes to the nearest segment.
  function nearestSegment(event: MouseEvent): HTMLInputElement | undefined {
    const list = segmentElements();
    if (host.options().disabled || list.some(({ el }) => el.contains(event.target as Node))) {
      return undefined;
    }
    const distance = (el: HTMLElement): number => {
      const { left, right } = el.getBoundingClientRect();
      return Math.max(left - event.clientX, event.clientX - right, 0);
    };
    return list.reduce<HTMLInputElement | undefined>(
      (best, { el }) => (best === undefined || distance(el) < distance(best) ? el : best),
      undefined,
    );
  }

  function blur(event: Event): void {
    advancedTo = null;
    finish(event);
  }

  function reset(): void {
    if (host.options().value === undefined) {
      setValue(store.initial, "reset");
    }
  }

  function partial(): boolean {
    const fields = shownFields();
    const { kind, granularity, hourCycle } = format();
    return store.value === null && typesOf({ kind, granularity, hourCycle }).some((type) => fields[type] !== null);
  }

  function problem(): "rangeUnderflow" | "rangeOverflow" | "unavailable" | undefined {
    const { value } = store;
    if (value === null) {
      return undefined;
    }
    const { min, max, unavailable } = host.options();
    if (min !== undefined && compareTo(value, min) < 0) {
      return "rangeUnderflow";
    }
    if (max !== undefined && compareTo(value, max) > 0) {
      return "rangeOverflow";
    }
    return isUnavailable(value, unavailable) ? "unavailable" : undefined;
  }

  // The first segment carries this, which keeps the form from submitting.
  // A read-only input is barred from validation, like a native one.
  function validationMessage(): string {
    const { readOnly, kind, min, max } = host.options();
    if (readOnly) {
      return "";
    }
    if (partial()) {
      return kind === "time" ? "Enter a valid time." : "Enter a valid date.";
    }
    switch (problem()) {
      case "rangeUnderflow":
        return `Value must be ${min} or later.`;
      case "rangeOverflow":
        return `Value must be ${max} or earlier.`;
      case "unavailable":
        return "This date isn't available.";
      default:
        return "";
    }
  }

  const api: SegmentedInputApi = {
    getValue: () => store.value,
    setValue: (value, options) => setValue(value, options?.reason ?? "imperative", options?.event),
    clear: (options) => setValue(null, options?.reason ?? "imperative", options?.event),
    focus(type) {
      const list = segmentElements();
      (type === undefined ? list[0] : list.find((item) => item.type === type))?.el.focus();
    },
    isInvalid: () => problem() !== undefined,
  };

  return {
    api,
    store,
    segments,
    problem,
    partial,
    validationMessage,
    keydown,
    beforeinput,
    adopt,
    paste,
    blur,
    reset,
    nearestSegment,
    segmentElements,
  };
}

type Engine = ReturnType<typeof createEngine>;

type SegmentContextValue = {
  readonly render: (segment: SegmentData, props: Record<string, unknown>) => ReactElement;
};

/** Lets a host's own layout render each segment through the input it sits in. */
export const SegmentContext = createContext<SegmentContextValue | null>(null);

/** The group of segments with its hidden input, and the api a controller holds. */
export function useSegmentedInput(options: SegmentedInputOptions): {
  readonly api: SegmentedInputApi;
  readonly element: ReactElement;
} {
  const field = useContext(FieldContext);
  const fieldName = useContext(FieldNameContext);
  const name = options.name ?? fieldName;
  const [, rerender] = useReducer((tick: number) => tick + 1, 0);
  const latest = useRef(options);
  latest.current = options;
  const root = useRef<HTMLElement | null>(null);
  const hidden = useRef<HTMLInputElement | null>(null);
  const shape = { kind: options.kind, granularity: options.granularity, hourCycle: 24 as const };
  const normalize = (value: string | null | undefined): string | null =>
    value === undefined || value === null ? null : normalizeSegmentValue(value, shape);
  const engineRef = useRef<Engine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = createEngine({
      options: () => latest.current,
      store: {
        value: normalize(options.value === undefined ? options.defaultValue : options.value),
        initial: normalize(options.defaultValue),
        edit: noEdit,
      },
      root: () => root.current,
      hidden: () => hidden.current,
      render: rerender,
    });
  }
  const engine = engineRef.current;
  const { store } = engine;
  if (options.value !== undefined) {
    store.value = normalize(options.value);
  }
  if (options.defaultValue !== undefined) {
    store.initial = normalize(options.defaultValue);
  }

  const { disabled, readOnly, required, slot } = options;
  const segments = engine.segments();
  const invalid = engine.problem() !== undefined;
  const flags = {
    "data-disabled": disabled ? "" : undefined,
    "data-readonly": readOnly ? "" : undefined,
    "data-required": required ? "" : undefined,
    "data-invalid": invalid ? "" : undefined,
  };
  const firstEditable = segments.find((segment) => segment.editable)?.key;
  // The field's label points at the first segment, so a press on it lands there.
  const firstId = field !== null && options.id === undefined ? field.api.controlId() : undefined;

  const renderSegment = (segment: SegmentData, props: Record<string, unknown> = {}): ReactElement => {
    if (!segment.editable) {
      const { children, ...rest } = props as { children?: ReactNode };
      return createElement(
        "span",
        { key: segment.key, ...rest, "aria-hidden": "true", "data-slot": `${slot}-literal`, ...flags },
        children ?? segment.text,
      );
    }
    const type = segment.type as EditableType;
    return createElement("input", {
      key: segment.key,
      ...props,
      id: segment.key === firstEditable ? firstId : undefined,
      type: "text",
      role: "spinbutton",
      inputMode: type === "dayPeriod" ? "text" : "numeric",
      "aria-label": segment.label,
      "aria-valuenow": segment.value === null ? undefined : segment.value,
      "aria-valuemin": segment.min,
      "aria-valuemax": segment.max,
      "aria-valuetext": segment.empty ? "Empty" : segment.text,
      "aria-invalid": invalid ? "true" : undefined,
      placeholder: segment.placeholder,
      size: type === "year" ? 4 : 2,
      defaultValue: segment.text,
      autoComplete: "off",
      autoCorrect: "off",
      autoCapitalize: "off",
      spellCheck: false,
      required,
      disabled,
      readOnly,
      "data-slot": `${slot}-segment`,
      "data-type": type,
      "data-empty": segment.empty ? "" : undefined,
      ...flags,
      onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) =>
        engine.keydown(event.nativeEvent, type, event.currentTarget),
      onPaste: (event: { nativeEvent: ClipboardEvent }) => engine.paste(event.nativeEvent),
      onBlur: (event: { nativeEvent: Event }) => engine.blur(event.nativeEvent),
    });
  };

  // The text is written here rather than by React, so neither fights the caret
  // or an input method. React relays neither the native beforeinput nor composition.
  useLayoutEffect(() => {
    const cleanups: (() => void)[] = [];
    const message = engine.validationMessage();
    engine.segmentElements().forEach(({ el, type }, index) => {
      const text = segments.find((segment) => segment.key === type)?.text ?? "";
      if (el.value !== text) {
        el.value = text;
      }
      el.setCustomValidity(index === 0 ? message : "");
      segmentInputs.add(el);
      let frame = 0;
      const select = (): void => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (el.matches(":focus")) {
            el.select();
          }
        });
      };
      if (el.matches(":focus")) {
        select();
      }
      const onBeforeInput = (event: InputEvent): void => {
        if (!event.defaultPrevented) {
          engine.beforeinput(event, type, el);
        }
      };
      const onInput = (event: Event): void => {
        if (!(event as InputEvent).isComposing) {
          engine.adopt(type, el, event);
        }
      };
      el.addEventListener("beforeinput", onBeforeInput);
      el.addEventListener("input", onInput);
      // Browsers differ on whether an `input` follows the end of a composition.
      el.addEventListener("compositionend", onInput);
      el.addEventListener("focus", select);
      cleanups.push(() => {
        cancelAnimationFrame(frame);
        el.removeEventListener("beforeinput", onBeforeInput);
        el.removeEventListener("input", onInput);
        el.removeEventListener("compositionend", onInput);
        el.removeEventListener("focus", select);
      });
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  });

  useEffect(() => {
    const onReset = (event: Event): void => {
      const form = engine.segmentElements()[0]?.el.form ?? hidden.current?.form;
      if (form !== null && form !== undefined && event.target === form) {
        engine.reset();
      }
    };
    document.addEventListener("keydown", submitOnEnter);
    document.addEventListener("reset", onReset, true);
    return () => {
      document.removeEventListener("keydown", submitOnEnter);
      document.removeEventListener("reset", onReset, true);
    };
  }, [engine]);

  const setRoot = (node: HTMLElement | null): void => {
    root.current = node;
    const { ref } = latest.current;
    if (typeof ref === "function") {
      ref(node);
    } else if (ref !== null && ref !== undefined) {
      (ref as { current: HTMLElement | null }).current = node;
    }
  };

  const named =
    options.label !== undefined || field === null
      ? { "aria-label": options.label ?? (options.kind === "time" ? "Time" : "Date") }
      : { "aria-labelledby": field.api.labelId() };
  const describedBy = field?.api.describedBy();
  const element = createElement(
    SegmentContext.Provider,
    { value: { render: renderSegment } },
    createElement(
      "div",
      {
        role: "group",
        ...named,
        "aria-describedby": describedBy === "" ? undefined : describedBy,
        "aria-disabled": disabled ? "true" : undefined,
        "data-slot": slot,
        "data-state": store.value === null ? "empty" : "filled",
        "data-empty": store.value === null && !engine.partial() ? "" : undefined,
        ...flags,
        id: options.id,
        className: options.className,
        style: options.style,
        ...options.element,
        ref: setRoot,
        // Keeps focus in the field until the click below picks a segment.
        onMouseDown: (event: { nativeEvent: MouseEvent; preventDefault: () => void }) => {
          if (engine.nearestSegment(event.nativeEvent) !== undefined) {
            event.preventDefault();
          }
        },
        onClick: (event: { nativeEvent: MouseEvent }) =>
          engine.nearestSegment(event.nativeEvent)?.focus({ preventScroll: true }),
      },
      options.children === undefined ? segments.map((segment) => renderSegment(segment)) : options.children(segments),
      name === undefined
        ? null
        : createElement("input", {
            type: "hidden",
            name,
            value: store.value ?? "",
            disabled,
            ref: hidden,
          }),
    ),
  );
  return { api: engine.api, element };
}

