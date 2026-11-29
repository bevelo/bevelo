// The Solid adapter for the date-picker primitive.
//
// The primitive owns the date, the raw text, the open/close contract, the visible
// month, the bounds, the presets and every attribute; Solid owns the elements, the
// inline calendar in the panel and the focus return a DOM-free kernel cannot do.
//
// The panel mounts the real `Calendar` component — `Show` keeps it mounted only
// while the panel is open, so its roving tabindex and keyboard contract are the
// same ones a standalone calendar has. A chosen day calls `api.choose()`, which
// writes the value and closes the panel; focus then continues in the field.
//
// Escape and the trigger return focus to the control that opened the panel: the
// wrapper's own handler is merged after the primitive's, and the primitive's
// `preventDefault` is what says the key closed an open panel.
//
// @stable — follows semver.

import { Index, Show, createMemo, splitProps } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { datePickerPrimitive } from "@ui-kit/core";
import type {
  DatePickerPartState,
  PrimitiveDatePickerOptions,
} from "@ui-kit/core";
import { Calendar } from "./calendar";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** One quick choice in the panel, like "Last 7 days". */
interface DatePickerPresetItem {
  readonly label: string;
  readonly value: CivilDate;
}

/**
 * A civil date. `@ui-kit/date` is not a Solid dependency, so the wrapper names
 * the shape structurally; a host's `CivilDate` from that package is the same type.
 */
interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export type DatePickerProps = {
  value?: CivilDate;
  defaultValue?: CivilDate;
  min?: CivilDate;
  max?: CivilDate;
  disabled?: boolean;
  /** Keeps the field focusable and the panel openable, but refuses a change. */
  readOnly?: boolean;
  /** Form field name: a named picker renders a hidden ISO carrier. */
  name?: string;
  /** Marks the carrier for the browser's own validation. */
  required?: boolean;
  /** Accessible name of the field and the panel. */
  label?: string;
  /** BCP 47 tag for parsing and for the calendar's weekday names. */
  locale?: string;
  /** First column of the calendar grid. */
  weekStartsOn?: number;
  /** What the calendar marks as today; never read from the clock. */
  today?: CivilDate;
  /** Called for every calendar day so a host can block dates (bounds always apply). */
  isDateDisabled?: (date: CivilDate) => boolean;
  /** A format hint under the field, referenced by its `aria-describedby`. */
  hint?: string;
  /** Renders the clear button beside the field. */
  clearable?: boolean;
  /** Buttons at the bottom of the panel that select a value they hold. */
  presets?: readonly DatePickerPresetItem[];
  onChange?: (date: CivilDate | undefined) => void;
  /** Older name for `onChange`; one call per change either way. */
  onValueChange?: (date: CivilDate | undefined) => void;
  /** Controlled panel state; leave out for the picker to own it. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Host markup for the panel's content slot (the view's `panelSlot`). */
  children?: JSX.Element;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<DatePickerPartState>;
  /** The root element. */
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
  "name",
  "required",
  "label",
  "locale",
  "weekStartsOn",
  "today",
  "isDateDisabled",
  "hint",
  "clearable",
  "presets",
  "onChange",
  "onValueChange",
  "open",
  "defaultOpen",
  "onOpenChange",
  "id",
  "children",
  "render",
  "ref",
] as const;

type LooseHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One shared empty list: the kernel compares options by identity, so a fresh
 * `[]` per read would look like a change. */
const NO_PRESETS: readonly DatePickerPresetItem[] = [];

/** A reactive text node: Solid re-runs the read, unlike a plain function child. */
function reactiveText(read: () => string): JSX.Element {
  return <>{((): JSX.Element => read()) as unknown as JSX.Element}</>;
}

/** One preset button, addressed by its position in the list. */
function DatePickerPresetRow(props: {
  readonly handle: LooseHandle;
  readonly index: number;
  readonly preset: Accessor<DatePickerPresetItem>;
  readonly onChosen: () => void;
}): JSX.Element {
  const content = (): JSX.Element => reactiveText(() => props.preset().label);
  return usePart(
    props.handle,
    "preset",
    () => ({ children: content, onClick: props.onChosen }),
    undefined,
    { index: props.index },
  );
}

export function DatePicker(props: DatePickerProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const options = (): Partial<PrimitiveDatePickerOptions> => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    ...(local.min === undefined ? {} : { min: local.min }),
    ...(local.max === undefined ? {} : { max: local.max }),
    ...(local.today === undefined ? {} : { today: local.today }),
    ...(local.isDateDisabled === undefined ? {} : { isDateDisabled: local.isDateDisabled }),
    ...(local.open === undefined ? {} : { open: local.open }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    name: local.name ?? "",
    required: local.required === true,
    label: local.label ?? "Date",
    locale: local.locale ?? "en-US",
    weekStartsOn: local.weekStartsOn ?? 0,
    hint: local.hint ?? "",
    clearable: local.clearable === true,
    presets: local.presets ?? NO_PRESETS,
    defaultOpen: local.defaultOpen === true,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.onOpenChange === undefined ? {} : { onOpenChange: local.onOpenChange }),
  });

  const handle = usePrimitive(datePickerPrimitive, options);
  const api = handle.api;
  const state = (): DatePickerPartState => handle.state() as unknown as DatePickerPartState;

  let field: HTMLInputElement | undefined;
  let trigger: HTMLButtonElement | undefined;

  const hostRef = local.ref as
    | ((node: HTMLElement | null) => void)
    | { current: HTMLElement | null }
    | null
    | undefined;
  const setRoot = (node: HTMLElement | null): void => {
    if (typeof hostRef === "function") {
      hostRef(node);
    } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
      hostRef.current = node;
    }
  };

  /** Focuses whichever control opened the panel, as the view-based component did
   * on every close request — even one the host ignored by keeping `open` true. */
  const focusOpener = (): void => {
    if (api.openedFrom() === "button") {
      trigger?.focus();
    } else {
      field?.focus();
    }
  };

  /** The trigger's case: focus comes back only when the press closed the panel. */
  const settleFocus = (): void => {
    if (!api.isOpen()) {
      focusOpener();
    }
  };

  /** A chosen day closes the panel and continues in the field. */
  const choose = (date: CivilDate): void => {
    api.choose(date);
    field?.focus();
  };

  const focusField = (): void => {
    field?.focus();
  };

  // The field, the clear button, the trigger and the hint, in the view's order.
  const fieldNode = usePart<DatePickerPartState>(handle, "input", () => ({
    id: local.id,
    ref: (node: HTMLInputElement | null) => {
      field = node ?? undefined;
    },
  }));
  const clearIcon = usePart(handle, "clear-icon", () => ({ children: "\u00d7" }));
  const clear = usePart(handle, "clear", () => ({ children: clearIcon, onClick: focusField }));
  const triggerIcon = usePart(handle, "trigger-icon", () => ({ children: "\u25be" }));
  const triggerNode = usePart(handle, "trigger", () => ({
    ref: (node: HTMLButtonElement | null) => {
      trigger = node ?? undefined;
    },
    onClick: settleFocus,
    children: triggerIcon,
  }));
  const hintText = (): JSX.Element => reactiveText(() => local.hint ?? "");
  const hintNode = usePart(handle, "hint", () => ({ children: hintText }));

  // The inline panel. Every part is `when`-gated on `open` in the primitive, so
  // reading them unconditionally renders nothing while closed.
  const previous = usePart(handle, "previous", () => ({
    children: <span aria-hidden="true">{"\u2039"}</span>,
  }));
  const next = usePart(handle, "next", () => ({
    children: <span aria-hidden="true">{"\u203a"}</span>,
  }));
  const nav = usePart(handle, "panel-nav", () => ({ children: [previous, next] }));

  // The panel's month and value are read through memos that track the instance's
  // revision: a Solid component body runs once, so a bare `api.visibleMonth()`
  // would freeze the month the panel opened on.
  const visibleMonth = createMemo(() => {
    handle.revision();
    return api.visibleMonth();
  });
  const selectedDate = createMemo(() => {
    handle.revision();
    return api.value();
  });

  const calendar = (
    <Show when={state().open}>
      <Calendar
        month={visibleMonth()}
        selected={selectedDate()}
        today={local.today}
        weekStartsOn={local.weekStartsOn ?? 0}
        locale={local.locale ?? "en-US"}
        label={api.calendarLabel()}
        isDateDisabled={(date: CivilDate) => api.calendarDisabled(date)}
        onSelect={choose}
      />
    </Show>
  );
  const calendarHost = usePart(handle, "calendar-host", () => ({ children: calendar }));

  const presetContent = (): JSX.Element => (
    <Index each={local.presets ?? NO_PRESETS}>
      {(preset, index) => (
        <DatePickerPresetRow
          handle={handle as unknown as LooseHandle}
          index={index}
          preset={preset}
          onChosen={focusField}
        />
      )}
    </Index>
  );
  const panelContent = usePart(handle, "panel-content", () => ({ children: local.children }));
  const panel = usePart(handle, "panel", () => ({
    children: [nav, calendarHost, presetContent(), panelContent],
  }));
  const carrier = usePart(handle, "carrier", () => ({}));

  return usePart<DatePickerPartState>(
    handle,
    "root",
    () => ({
      ...element,
      ref: setRoot,
      onKeyDown: (event: KeyboardEvent) => {
        // The primitive ran first and called preventDefault when it closed the
        // panel; only then does focus have somewhere to return to.
        if (event.key === "Escape" && event.defaultPrevented) {
          focusOpener();
        }
      },
      children: [fieldNode, clear, triggerNode, hintNode, panel, carrier],
    }),
    local.render,
  );
}
