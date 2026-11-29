/**
 * @stable
 *
 * The date picker on the headless path: the primitive owns the date, the raw
 * text, the open/close contract, the visible month, the bounds, the presets and
 * every attribute; React owns the elements, the inline calendar instance in the
 * panel, and the one DOM fact the kernel cannot hold — where focus goes after a
 * close.
 *
 * The panel is the real `Calendar` component, not a second grid: `datePickerPrimitive`
 * reports `visibleMonth()`, the value and `calendarDisabled()`, and a chosen day
 * calls `api.choose()`, which writes the value and closes the panel. That keeps
 * one keyboard contract, one roving tabindex and one definition of a blocked day.
 *
 * Focus returns to the control that opened the panel: `api.openedFrom()` records
 * whether the field's keys or the disclosure button started it, so an Escape or a
 * button press puts focus back where the gesture began, and choosing a day (or a
 * preset) continues in the field, where the value now lives.
 *
 * Markup is the view-based component's: the field, the optional clear button, the
 * trigger, the hint, the inline `role="dialog"` panel (nav, calendar host,
 * presets, `[data-slot="panel-content"]`) and the hidden form carrier, in that
 * order. Only the select-type options are component content and are placed here;
 * every attribute comes from the primitive.
 */
import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import {
  datePickerPrimitive,
  positionElement,
  resolvePlacement,
  type DatePickerPartState,
  type Placement,
  type PopupPlacementProps,
  type PositionBinding,
  type PositionElementOptions,
  type PrimitiveDatePickerApi,
} from "@ui-kit/core";
import type { CivilDate } from "@ui-kit/date";
import { Calendar } from "./calendar";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

/** One quick choice in the panel, like "Last 7 days". This is the shape the
 * props take, not a new module export: the view-based wrapper's preset type was
 * private too, and the public-exports gate compares subpaths to the root. */
interface DatePickerPresetItem {
  readonly label: string;
  readonly value: CivilDate;
}

/** The kernel api plus the methods that need the elements React owns. */
export interface DatePickerApi extends PrimitiveDatePickerApi {
  /** Focuses the field. */
  focus(): void;
}

export type DatePickerProps = PopupPlacementProps & {
  /** Controlled date. When left out, the picker keeps its own copy. */
  value?: CivilDate;
  /** Starting date when uncontrolled. */
  defaultValue?: CivilDate;
  /** Earliest selectable day. */
  min?: CivilDate;
  /** Latest selectable day. */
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
  /** Preferred side of the panel; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement;
  /** Gap between the field and the panel, in pixels. `sideOffset` is the same number. */
  offset?: number;
  /**
   * Distance kept between the arrow and the panel's corners when the arrow
   * would otherwise point outside the panel.
   */
  arrowPadding?: number;
  /**
   * The element the panel portals into. Defaults to the document body; supply
   * one to render inside a shadow root, an iframe or a stacking context.
   */
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined);
  /** The arrow element, positioned along the panel's anchor-facing edge. */
  arrow?: () => HTMLElement | undefined;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Host markup for the panel's content slot (the view's `panelSlot`). */
  children?: ReactNode;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<DatePickerPartState>, DatePickerPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`focus`, `open`, `choose`, ...) while mounted. */
  controller?: Controller<DatePickerApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type LooseHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/**
 * The empty preset list. One shared array, not a fresh `[]` per render: the kernel
 * compares options by identity, and a new array would look like a change and
 * notify on every render.
 */
const NO_PRESETS: readonly DatePickerPresetItem[] = [];

/** A ref callback that only keeps an element of the expected kind. */
function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

interface PresetRowProps {
  readonly handle: LooseHandle;
  readonly index: number;
  readonly label: string;
  /** Runs after the primitive's click, so the panel's close has happened. */
  readonly onChosen: () => void;
}

/** One preset button. Its own component so a host changing the list keeps the
 * parent's hook count still. */
function DatePickerPresetRow(props: PresetRowProps): ReactNode {
  const { handle, index, label, onChosen } = props;
  return usePart(
    handle,
    "preset",
    { children: label, onClick: onChosen },
    undefined,
    { index },
  );
}

export function DatePicker(props: DatePickerProps): ReactElement {
  const {
    value,
    defaultValue,
    min,
    max,
    disabled = false,
    readOnly = false,
    name = "",
    required = false,
    label = "Date",
    locale = "en-US",
    weekStartsOn = 0,
    today,
    isDateDisabled,
    hint = "",
    clearable = false,
    presets = NO_PRESETS,
    onChange,
    onValueChange,
    open,
    defaultOpen = false,
    onOpenChange,
    placement: placementProp,
    offset: offsetProp,
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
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

  // The panel floats against the field. The binding below writes the transform
  // once the panel mounts; the stylesheet only supplies its appearance and the
  // axis it grows along, never a fixed inset.
  const resolved = resolvePlacement({
    placement: placementProp,
    side,
    align,
    offset: offsetProp,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    defaultPlacement: "bottom-start",
    defaultOffset: 4,
  });
  const containerElement =
    typeof container === "function" ? container() : container;

  const handle = usePrimitive(datePickerPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(today === undefined ? {} : { today }),
    ...(isDateDisabled === undefined ? {} : { isDateDisabled }),
    ...(open === undefined ? {} : { open }),
    disabled,
    readOnly,
    name,
    required,
    label,
    locale,
    weekStartsOn,
    hint,
    clearable,
    presets,
    defaultOpen,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
  });

  const kernel = handle.api;
  const state = handle.state as unknown as DatePickerPartState;
  const panelOpen = state.open;

  const field = useRef<HTMLInputElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const panelNode = useRef<HTMLElement | null>(null);
  const panelRef = useCallback((node: HTMLElement | null) => {
    panelNode.current = node;
  }, []);
  const binding = useRef<PositionBinding | null>(null);

  useIsomorphicLayoutEffect(() => {
    const panel = panelNode.current;
    const anchor = field.current ?? trigger.current;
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
    panelOpen,
    resolved.placement,
    resolved.offset,
    alignOffset,
    resolved.padding,
    resolved.boundary,
    arrow,
    arrowPadding,
  ]);

  /** Focuses whichever control opened the panel. The view-based component returned
   * focus on every close request, including one the host ignored by keeping
   * `open` true, so this does not look at the current open state. */
  const focusOpener = useCallback(() => {
    if (kernel.openedFrom() === "button") {
      trigger.current?.focus();
    } else {
      field.current?.focus();
    }
  }, [kernel]);

  /** The trigger's case: focus comes back only when the press closed the panel. */
  const settleFocus = useCallback(() => {
    if (!kernel.isOpen()) {
      focusOpener();
    }
  }, [kernel, focusOpener]);

  /** A chosen day closes the panel and continues in the field. */
  const choose = useCallback(
    (date: CivilDate) => {
      kernel.choose(date);
      field.current?.focus();
    },
    [kernel],
  );

  const focusField = useCallback(() => {
    field.current?.focus();
  }, []);

  // The controller api: the kernel's, plus focus, and a close that returns to
  // the field the way the api always did.
  const controllerApi = useMemo<DatePickerApi>(
    () => ({
      value: () => kernel.value(),
      text: () => kernel.text(),
      setText: (next) => kernel.setText(next),
      commitField: () => kernel.commitField(),
      visibleMonth: () => kernel.visibleMonth(),
      isOpen: () => kernel.isOpen(),
      open: () => kernel.open(),
      close: () => {
        kernel.close();
        field.current?.focus();
      },
      toggleFromButton: () => kernel.toggleFromButton(),
      fieldKey: (key) => kernel.fieldKey(key),
      openedFrom: () => kernel.openedFrom(),
      choose: (date) => kernel.choose(date),
      choosePreset: (index) => kernel.choosePreset(index),
      clearDate: () => kernel.clearDate(),
      stepMonth: (delta) => kernel.stepMonth(delta),
      calendarDisabled: (date) => kernel.calendarDisabled(date),
      calendarLabel: () => kernel.calendarLabel(),
      hintId: () => kernel.hintId(),
      isInvalid: () => kernel.isInvalid(),
      focus: () => field.current?.focus(),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  // The field, the clear button, the trigger and the hint, in the view's order.
  const fieldNode = usePart<DatePickerPartState>(handle as never, "input", {
    id,
    ref: elementRef(field, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });
  const clearIcon = usePart(handle as never, "clear-icon", { children: "\u00d7" });
  const clear = usePart(handle as never, "clear", {
    children: clearIcon,
    onClick: focusField,
  });
  const triggerIcon = usePart(handle as never, "trigger-icon", { children: "\u25be" });
  const triggerNode = usePart(handle as never, "trigger", {
    ref: elementRef(trigger, (node): node is HTMLButtonElement => node instanceof HTMLButtonElement),
    onClick: settleFocus,
    children: triggerIcon,
  });
  const hintNode = usePart(handle as never, "hint", { children: hint });

  // The inline panel. Its parts are all gated on `open`, so they render null while
  // closed even though the calls are unconditional.
  const previous = usePart(handle as never, "previous", {
    children: createElement("span", { "aria-hidden": "true" }, "\u2039"),
  });
  const next = usePart(handle as never, "next", {
    children: createElement("span", { "aria-hidden": "true" }, "\u203a"),
  });
  const nav = usePart(handle as never, "panel-nav", {
    children: createElement(Fragment, null, previous, next),
  });
  const selectedValue = kernel.value();
  const calendar = panelOpen
    ? createElement(Calendar, {
      month: kernel.visibleMonth(),
      weekStartsOn,
      locale,
      label: kernel.calendarLabel(),
      isDateDisabled: (date: CivilDate) => kernel.calendarDisabled(date),
      onSelect: choose,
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
      onChosen: focusField,
    }),
  );
  const panelContent = usePart(handle as never, "panel-content", { children });
  const panel = usePart(
    handle as never,
    "panel",
    {
      ref: panelRef,
      // The binding writes a viewport transform, so the panel is fixed. Its
      // appearance stays the stylesheet's; this only takes the inline anchoring
      // away from it.
      style: { position: "fixed", left: 0, top: 0 },
      children: createElement(Fragment, null, nav, calendarHost, ...presetRows, panelContent),
    },
    undefined,
    {
      ...(containerElement === undefined ? {} : { portal: true }),
      portalTarget: containerElement,
    },
  );
  const carrier = usePart(handle as never, "carrier", {});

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
        ref,
        onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
          // The primitive ran first and called preventDefault when it closed the
          // panel; only then does focus have somewhere to return to.
          if (event.key === "Escape" && event.defaultPrevented) {
            focusOpener();
          }
        },
        children: createElement(
          Fragment,
          null,
          fieldNode,
          clear,
          triggerNode,
          hintNode,
          panel,
          carrier,
        ),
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

export { DatePickerRoot, DatePickerPreset, DatePickerClear, DatePickerHint } from "./date-picker-parts";
export type { DatePickerRootProps } from "./date-picker-parts";
