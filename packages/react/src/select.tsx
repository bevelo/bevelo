/**
 * @stable
 */
import { createElement, Fragment, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import {
  resolvePlacement,
  selectPrimitive,
} from "@ui-kit/core";
import type {
  IndexedOption,
  ListboxOption,
  OptionSection,
  Placement,
  PopupPlacementProps,
  PrimitiveSelectApi,
  PrimitiveSelectOptions,
  PrimitiveSelectState,
  PrimitiveSelectValueChange,
} from "@ui-kit/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for Select: the primitive owns the trigger's state, the
// panel's transitions, the option model, ids, attributes, anchored positioning,
// dismissal, disabled close arbitration, and focus orchestration; React owns
// elements and the portal container.

/** The root's part state, as a render function sees it. */
export interface SelectPartState {
  readonly open: boolean;
  readonly requestedOpen: boolean;
  readonly value: string | readonly string[] | null | undefined;
  readonly values: readonly string[];
  readonly activeValue: string | undefined;
  readonly activeIndex: number | undefined;
  readonly query: string;
  readonly text: string;
  readonly focusToken: number;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly multiple: boolean;
}

/** The imperative surface: the primitive's api plus focus, which needs the trigger. */
export type SelectApi = PrimitiveSelectApi & { focus(): void };

export type SelectProps = PopupPlacementProps & {
  value?: string | readonly string[] | null | undefined;
  defaultValue?: string | readonly string[] | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  invalid?: boolean | undefined;
  label?: string | undefined;
  options?: readonly ListboxOption[] | undefined;
  placeholder?: string | undefined;
  clearable?: boolean | undefined;
  searchable?: boolean | undefined;
  selectAll?: boolean | undefined;
  status?: string | undefined;
  indicator?: boolean | undefined;
  valueIcon?: boolean | undefined;
  /** Form field name: every selected value submits under it. */
  name?: string | undefined;
  /** Id of a form elsewhere on the page that this select belongs to. */
  form?: string | undefined;
  /** Marks the trigger as required for assistive technology. */
  required?: boolean | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Distance kept between the arrow and the panel's corners when clamped. */
  arrowPadding?: number | undefined;
  /** The arrow element, positioned along the panel's anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /**
   * The element the panel portals into. Defaults to the document body; supply
   * one to render inside a shadow root, an iframe or a stacking context.
   */
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined) | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onChange?: PrimitiveSelectValueChange | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: PrimitiveSelectValueChange | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onClear?: (() => void) | undefined;
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<SelectPartState>, SelectPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`focus`, `open`, `select`, ...) while mounted. */
  controller?: Controller<SelectApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type Handle = HeadlessHandle<PrimitiveSelectOptions, PrimitiveSelectState, PrimitiveSelectApi>;

/** Where the panel sits before the engine writes a transform. */
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;

const noop = (): void => {};

/** The options a host that passed none gets: one identity, not a new array. */
const EMPTY_OPTIONS: readonly ListboxOption[] = [];

interface CarrierProps {
  readonly handle: Handle;
  readonly index: number;
}

/** One hidden form input per selected value; a component keeps its hook order. */
function SelectCarrier(props: CarrierProps): ReactNode {
  return usePart(props.handle as never, "carrier", {}, undefined, { index: props.index });
}

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
}

/** One option row; a component so its part hooks run in a fixed order. */
function SelectOptionRow(props: RowProps): ReactNode {
  const { handle, entry } = props;
  const option = entry.option;
  const icon = usePart(
    handle as never,
    "icon",
    option.icon === undefined ? {} : { children: descriptionNodes([option.icon]) },
    undefined,
    { index: entry.index, scope: "item" },
  );
  const label = usePart(
    handle as never,
    "label",
    { children: option.label },
    undefined,
    { index: entry.index, scope: "item" },
  );
  const indicator = usePart(
    handle as never,
    "indicator",
    { children: "\u2713" },
    undefined,
    { index: entry.index, scope: "item" },
  );
  return usePart(
    handle as never,
    "option",
    { children: createElement(Fragment, null, icon, label, indicator) },
    undefined,
    { index: entry.index },
  );
}

interface SectionProps {
  readonly handle: Handle;
  readonly section: OptionSection;
  readonly index: number;
}

/** A labelled group of rows. */
function SelectSection(props: SectionProps): ReactNode {
  const { handle, section, index } = props;
  const label = usePart(
    handle as never,
    "label",
    { children: section.group },
    undefined,
    { index, scope: "group" },
  );
  return usePart(
    handle as never,
    "group",
    {
      children: createElement(
        Fragment,
        null,
        label,
        section.options.map((entry) =>
          createElement(SelectOptionRow, { key: entry.option.value, handle, entry }),
        ),
      ),
    },
    undefined,
    { index },
  );
}

export function Select(props: SelectProps): ReactNode {
  const {
    value,
    defaultValue,
    multiple = false,
    disabled = false,
    readOnly = false,
    invalid = false,
    label = "",
    options = EMPTY_OPTIONS,
    placeholder = "Select",
    clearable = false,
    searchable = false,
    selectAll = false,
    status,
    indicator = false,
    valueIcon = false,
    name,
    form,
    required = false,
    placement: placementProp,
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    arrow,
    arrowPadding,
    container,
    open,
    defaultOpen,
    onChange,
    onValueChange,
    onOpenChange,
    onClear,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const resolved = resolvePlacement({
    placement: placementProp,
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    defaultPlacement: "bottom",
    defaultOffset: 8,
  });
  const placement = resolved.placement;
  const offset = resolved.offset ?? 8;

  const handle = usePrimitive(selectPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    multiple,
    disabled,
    readOnly,
    invalid,
    label,
    options,
    placeholder,
    clearable,
    searchable,
    selectAll,
    ...(status === undefined ? {} : { status }),
    indicator,
    valueIcon,
    ...(name === undefined ? {} : { name }),
    ...(form === undefined ? {} : { form }),
    required,
    placement,
    offset,
    ...(alignOffset === undefined ? {} : { alignOffset }),
    ...(resolved.padding === undefined ? {} : { padding: resolved.padding }),
    ...(resolved.boundary === undefined ? {} : { boundary: resolved.boundary }),
    ...(arrow === undefined ? {} : { arrow }),
    ...(arrowPadding === undefined ? {} : { arrowPadding }),
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(onClear === undefined ? {} : { onClear }),
    ...(id === undefined ? {} : { id }),
  });

  const api = handle.api;
  const state = handle.state as unknown as SelectPartState;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const controllerApi = useMemo<SelectApi>(
    () => ({ ...api, focus: () => triggerRef.current?.focus() }),
    [api],
  );
  useControllerAttach(controller, controllerApi);

  const selected = state.values;
  const selectedOption =
    selected.length === 1 ? options.find((option) => option.value === selected[0]) : undefined;
  const sections = api.sections() as readonly OptionSection[];

  // Every part is read unconditionally: a `when`-gated part renders null.
  const valueText = usePart(handle as never, "value", { children: state.text });
  const valueIconPart = usePart(
    handle as never,
    "icon",
    selectedOption?.icon === undefined
      ? {}
      : { children: descriptionNodes([selectedOption.icon]) },
    undefined,
    { scope: "value" },
  );
  const clearButton = usePart(handle as never, "clear", { children: "\u00d7" });
  const triggerButton = usePart(
    handle as never,
    "button",
    {
      ref: (node: HTMLButtonElement | null) => {
        triggerRef.current = node;
      },
      children: createElement(Fragment, null, valueIconPart, valueText),
    },
    undefined,
  );
  // The clear control is a sibling of the trigger, not a child: a button may
  // not contain another button. The group is the positioned box the clear
  // button's absolute inset resolves against, so it stays at the trigger's end.
  const trigger = createElement(
    "div",
    { "data-slot": "select-trigger-group" },
    triggerButton,
    clearButton,
  );

  const search = usePart(
    handle as never,
    "input",
    {
      // A controlled field with no onChange warns in React; the primitive's own
      // `input` listener does the work and still sees the DOM event first.
      onChange: noop,
    },
    undefined,
  );

  const selectAllRow = usePart(handle as never, "all", { children: "Select all" });

  const carriers = selected.map((value, index) => (
    <SelectCarrier key={"carrier:" + value + ":" + String(index)} handle={handle} index={index} />
  ));

  const rows = sections.map((section, index) =>
    section.group === undefined
      ? section.options.map((entry) =>
          createElement(SelectOptionRow, { key: entry.option.value, handle, entry }),
        )
      : createElement(SelectSection, { key: `section:${index}`, handle, section, index }),
  );

  const listbox = usePart(handle as never, "listbox", {
    children: createElement(Fragment, null, selectAllRow, rows),
  });

  const statusRegion = usePart(handle as never, "status", {
    children: status,
  });

  const containerElement =
    typeof container === "function" ? container() : container;

  const content = usePart(
    handle as never,
    "content",
    {
      style: PANEL_STYLE,
      children: createElement(Fragment, null, search, listbox, statusRegion),
    },
    undefined,
    { portal: true, portalTarget: containerElement },
  );

  return createElement(
    PortalTargetProvider,
    { container: containerElement },
    usePart<SelectPartState>(
      handle as never,
      "root",
      {
        ...element,
        className,
        style,
        ref,
        children: createElement(Fragment, null, trigger, content, carriers),
      },
      render,
    ),
  );
}

Select.displayName = "select";

/** A controller for a `Select`: its api, once the trigger is mounted. */
export function createSelectController(): Controller<SelectApi> {
  return createController<SelectApi>();
}

export {
  SelectRoot,
  SelectOption,
  SelectIcon,
  SelectLabel,
  SelectIndicator,
  SelectAll,
  SelectInput,
  SelectStatus,
  SelectListbox,
  SelectButton,
  SelectValue,
  SelectGroup,
  SelectContent,
  SelectClear,
} from "./select-parts";
export type { SelectRootProps } from "./select-parts";
