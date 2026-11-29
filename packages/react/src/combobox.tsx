/**
 * @stable
 */
import { createElement, Fragment, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import {
  resolvePlacement,
  comboboxPrimitive,
} from "@ui-kit/core";
import type {
  ChangeDetails,
  IndexedOption,
  ListboxOption,
  OptionSection,
  Placement,
  PopupPlacementProps,
  PrimitiveComboboxApi,
  PrimitiveComboboxOptions,
  PrimitiveComboboxState,
  PrimitiveComboboxValueChange,
} from "@ui-kit/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for Combobox: the primitive owns the query, the selection,
// the filter, the create row, the open transitions and every attribute; React
// owns every element, the portal, the position binding, the dismissals and focus.
//
// Markup is the view-based component's own — `div[data-slot=combobox]` with the
// optional value icon and visible label, the input, the optional trigger and clear
// buttons, and a portalled panel holding the listbox, its group wrappers, the
// create row, the empty status and the polite status region.
//
// What stays here, because the kernel has no element (plan W1-11): the portal,
// `positionElement` against the input, `bindDismissals` (a press on the input is
// declined so clicking the field does not close it), and focus — the primitive's
// `focusToken` says when a gesture would have called `.focus()`.

/** The root's part state, as a render function sees it. */
export interface ComboboxPartState {
  readonly open: boolean;
  readonly requestedOpen: boolean;
  readonly value: string | undefined;
  readonly text: string;
  readonly focusToken: number;
  readonly activeValue: string | undefined;
  readonly activeIndex: number | undefined;
  readonly disabled: boolean;
}

/** The imperative surface: the primitive's api plus focus, which needs the input. */
export type ComboboxApi = PrimitiveComboboxApi & { focus(): void };

export type ComboboxProps = PopupPlacementProps & {
  value?: string | undefined;
  defaultValue?: string | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  inputValue?: string | undefined;
  disabled?: boolean | undefined;
  label?: string | undefined;
  showLabel?: boolean | undefined;
  trigger?: boolean | undefined;
  clearable?: boolean | undefined;
  create?: boolean | undefined;
  onCreate?: ((value: string) => void) | undefined;
  indicator?: boolean | undefined;
  status?: string | undefined;
  valueIcon?: boolean | undefined;
  /** Form field name: the selected value submits under it. */
  name?: string | undefined;
  /** Id of a form elsewhere on the page that this combobox belongs to. */
  form?: string | undefined;
  /** Marks the field required for assistive technology and validation styling. */
  required?: boolean | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Gap between the input and the panel, in pixels. `sideOffset` is the same number. */
  offset?: number | undefined;
  /** Distance kept between the arrow and the panel's corners when it would otherwise point outside. */
  arrowPadding?: number | undefined;
  /** The arrow element, positioned along the panel's anchor-facing edge. */
  arrow?: (() => HTMLElement | undefined) | undefined;
  /**
   * The element the panel portals into. Defaults to the document body; supply
   * one to render inside a shadow root, an iframe or a stacking context.
   */
  container?: HTMLElement | DocumentFragment | (() => HTMLElement | DocumentFragment | undefined) | undefined;
  options?: readonly ListboxOption[] | undefined;
  filter?: ((option: ListboxOption, query: string) => boolean) | undefined;
  /** Reports a chosen option. `details.reason` names the cause and
   * `details.cancel()` keeps the current value when the combobox owns it. */
  onChange?: ((value: string | undefined, details: ChangeDetails<string>) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string | undefined, details: ChangeDetails<string>) => void) | undefined;
  onInput?: PrimitiveComboboxValueChange | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onInputChange?: PrimitiveComboboxValueChange | undefined;
  /** Reports a panel state change. `details.reason` names the cause,
   * `details.event` the DOM event behind it, and `details.cancel()` keeps the
   * current open when the combobox owns it. */
  onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<ComboboxPartState>, ComboboxPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`focus`, `open`, `choose`, ...) while mounted. */
  controller?: Controller<ComboboxApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type Handle = HeadlessHandle<
  PrimitiveComboboxOptions,
  PrimitiveComboboxState,
  PrimitiveComboboxApi
>;

/** Where the panel sits before the engine writes a transform. */
const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;

const noop = (): void => {};

/** The options a host that passed none gets: one identity, not a new array. */
const EMPTY_OPTIONS: readonly ListboxOption[] = [];

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
}

/** One option row; a component so its part hooks run in a fixed order. */
function ComboboxOptionRow(props: RowProps): ReactNode {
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
function ComboboxSection(props: SectionProps): ReactNode {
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
          createElement(ComboboxOptionRow, { key: entry.option.value, handle, entry }),
        ),
      ),
    },
    undefined,
    { index },
  );
}

export function Combobox(props: ComboboxProps): ReactNode {
  const {
    value,
    defaultValue,
    open,
    defaultOpen,
    inputValue,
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
    disabled = false,
    label = "",
    showLabel = false,
    trigger = false,
    clearable = false,
    create = false,
    onCreate,
    indicator = false,
    status,
    valueIcon = false,
    name,
    form,
    required = false,
    options = EMPTY_OPTIONS,
    filter,
    onChange,
    onValueChange,
    onInput,
    onInputChange,
    onOpenChange,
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
    offset: offsetProp,
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
    defaultPlacement: "bottom",
    defaultOffset: 8,
  });
  const placement = resolved.placement;
  const offset = resolved.offset ?? 8;

  const handle = usePrimitive(comboboxPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    ...(inputValue === undefined ? {} : { inputValue }),
    disabled,
    label,
    showLabel,
    trigger,
    clearable,
    create,
    ...(onCreate === undefined ? {} : { onCreate }),
    indicator,
    ...(status === undefined ? {} : { status }),
    valueIcon,
    ...(name === undefined ? {} : { name }),
    ...(form === undefined ? {} : { form }),
    required,
    options,
    ...(filter === undefined ? {} : { filter }),
    placement,
    offset,
    ...(alignOffset === undefined ? {} : { alignOffset }),
    ...(resolved.padding === undefined ? {} : { padding: resolved.padding }),
    ...(resolved.boundary === undefined ? {} : { boundary: resolved.boundary }),
    ...(arrow === undefined ? {} : { arrow }),
    ...(arrowPadding === undefined ? {} : { arrowPadding }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onInputChange === undefined ? {} : { onInputChange }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(id === undefined ? {} : { id }),
  });

  const api = handle.api;
  const state = handle.state as unknown as ComboboxPartState;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const controllerApi = useMemo<ComboboxApi>(
    () => ({ ...api, focus: () => inputRef.current?.focus() }),
    [api],
  );
  useControllerAttach(controller, controllerApi);

  const sections = api.sections() as readonly OptionSection[];
  const selectedOption =
    state.value === undefined ? undefined : options.find((option) => option.value === state.value);
  const createText = api.createText();

  // Every part is read unconditionally: a `when`-gated part renders null.
  const valueIconPart = usePart(
    handle as never,
    "icon",
    selectedOption?.icon === undefined
      ? {}
      : { children: descriptionNodes([selectedOption.icon]) },
    undefined,
    { scope: "value" },
  );
  const labelPart = usePart(handle as never, "label", { children: label }, undefined);
  const input = usePart(
    handle as never,
    "input",
    {
      // A controlled field with no onChange warns in React; the primitive's own
      // `input` listener does the work and still sees the DOM event first.
      onChange: noop,
      ref: (node: HTMLInputElement | null) => {
        inputRef.current = node;
      },
    },
    undefined,
  );
  const triggerPart = usePart(handle as never, "trigger", {
    children: createElement("span", { "aria-hidden": "true" }, "\u25be"),
  });
  const clearPart = usePart(handle as never, "clear", { children: "\u00d7" });

  const rows = sections.map((section, index) =>
    section.group === undefined
      ? section.options.map((entry) =>
          createElement(ComboboxOptionRow, { key: entry.option.value, handle, entry }),
        )
      : createElement(ComboboxSection, { key: `section:${index}`, handle, section, index }),
  );

  const createRow = usePart(handle as never, "create", {
    children: `Create \u201c${createText}\u201d`,
  });
  const empty = usePart(handle as never, "empty", { children: "No results" });
  const statusRegion = usePart(handle as never, "status", { children: status });

  const list = usePart(handle as never, "list", {
    children: createElement(Fragment, null, rows, createRow),
  });

  const containerElement =
    typeof container === "function" ? container() : container;

  const content = usePart(
    handle as never,
    "content",
    {
      style: PANEL_STYLE,
      children: createElement(Fragment, null, list, empty, statusRegion),
    },
    undefined,
    { portal: true, portalTarget: containerElement },
  );
  const carrier = usePart(handle as never, "carrier", {});

  return (
    <PortalTargetProvider container={containerElement}>
      {usePart<ComboboxPartState>(
        handle as never,
        "root",
        {
          ...element,
          className,
          style,
          ref,
          children: createElement(
            Fragment,
            null,
            valueIconPart,
            labelPart,
            input,
            triggerPart,
            clearPart,
            content,
            carrier,
          ),
        },
        render,
      )}
    </PortalTargetProvider>
  );
}

Combobox.displayName = "combobox";

/** A controller for a `Combobox`: its api, once the field is mounted. */
export function createComboboxController(): Controller<ComboboxApi> {
  return createController<ComboboxApi>();
}

export {
  ComboboxRoot,
  ComboboxCreate,
  ComboboxIcon,
  ComboboxLabel,
  ComboboxIndicator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxClear,
} from "./combobox-parts";
export type { ComboboxRootProps } from "./combobox-parts";
