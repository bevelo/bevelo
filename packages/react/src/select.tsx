/**
 * @stable
 */
import {
  Fragment,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import {
  resolvePlacement,
  selectPrimitive,
} from "@bevelo/core";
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
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import { useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import { flattenListData, nodeText } from "./compound-helpers";
import { useEntryRegistry, useRegisterEntry } from "./compound-registry";
import type { ListData } from "./listbox";
export type { ListData } from "./listbox";
import * as SelectParts from "./select-parts";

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

/** The imperative surface: the primitive's api plus focus and host helpers. */
export type SelectApi = PrimitiveSelectApi & {
  focus(): void;
  setValue(value: string | readonly string[] | null): void;
  getValue(): string | string[] | undefined;
};

function flattenSelectItems(rawItems: ListData | undefined): readonly ListboxOption[] {
  return rawItems === undefined ? EMPTY_OPTIONS : flattenListData(rawItems);
}

export type SelectProps = PopupPlacementProps & {
  value?: string | readonly string[] | null | undefined;
  defaultValue?: string | readonly string[] | null | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  invalid?: boolean | undefined;
  label?: string | undefined;
  options?: readonly ListboxOption[] | undefined;
  /** Alias for `options` (supports nested groups and separators). */
  items?: ListData | undefined;
  placeholder?: string | undefined;
  clearable?: boolean | undefined;
  searchable?: boolean | undefined;
  selectAll?: boolean | undefined;
  /** Reports the search field's text as it changes. */
  onQueryChange?: ((query: string) => void) | undefined;
  status?: string | undefined;
  indicator?: boolean | undefined;
  valueIcon?: boolean | undefined;
  /** Reports the highlighted option as it moves, with its index in the whole list. */
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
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
  container?: HTMLElement | DocumentFragment | null | (() => HTMLElement | DocumentFragment | undefined) | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onChange?: PrimitiveSelectValueChange | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: PrimitiveSelectValueChange | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onClear?: (() => void) | undefined;
  id?: string | undefined;
  children?: ReactNode;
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

interface SelectCompoundScope {
  /** Values the root found in its own children. */
  readonly walked: ReadonlySet<string>;
  readonly register: (option: ListboxOption) => () => void;
  readonly setContentPlacement: (placement: PopupPlacementProps | undefined) => void;
  readonly handle: Handle;
  readonly state: SelectPartState;
  readonly placeholder: string;
  readonly status: string;
  readonly items: ListData;
  readonly indexByValue: Map<string, number>;
  readonly labelByValue: Map<string, string>;
  readonly triggerRef: { current: HTMLButtonElement | null };
  readonly containerElement: HTMLElement | DocumentFragment | undefined;
}
const SelectCompoundContext = createContext<SelectCompoundScope | null>(null);
const SelectItemStateContext = createContext<{ selected: boolean } | null>(null);
const SelectExternalTriggerContext = createContext<boolean>(false);

function extractSelectOptions(children: ReactNode): ListboxOption[] {
  const options: ListboxOption[] = [];
  const walk = (node: ReactNode, groupLabel?: string): void => {
    if (Array.isArray(node)) {
      for (const c of node) walk(c as ReactNode, groupLabel);
      return;
    }
    if (!isValidElement(node)) return;
    const el = node as ReactElement<Record<string, unknown>>;
    if (el.type === Fragment) {
      walk(el.props["children"] as ReactNode, groupLabel);
      return;
    }
    if (el.type === SelectTrigger || el.type === SelectContent || el.type === SelectLabel) {
      walk(el.props["children"] as ReactNode, groupLabel);
      return;
    }
    if (el.type === SelectGroup) {
      const gLabel =
        typeof el.props["label"] === "string"
          ? el.props["label"]
          : (() => {
              const kids = el.props["children"] as ReactNode;
              const arr = Array.isArray(kids) ? kids : [kids];
              const lbl = arr.find((k) => isValidElement(k) && k.type === SelectGroupLabel);
              return isValidElement(lbl) ? nodeText((lbl.props as { children?: ReactNode }).children) : undefined;
            })();
      walk(el.props["children"] as ReactNode, gLabel);
      return;
    }
    if (el.type === SelectItem) {
      const rawVal = el.props["value"];
      const explicitLabel = typeof el.props["label"] === "string" ? el.props["label"] : undefined;
      const textVal =
        explicitLabel ??
        (typeof el.props["textValue"] === "string"
          ? el.props["textValue"]
          : nodeText(el.props["children"] as ReactNode));
      const val = typeof rawVal === "string" ? rawVal : textVal;
      options.push({
        value: val,
        label: textVal || val,
        ...(el.props["disabled"] === true ? { disabled: true } : {}),
        ...(groupLabel ? { group: groupLabel } : {}),
      });
      return;
    }
    if (el.props["children"] !== undefined) {
      walk(el.props["children"] as ReactNode, groupLabel);
    }
  };
  walk(children);
  return options;
}

/** Reports highlight and search changes the primitive's state records. */
function useSelectReports(
  state: SelectPartState,
  onHighlight: SelectProps["onHighlight"],
  onQueryChange: SelectProps["onQueryChange"],
): void {
  const seen = useRef({ activeValue: state.activeValue, query: state.query });
  const handlers = useRef({ onHighlight, onQueryChange });
  handlers.current = { onHighlight, onQueryChange };
  useEffect(() => {
    const previous = seen.current;
    seen.current = { activeValue: state.activeValue, query: state.query };
    if (previous.activeValue !== state.activeValue) {
      handlers.current.onHighlight?.(state.activeValue, { index: state.activeIndex ?? -1 });
    }
    if (previous.query !== state.query) {
      handlers.current.onQueryChange?.(state.query);
    }
  }, [state.activeValue, state.activeIndex, state.query]);
}

function SelectCompound(props: SelectProps & { readonly extractedOptions: readonly ListboxOption[] }): ReactNode {
  const {
    value,
    defaultValue,
    multiple = false,
    disabled = false,
    readOnly = false,
    invalid = false,
    label = "",
    extractedOptions,
    options: _optionsProp,
    items: itemsProp,
    placeholder = "Select",
    clearable = false,
    searchable = false,
    selectAll = false,
    onQueryChange,
    status,
    indicator = false,
    valueIcon = false,
    onHighlight,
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
    children,
    ...element
  } = props;

  // Items the walk cannot see (inside another component) register once mounted.
  const registry = useEntryRegistry<ListboxOption>();
  const { withRegistered } = registry;
  const walked = useMemo(
    () => new Set(extractedOptions.map((option) => option.value)),
    [extractedOptions],
  );
  const resolvedOptions = useMemo(() => {
    const collected = withRegistered(extractedOptions);
    return collected.length > 0 ? collected : flattenSelectItems(itemsProp);
  }, [withRegistered, extractedOptions, itemsProp]);
  const resolvedDefaultValue = defaultValue === null ? undefined : defaultValue;

  // `SelectContent`'s placement props win over the root's, prop by prop.
  const [contentPlacement, setContentPlacement] = useState<PopupPlacementProps | undefined>(undefined);
  const resolved = resolvePlacement({
    placement: contentPlacement?.side !== undefined || contentPlacement?.align !== undefined ? undefined : placementProp,
    side: contentPlacement?.side ?? side,
    align: contentPlacement?.align ?? align,
    sideOffset: contentPlacement?.sideOffset ?? sideOffset,
    alignOffset: contentPlacement?.alignOffset ?? alignOffset,
    collisionPadding: contentPlacement?.collisionPadding ?? collisionPadding,
    collisionBoundary: contentPlacement?.collisionBoundary ?? collisionBoundary,
    defaultPlacement: "bottom",
    defaultOffset: 8,
  });

  const handle = usePrimitive(selectPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(resolvedDefaultValue === undefined ? {} : { defaultValue: resolvedDefaultValue }),
    multiple,
    disabled,
    readOnly,
    invalid,
    label,
    options: resolvedOptions,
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
    placement: resolved.placement,
    offset: resolved.offset ?? 8,
    ...(resolved.alignOffset === undefined ? {} : { alignOffset: resolved.alignOffset }),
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
  useSelectReports(state, onHighlight, onQueryChange);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const controllerApi = useMemo<SelectApi>(
    () => ({
      ...api,
      focus: () => triggerRef.current?.focus(),
      setValue: (next) => {
        if (next === null) api.clear();
        else if (typeof next === "string") api.select(next);
        else if (next.length > 0) api.select(next[0]!);
      },
      getValue: () => api.value(),
    }),
    [api],
  );
  useControllerAttach(controller, controllerApi);

  const sections = api.sections() as readonly OptionSection[];
  const indexByValue = new Map<string, number>();
  const labelByValue = new Map<string, string>();
  for (const s of sections) {
    for (const entry of s.options) {
      indexByValue.set(entry.option.value, entry.index);
      labelByValue.set(entry.option.value, entry.option.label);
    }
  }
  const resolvedContainer = typeof container === "function" ? container() : container;
  const containerElement = resolvedContainer === null ? undefined : resolvedContainer;
  const carriers = state.values.map((v, index) => (
    <SelectCarrier key={"carrier:" + v + ":" + String(index)} handle={handle} index={index} />
  ));
  const rawItems: ListData =
    itemsProp ??
    sections.flatMap((s) =>
      s.options.map((e) => ({
        value: e.option.value,
        label: e.option.label,
        ...(e.option.disabled === undefined ? {} : { disabled: e.option.disabled }),
      })),
    );

  return createElement(
    PortalTargetProvider,
    { container: containerElement },
    createElement(
      SelectCompoundContext.Provider,
      {
        value: {
          handle,
          state,
          placeholder,
          status: status ?? "idle",
          items: rawItems,
          indexByValue,
          labelByValue,
          triggerRef,
          containerElement,
          walked,
          register: registry.register,
          setContentPlacement,
        },
      },
      usePart<SelectPartState>(
        handle as never,
        "root",
        {
          ...element,
          className,
          style,
          ref,
          children: createElement(Fragment, null, children, carriers),
        },
        render,
      ),
    ),
  );
}

export function Select(props: SelectProps): ReactNode {
  const { options: givenOptions, children } = props;
  const compound = givenOptions === undefined && children !== undefined;
  const extracted = useMemo(
    () => (compound ? extractSelectOptions(children) : EMPTY_OPTIONS),
    [compound, children],
  );
  if (compound) {
    return createElement(SelectCompound, { ...props, extractedOptions: extracted });
  }

  const {
    value,
    defaultValue,
    multiple = false,
    disabled = false,
    readOnly = false,
    invalid = false,
    label = "",
    options,
    items: itemsProp,
    placeholder = "Select",
    clearable = false,
    searchable = false,
    selectAll = false,
    onQueryChange,
    status,
    indicator = false,
    valueIcon = false,
    onHighlight,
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

  const resolvedOptions = useMemo(
    () => options ?? flattenSelectItems(itemsProp),
    [options, itemsProp],
  );
  const resolvedDefaultValue = defaultValue === null ? undefined : defaultValue;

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
    ...(resolvedDefaultValue === undefined ? {} : { defaultValue: resolvedDefaultValue }),
    multiple,
    disabled,
    readOnly,
    invalid,
    label,
    options: resolvedOptions,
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
  useSelectReports(state, onHighlight, onQueryChange);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const controllerApi = useMemo<SelectApi>(
    () => ({
      ...api,
      setValue: (next) => {
        if (next === null || next === undefined) {
          api.clear();
          return;
        }
        if (Array.isArray(next)) {
          api.clear();
          for (const item of next) api.select(item);
          return;
        }
        api.select(next as string);
      },
      getValue: () => (state.value ?? undefined) as string | string[] | undefined,
      focus: () => triggerRef.current?.focus(),
    }),
    [api, handle],
  );
  useControllerAttach(controller, controllerApi);

  const selected = state.values;
  const selectedOption =
    selected.length === 1 ? resolvedOptions.find((option) => option.value === selected[0]) : undefined;
  const sections = api.sections() as readonly OptionSection[];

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
  const trigger = createElement(
    "div",
    { "data-slot": "select-trigger-group" },
    triggerButton,
    clearButton,
  );

  const search = usePart(handle as never, "input", { onChange: noop }, undefined);
  const selectAllRow = usePart(handle as never, "all", { children: "Select all" });
  const carriers = selected.map((v, index) => (
    <SelectCarrier key={"carrier:" + v + ":" + String(index)} handle={handle} index={index} />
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
  const statusRegion = usePart(handle as never, "status", { children: status });
  const resolvedContainer = typeof container === "function" ? container() : container;
  const containerElement = resolvedContainer === null ? undefined : resolvedContainer;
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
export function createSelectController<_Value = string>(): Controller<SelectApi> {
  return createController<SelectApi>();
}

export function SelectTrigger({
  render,
  controller,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly render?: RenderProp<PartElementProps<SelectPartState>, SelectPartState> | undefined;
  readonly controller?: Controller<SelectApi> | undefined;
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  if (scope === null) {
    if (controller !== undefined) {
      return createElement(
        SelectExternalTriggerContext.Provider,
        { value: true },
        createElement(
          "button",
          {
            type: "button",
            role: "combobox",
            "aria-expanded": "false",
            "data-part": "button",
            "data-slot": "select-trigger",
            ...rest,
            onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
              (controller as { open?: () => void }).open?.();
              onClick?.(event);
            },
          },
          children,
        ),
      );
    }
    return SelectParts.SelectButton({ render, children, onClick, ...rest } as never);
  }
  return usePart(
    scope.handle as never,
    "button",
    {
      ...rest,
      ...(onClick === undefined ? {} : { onClick }),
      ref: (node: HTMLButtonElement | null) => {
        scope.triggerRef.current = node;
      },
      children,
    },
    render as never,
  );
}

export const SelectButton = SelectTrigger;

export function SelectClear({
  render,
  keepMounted: _keepMounted,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly render?: RenderProp<PartElementProps<SelectPartState>, SelectPartState> | undefined;
  readonly keepMounted?: boolean | undefined;
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  if (scope === null) {
    return SelectParts.SelectClear({ render, children, ...rest } as never);
  }
  return usePart(
    scope.handle as never,
    "clear",
    children === undefined ? { ...rest, children: "\u00d7" } : { ...rest, children },
    render as never,
  );
}

type SelectValueState = {
  readonly label: string;
  readonly labels: readonly string[];
  readonly value: string | readonly string[] | null | undefined;
  readonly values: readonly string[];
  readonly placeholder: boolean;
};

export function SelectValue({
  placeholder,
  maxLabels,
  getMoreLabel,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly placeholder?: string | undefined;
  readonly maxLabels?: number | undefined;
  readonly getMoreLabel?: ((count: number) => string) | undefined;
  readonly children?: ReactNode | ((state: SelectValueState) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const externalTrigger = useContext(SelectExternalTriggerContext);
  if (scope === null) {
    if (externalTrigger) {
      const emptyState: SelectValueState = {
        label: "",
        labels: [],
        value: null,
        values: [],
        placeholder: true,
      };
      const content =
        typeof children === "function"
          ? children(emptyState)
          : children ?? placeholder ?? "Select";
      return createElement(
        "span",
        { "data-part": "value", "data-placeholder": "", ...rest },
        content,
      );
    }
    return SelectParts.SelectValue({ children, ...rest } as never);
  }
  const hasSelection = scope.state.values.length > 0;
  const labels = scope.state.values.map((v) => scope.labelByValue.get(v) ?? v);
  const fullLabel = hasSelection ? scope.state.text || labels.join(", ") : "";
  const label =
    hasSelection && maxLabels !== undefined && labels.length > maxLabels
      ? `${labels.slice(0, maxLabels).join(", ")} ${getMoreLabel ? getMoreLabel(labels.length - maxLabels) : `+${labels.length - maxLabels}`}`
      : fullLabel;
  const valueState: SelectValueState = {
    label,
    labels,
    value: scope.state.value,
    values: scope.state.values,
    placeholder: !hasSelection,
  };
  const display =
    typeof children === "function"
      ? children(valueState)
      : children !== undefined
        ? children
        : hasSelection
          ? label
          : placeholder ?? scope.placeholder;
  return usePart(scope.handle as never, "value", {
    ...rest,
    "data-placeholder": !hasSelection ? "" : undefined,
    children: display,
  });
}

export function SelectContent({
  children,
  style,
  side,
  align,
  sideOffset,
  alignOffset,
  collisionPadding,
  collisionBoundary,
  ...domProps
}: ComponentPropsWithoutRef<"div"> & PopupPlacementProps): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const setContentPlacement = scope?.setContentPlacement;
  useIsomorphicLayoutEffect(() => {
    if (setContentPlacement === undefined) return;
    const placement = { side, align, sideOffset, alignOffset, collisionPadding, collisionBoundary };
    if (Object.values(placement).every((entry) => entry === undefined)) return;
    setContentPlacement(placement);
    return () => setContentPlacement(undefined);
  }, [setContentPlacement, side, align, sideOffset, alignOffset, collisionPadding, collisionBoundary]);
  if (scope === null) {
    return SelectParts.SelectContent({ children, style, ...domProps } as never);
  }
  const listbox = usePart(scope.handle as never, "listbox", { children });
  return usePart(
    scope.handle as never,
    "content",
    {
      ...domProps,
      style: { ...PANEL_STYLE, ...(style ?? {}) },
      children: listbox,
    },
    undefined,
    { portal: true, portalTarget: scope.containerElement },
  );
}

export function SelectItem({
  value,
  index: indexProp,
  label,
  disabled,
  textValue,
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly value: string;
  readonly index?: number | undefined;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly textValue?: string | undefined;
  readonly render?:
    | RenderProp<
        PartElementProps<{ readonly selected: boolean; readonly disabled: boolean; readonly active: boolean }>,
        { readonly selected: boolean; readonly disabled: boolean; readonly active: boolean }
      >
    | undefined;
  readonly children?:
    | ReactNode
    | ((state: {
        readonly selected: boolean;
        readonly disabled: boolean;
        readonly active: boolean;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const text = label ?? textValue ?? (typeof children === "function" ? "" : nodeText(children));
  useRegisterEntry<ListboxOption>(
    scope?.register,
    { value, label: text || value, ...(disabled === true ? { disabled: true } : {}) },
    scope === null || scope.walked.has(value),
  );
  if (scope === null) {
    return null;
  }
  const index = indexProp ?? scope.indexByValue.get(value);
  if (index === undefined) return null;
  const selected = scope.state.values.includes(value);
  const active = scope.state.activeValue === value;
  const content =
    typeof children === "function"
      ? children({ selected, disabled: Boolean(disabled), active })
      : children;
  return createElement(
    SelectItemStateContext.Provider,
    { value: { selected } },
    createElement(OptionPart, { handle: scope.handle, index, host: { ...rest, children: content }, render }),
  );
}

/** An option part as its own component, so an item that has no index yet calls no part hooks. */
function OptionPart(props: {
  readonly handle: unknown;
  readonly index: number;
  readonly host: Record<string, unknown>;
  readonly render: unknown;
}): ReactNode {
  return usePart(props.handle as never, "option", props.host, props.render as never, { index: props.index });
}

export function SelectItemIndicator({
  render,
  keepMounted = false,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly keepMounted?: boolean | undefined;
  readonly render?: RenderProp<PartElementProps<{ readonly selected: boolean }>, { readonly selected: boolean }> | undefined;
}): ReactNode {
  const item = useContext(SelectItemStateContext);
  const selected = Boolean(item?.selected);
  if (render !== undefined) {
    const props = {
      "data-part": "indicator",
      "aria-hidden": "true",
      ...(selected ? { "data-selected": "" } : {}),
      ...rest,
    };
    return typeof render === "function"
      ? render(props as PartElementProps<{ readonly selected: boolean }>, { selected })
      : render;
  }
  if (!selected && !keepMounted) return null;
  return createElement(
    "span",
    {
      "data-part": "indicator",
      "aria-hidden": "true",
      ...(selected ? { "data-selected": "" } : { hidden: true }),
      ...rest,
    },
    children,
  );
}

export function SelectItemIcon({
  mirror,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
  readonly mirror?: boolean | undefined;
}): ReactNode {
  return createElement(
    "span",
    { "data-part": "icon", "aria-hidden": "true", ...(mirror ? { "data-mirror": "" } : {}), ...rest },
    children,
  );
}
export function SelectValueIcon({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  return createElement("span", { "data-part": "value-icon", "aria-hidden": "true", ...rest }, children);
}
export function SelectItemText({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly segments: readonly { readonly text: string; readonly match: boolean }[];
      }) => ReactNode);
}): ReactNode {
  const display =
    typeof children === "function" ? children({ segments: [] }) : children;
  return createElement("span", { "data-part": "item-text", ...rest }, display);
}
export function SelectEmpty({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly status: string;
        readonly query: string;
        readonly count: number;
        readonly empty: boolean;
        readonly loading: boolean;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const status = scope?.status ?? "idle";
  const count = scope?.items.length ?? 0;
  const display =
    typeof children === "function"
      ? children({
          status,
          query: "",
          count,
          empty: count === 0,
          loading: status === "loading",
        })
      : children;
  return createElement("div", { "data-part": "empty", ...rest }, display);
}
export function SelectList({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly items: ListData;
        readonly highlightedValue?: string | undefined;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const display =
    typeof children === "function"
      ? children({
          items: scope?.items ?? [],
          highlightedValue: scope?.state.activeValue ?? undefined,
        })
      : children;
  return createElement("div", { role: "listbox", "data-part": "list", ...rest }, display);
}
export function SelectArrow({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  return createElement("span", { "data-part": "arrow", "aria-hidden": "true", ...rest }, children);
}
export function SelectSelectAll({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: { readonly checked: boolean; readonly indeterminate: boolean }) => ReactNode);
}): ReactNode {
  const display =
    typeof children === "function"
      ? children({ checked: false, indeterminate: false })
      : children ?? "Select all";
  return createElement("div", { role: "option", "data-part": "select-all", ...rest }, display);
}

export function SelectLabel({ children, ...rest }: ComponentPropsWithoutRef<"label">): ReactNode {
  const scope = useContext(SelectCompoundContext);
  if (scope === null) {
    return SelectParts.SelectLabel({ children, ...rest } as never);
  }
  return createElement("span", { "data-part": "label", ...rest }, children);
}

export function SelectGroup({
  label: _label,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  const scope = useContext(SelectCompoundContext);
  if (scope === null) {
    return SelectParts.SelectGroup({ children, ...rest } as never);
  }
  return createElement("div", { role: "group", "data-part": "group", ...rest }, children);
}

export function SelectGroupLabel({ children, ...rest }: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "label", "data-scope": "group", ...rest }, children);
}

export function SelectSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-part": "separator", ...props });
}

