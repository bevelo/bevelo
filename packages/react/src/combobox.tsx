/**
 * @stable
 */
import {
  Fragment,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, KeyboardEvent, ReactElement, ReactNode, Ref } from "react";
import {
  resolvePlacement,
  comboboxPrimitive,
} from "@bevelo/core";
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
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import type { PartElementProps, RenderProp } from "./primitive";
import { buildMatchSegments, nodeText } from "./compound/_helpers";
import type { ListData } from "./listbox";
import * as ComboboxParts from "./combobox-parts";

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

/** Filter contract accepted by `<Combobox filter={...} />`. */
export type ComboboxFilterProp =
  | boolean
  | "contains"
  | "startsWith"
  | "fuzzy"
  | ((option: ListboxOption, query: string) => boolean);

/** Bivariant value-change callback supporting both single and multiple comboboxes. */
export type ComboboxValueChangeHandler = {
  bivarianceHack(
    value: string | string[] | null | undefined,
    details: ChangeDetails<string>,
  ): void;
}["bivarianceHack"];

/** The imperative surface: the primitive's api plus focus and compound helpers. */
export type ComboboxApi = PrimitiveComboboxApi & {
  focus(): void;
  setValue(value: string | readonly string[] | null): void;
  getValue(): string | string[] | undefined;
  setQuery(query: string): void;
};

export type ComboboxProps = PopupPlacementProps & {
  value?: string | readonly string[] | null | undefined;
  defaultValue?: string | readonly string[] | null | undefined;
  multiple?: boolean | undefined;
  maxSelected?: number | undefined;
  allowCustomValue?: boolean | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  inputValue?: string | undefined;
  query?: string | undefined;
  defaultQuery?: string | undefined;
  onQueryChange?: ((query: string) => void) | undefined;
  onLoadMore?: (() => void) | undefined;
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  label?: string | undefined;
  showLabel?: boolean | undefined;
  trigger?: boolean | undefined;
  clearable?: boolean | undefined;
  create?: boolean | undefined;
  onCreate?: ((value: string) => void) | undefined;
  indicator?: boolean | undefined;
  status?: string | undefined;
  valueIcon?: boolean | undefined;
  autoHighlight?: boolean | undefined;
  loop?: boolean | undefined;
  presentation?: string | undefined;
  debug?: boolean | undefined;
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
  container?:
    | HTMLElement
    | DocumentFragment
    | null
    | (() => HTMLElement | DocumentFragment | null | undefined)
    | undefined;
  options?: readonly ListboxOption[] | undefined;
  items?: ListData | undefined;
  emptyItems?: ListData | undefined;
  itemToLabel?: ((value: string) => string) | undefined;
  announcement?:
    | ((change: { readonly type?: string; readonly count?: number; readonly [key: string]: unknown }) => string | null)
    | undefined;
  filter?: ComboboxFilterProp | undefined;
  /** Reports a chosen option. `details.reason` names the cause and
   * `details.cancel()` keeps the current value when the combobox owns it. */
  onChange?: ComboboxValueChangeHandler | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ComboboxValueChangeHandler | undefined;
  onInput?: PrimitiveComboboxValueChange | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onInputChange?: PrimitiveComboboxValueChange | undefined;
  /** Reports a panel state change. `details.reason` names the cause,
   * `details.event` the DOM event behind it, and `details.cancel()` keeps the
   * current open when the combobox owns it. */
  onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  children?: ReactNode;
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

type ComboboxMatchFilter = (option: ListboxOption, query: string) => boolean;

function resolveComboboxFilter(filter: ComboboxFilterProp | undefined): ComboboxMatchFilter {
  if (filter === false) return () => true;
  if (typeof filter === "function") return filter;
  if (filter === "startsWith") {
    return (opt, q) => {
      const needle = q.trim().toLowerCase();
      if (!needle) return true;
      if (opt.label.toLowerCase().startsWith(needle)) return true;
      const kws = (opt as { readonly keywords?: readonly string[] }).keywords;
      return kws?.some((kw) => kw.toLowerCase().startsWith(needle)) ?? false;
    };
  }
  return (opt, q) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    if (opt.label.toLowerCase().includes(needle)) return true;
    const kws = (opt as { readonly keywords?: readonly string[] }).keywords;
    return kws?.some((kw) => kw.toLowerCase().includes(needle)) ?? false;
  };
}

interface ComboboxCompoundScope {
  readonly multiple: boolean;
  readonly values: readonly string[];
  readonly value: string | undefined;
  readonly query: string;
  readonly setQuery: (q: string) => void;
  readonly open: boolean;
  readonly setOpen: (o: boolean) => void;
  readonly activeValue: string | undefined;
  readonly setActiveValue: (v: string | undefined, idx?: number) => void;
  readonly toggleValue: (v: string) => void;
  readonly removeValue: (v: string) => void;
  readonly selectAllValues: () => void;
  readonly clear: () => void;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly allowCustomValue: boolean;
  readonly status: string;
  readonly items: ListData;
  readonly labels: readonly string[];
  readonly labelFor: (v: string) => string;
  readonly matchingCount: number;
  readonly maxSelected: number | undefined;
  readonly filter: ComboboxMatchFilter;
  readonly registerItem: (
    value: string,
    label: string,
    keywords?: readonly string[],
    disabled?: boolean,
  ) => () => void;
}

const ComboboxCompoundScopeContext = createContext<ComboboxCompoundScope | null>(null);
const ComboboxItemScopeContext = createContext<{
  readonly value: string;
  readonly label: string;
  readonly selected: boolean;
} | null>(null);

function hasComboboxCompound(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => hasComboboxCompound(c as ReactNode));
  if (!isValidElement(node)) return false;
  if (node.type === Fragment) return hasComboboxCompound((node.props as { children?: ReactNode }).children);
  if (
    node.type === ComboboxInput ||
    node.type === ComboboxContent ||
    node.type === ComboboxList ||
    node.type === ComboboxItem ||
    node.type === ComboboxTrigger ||
    node.type === ComboboxClear ||
    node.type === ComboboxLabel ||
    node.type === ComboboxChips ||
    node.type === ComboboxValue
  ) {
    return true;
  }
  return hasComboboxCompound((node.props as { children?: ReactNode }).children);
}

function ComboboxCompound(props: ComboboxProps): ReactNode {
  const {
    value: valueProp,
    defaultValue,
    multiple = false,
    maxSelected,
    allowCustomValue = false,
    open: openProp,
    defaultOpen = false,
    inputValue,
    query: queryProp,
    defaultQuery = "",
    onQueryChange,
    onLoadMore: _olm,
    onOpenChangeComplete: _oocc,
    onHighlight,
    disabled = false,
    readOnly = false,
    label = "",
    showLabel: _sl,
    trigger: _tr,
    clearable: _cl,
    create: _cr,
    onCreate: _oc,
    indicator: _ind,
    status: statusProp = "idle",
    valueIcon: _vi,
    autoHighlight: _ah,
    loop = true,
    presentation: _pr,
    debug: _db,
    name: _nm,
    form: _fm,
    required: _rq,
    placement: _pl,
    offset: _of,
    side: _si,
    align: _al,
    sideOffset: _so,
    alignOffset: _ao,
    collisionPadding: _cp,
    collisionBoundary: _cb,
    arrow: _ar,
    arrowPadding: _ap,
    container: _ct,
    options: _op,
    items: itemsProp,
    emptyItems: emptyItemsProp,
    itemToLabel,
    announcement: _an,
    filter: filterProp,
    onChange,
    onValueChange,
    onInput,
    onInputChange,
    onOpenChange,
    className,
    style,
    ref,
    controller,
    children,
    id: _id,
    render: _r,
    ...element
  } = props;

  const filter = useMemo(() => resolveComboboxFilter(filterProp), [filterProp]);
  const [uncontrolledValues, setUncontrolledValues] = useState<string[]>(() => {
    if (Array.isArray(defaultValue)) return [...defaultValue];
    if (typeof defaultValue === "string" && defaultValue !== "") return [defaultValue];
    return [];
  });
  const values: readonly string[] = useMemo(() => {
    if (valueProp === undefined) return uncontrolledValues;
    if (valueProp === null) return [];
    if (Array.isArray(valueProp)) return valueProp;
    return typeof valueProp === "string" && valueProp !== "" ? [valueProp] : [];
  }, [valueProp, uncontrolledValues]);
  const singleValue = values[0];

  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = openProp ?? uncontrolledOpen;
  const [activeValue, setActiveValueState] = useState<string | undefined>(undefined);
  const [itemsVersion, setItemsVersion] = useState(0);
  const labelMapRef = useRef<Map<string, string>>(new Map());
  const rootElRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<
    Array<{ value: string; label: string; keywords?: readonly string[] | undefined; disabled?: boolean | undefined }>
  >([]);

  const labelFor = useCallback(
    (v: string) => itemToLabel?.(v) ?? labelMapRef.current.get(v) ?? v,
    [itemToLabel],
  );

  const [uncontrolledQuery, setUncontrolledQuery] = useState(() => {
    if (defaultQuery) return defaultQuery;
    if (!multiple && typeof defaultValue === "string") return labelFor(defaultValue);
    return "";
  });
  const currentQuery = queryProp ?? inputValue ?? uncontrolledQuery;

  const makeDetails = useCallback(
    (reason: string): ChangeDetails<string> => ({
      reason,
      source: "programmatic",
      event: undefined,
      canceled: false,
      cancel: () => {},
    }),
    [],
  );

  const emitValue = useCallback(
    (nextArr: string[], reason: string) => {
      if (valueProp === undefined) setUncontrolledValues(nextArr);
      const emitted = multiple ? nextArr : nextArr[0] ?? undefined;
      const details = makeDetails(reason);
      onChange?.(emitted as never, details);
      onValueChange?.(emitted as never, details);
    },
    [valueProp, multiple, makeDetails, onChange, onValueChange],
  );

  const setOpen = useCallback(
    (next: boolean, reason = "imperative") => {
      if (disabled || (readOnly && next)) return;
      if (openProp === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next, makeDetails(reason));
    },
    [disabled, readOnly, openProp, onOpenChange, makeDetails],
  );

  const setQuery = useCallback(
    (next: string) => {
      if (disabled || readOnly) return;
      if (queryProp === undefined && inputValue === undefined) {
        setUncontrolledQuery(next);
      }
      onQueryChange?.(next);
      onInput?.(next);
      onInputChange?.(next);
    },
    [disabled, readOnly, queryProp, inputValue, onQueryChange, onInput, onInputChange],
  );

  const setActiveValue = useCallback(
    (next: string | undefined, idx?: number) => {
      setActiveValueState(next);
      const resolvedIdx =
        idx ?? (next === undefined ? -1 : itemsRef.current.findIndex((i) => i.value === next));
      onHighlight?.(next, { index: resolvedIdx });
    },
    [onHighlight],
  );

  const toggleValue = useCallback(
    (v: string) => {
      if (disabled || readOnly) return;
      if (multiple) {
        const exists = values.includes(v);
        if (exists) {
          emitValue(
            values.filter((x) => x !== v),
            "item-press",
          );
        } else {
          if (maxSelected !== undefined && values.length >= maxSelected) return;
          emitValue([...values, v], "item-press");
        }
        return;
      }
      emitValue([v], "item-press");
      setQuery(labelFor(v));
      setOpen(false, "item-press");
    },
    [disabled, readOnly, multiple, values, maxSelected, emitValue, setQuery, labelFor, setOpen],
  );

  const removeValue = useCallback(
    (v: string) => {
      if (disabled || readOnly) return;
      emitValue(
        values.filter((x) => x !== v),
        "chip-remove",
      );
    },
    [disabled, readOnly, values, emitValue],
  );

  const selectAllValues = useCallback(() => {
    if (disabled || readOnly || !multiple) return;
    const enabled = itemsRef.current.filter((i) => !i.disabled).map((i) => i.value);
    const allSelected = enabled.length > 0 && enabled.every((v) => values.includes(v));
    emitValue(allSelected ? [] : enabled, "select-all");
  }, [disabled, readOnly, multiple, values, emitValue]);

  const clear = useCallback(() => {
    if (disabled || readOnly) return;
    emitValue([], "clear");
    setQuery("");
  }, [disabled, readOnly, emitValue, setQuery]);

  const registerItem = useCallback(
    (value: string, itemLabel: string, keywords?: readonly string[], itemDisabled?: boolean) => {
      labelMapRef.current.set(value, itemLabel);
      const entry = { value, label: itemLabel, keywords, disabled: itemDisabled };
      itemsRef.current = [...itemsRef.current.filter((i) => i.value !== value), entry];
      setItemsVersion((v) => v + 1);
      return () => {
        itemsRef.current = itemsRef.current.filter((i) => i.value !== value);
        setItemsVersion((v) => v + 1);
      };
    },
    [],
  );

  const visibleItems = useMemo(() => {
    void itemsVersion;
    return itemsRef.current.filter(
      (it) =>
        !it.disabled &&
        (!currentQuery ||
          filter(
            { value: it.value, label: it.label, ...(it.keywords ? { keywords: it.keywords } : {}) },
            currentQuery,
          )),
    );
  }, [itemsVersion, currentQuery, filter]);

  const controllerApi = useMemo<ComboboxApi>(
    () => ({
      value: () => singleValue,
      inputValue: () => currentQuery,
      isOpen: () => isOpen,
      open: () => setOpen(true, "imperative"),
      close: () => setOpen(false, "imperative"),
      dismiss: () => setOpen(false, "imperative"),
      toggle: () => setOpen(!isOpen, "imperative"),
      clear,
      choose: toggleValue,
      chooseActive: () => {
        if (activeValue !== undefined) toggleValue(activeValue);
      },
      createValue: () => {},
      moveActive: () => {},
      typeText: setQuery,
      setQuery,
      setValue: (next) => {
        if (next === null) emitValue([], "imperative");
        else if (Array.isArray(next)) emitValue([...next], "imperative");
        else if (typeof next === "string") {
          emitValue([next], "imperative");
          if (!multiple) setQuery(labelFor(next));
        }
      },
      getValue: () => (multiple ? [...values] : singleValue),
      displayedText: () => currentQuery,
      visible: () => [],
      sections: () => [],
      nav: () => [],
      activeValue: () => activeValue,
      activeEntry: () => undefined,
      createText: () => "",
      instanceId: () => "",
      listboxId: () => "",
      optionId: () => "",
      focus: () => {
        rootElRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      },
    }),
    [singleValue, currentQuery, isOpen, setOpen, clear, toggleValue, activeValue, setQuery, emitValue, multiple, labelFor, values],
  );
  useControllerAttach(controller, controllerApi);

  const resolvedItems: ListData = useMemo(() => {
    if (!currentQuery.trim() && emptyItemsProp !== undefined) return emptyItemsProp;
    return itemsProp ?? [];
  }, [currentQuery, emptyItemsProp, itemsProp]);

  const labels = useMemo(() => values.map(labelFor), [values, labelFor]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      if (disabled) return;
      if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setOpen(false, "escape");
        return;
      }
      if (e.key === "ArrowDown" && visibleItems.length > 0) {
        e.preventDefault();
        if (!isOpen) setOpen(true, "keyboard");
        const curIdx = visibleItems.findIndex((i) => i.value === activeValue);
        const nextIdx =
          curIdx === -1 ? 0 : loop ? (curIdx + 1) % visibleItems.length : Math.min(curIdx + 1, visibleItems.length - 1);
        setActiveValue(visibleItems[nextIdx]?.value, nextIdx);
      } else if (e.key === "ArrowUp" && visibleItems.length > 0) {
        e.preventDefault();
        const curIdx = visibleItems.findIndex((i) => i.value === activeValue);
        const nextIdx =
          curIdx === -1
            ? visibleItems.length - 1
            : loop
              ? (curIdx - 1 + visibleItems.length) % visibleItems.length
              : Math.max(curIdx - 1, 0);
        setActiveValue(visibleItems[nextIdx]?.value, nextIdx);
      } else if (e.key === "Enter") {
        if (activeValue !== undefined) {
          e.preventDefault();
          toggleValue(activeValue);
        } else if (allowCustomValue && currentQuery.trim()) {
          e.preventDefault();
          toggleValue(currentQuery.trim());
        }
      }
    },
    [disabled, isOpen, setOpen, visibleItems, activeValue, loop, setActiveValue, toggleValue, allowCustomValue, currentQuery],
  );

  return createElement(
    ComboboxCompoundScopeContext.Provider,
    {
      value: {
        multiple,
        values,
        value: singleValue,
        query: currentQuery,
        setQuery,
        open: isOpen,
        setOpen: (o) => setOpen(o),
        activeValue,
        setActiveValue,
        toggleValue,
        removeValue,
        selectAllValues,
        clear,
        disabled,
        readOnly,
        allowCustomValue,
        status: statusProp,
        items: resolvedItems,
        labels,
        labelFor,
        matchingCount: visibleItems.length,
        maxSelected,
        filter,
        registerItem,
      },
    },
    createElement(
      "div",
      {
        ...element,
        "data-slot": "combobox",
        "aria-label": label || undefined,
        className,
        style,
        ref: (node: HTMLDivElement | null) => {
          rootElRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref && typeof ref === "object") (ref as { current: HTMLElement | null }).current = node;
        },
        onKeyDown,
      },
      children,
    ),
  );
}

export function Combobox(
  props: Omit<ComboboxProps, "onChange" | "onValueChange"> & {
    readonly multiple: true;
    readonly onChange?: ((value: string[], details: ChangeDetails<string>) => void) | undefined;
    readonly onValueChange?: ((value: string[], details: ChangeDetails<string>) => void) | undefined;
  },
): ReactNode;
export function Combobox(
  props: Omit<ComboboxProps, "onChange" | "onValueChange"> & {
    readonly multiple?: false | undefined;
    readonly onChange?: ((value: string, details: ChangeDetails<string>) => void) | undefined;
    readonly onValueChange?: ((value: string, details: ChangeDetails<string>) => void) | undefined;
  },
): ReactNode;
export function Combobox(props: ComboboxProps): ReactNode;
export function Combobox(props: ComboboxProps): ReactNode {
  if (hasComboboxCompound(props.children) || props.items !== undefined) {
    return createElement(ComboboxCompound, props);
  }

  const {
    value: valueProp,
    defaultValue: defaultValueProp,
    multiple: _mul,
    maxSelected: _ms,
    allowCustomValue: _acv,
    open,
    defaultOpen,
    inputValue,
    query: _q,
    defaultQuery: _dq,
    onQueryChange: _oqc,
    onLoadMore: _olm,
    onOpenChangeComplete: _oocc,
    onHighlight: _oh,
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
    readOnly: _ro,
    label = "",
    showLabel = false,
    trigger = false,
    clearable = false,
    create = false,
    onCreate,
    indicator = false,
    status,
    valueIcon = false,
    autoHighlight: _ah,
    loop: _lp,
    presentation: _pr,
    debug: _db,
    name,
    form,
    required = false,
    options = EMPTY_OPTIONS,
    items: _its,
    emptyItems: _eits,
    itemToLabel: _itl,
    announcement: _an,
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
    children: _ch,
    ...element
  } = props;

  const value = typeof valueProp === "string" ? valueProp : undefined;
  const defaultValue = typeof defaultValueProp === "string" ? defaultValueProp : undefined;
  const normalizedFilter = typeof filter === "function" ? filter : undefined;
  const normalizedOnChange = onChange as ((value: string | undefined, details: ChangeDetails<string>) => void) | undefined;
  const normalizedOnValueChange = onValueChange as ((value: string | undefined, details: ChangeDetails<string>) => void) | undefined;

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
    ...(normalizedFilter === undefined ? {} : { filter: normalizedFilter }),
    placement,
    offset,
    ...(alignOffset === undefined ? {} : { alignOffset }),
    ...(resolved.padding === undefined ? {} : { padding: resolved.padding }),
    ...(resolved.boundary === undefined ? {} : { boundary: resolved.boundary }),
    ...(arrow === undefined ? {} : { arrow }),
    ...(arrowPadding === undefined ? {} : { arrowPadding }),
    ...(normalizedOnChange === undefined ? {} : { onChange: normalizedOnChange }),
    ...(normalizedOnValueChange === undefined ? {} : { onValueChange: normalizedOnValueChange }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onInputChange === undefined ? {} : { onInputChange }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(id === undefined ? {} : { id }),
  });

  const api = handle.api;
  const state = handle.state as unknown as ComboboxPartState;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const controllerApi = useMemo<ComboboxApi>(
    () => ({
      ...api,
      focus: () => inputRef.current?.focus(),
      setValue: (next) => {
        if (typeof next === "string") api.choose(next);
        else if (next === null) api.clear();
      },
      getValue: () => api.value(),
      setQuery: (q) => api.typeText(q),
    }),
    [api, handle],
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

  const resolvedContainer = typeof container === "function" ? container() : container;
  const containerElement = resolvedContainer === null ? undefined : resolvedContainer;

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
export function createComboboxController<_Value = string>(): Controller<ComboboxApi> {
  return createController<ComboboxApi>();
}

const ComboboxChipScopeContext = createContext<{ readonly value: string } | null>(null);

export function ComboboxInput({
  render,
  onChange,
  onFocus,
  ...rest
}: ComponentPropsWithoutRef<"input"> & {
  readonly render?:
    | ReactElement
    | ((props: ComponentPropsWithoutRef<"input">) => ReactNode)
    | undefined;
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const inputProps: ComponentPropsWithoutRef<"input"> = {
    type: "text",
    role: "combobox",
    "aria-expanded": scope?.open ? "true" : "false",
    disabled: scope?.disabled,
    readOnly: scope?.readOnly,
    ...rest,
    ...(scope === null
      ? {}
      : {
          value: scope.query,
          onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
            onFocus?.(e);
          },
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
            scope.setQuery(e.target.value);
            scope.setOpen(true);
            onChange?.(e);
          },
        }),
  };
  if (render !== undefined) {
    if (typeof render === "function") return render(inputProps);
    if (isValidElement(render)) return cloneElement(render as ReactElement<Record<string, unknown>>, inputProps);
  }
  return createElement("input", { "data-part": "input", ...inputProps });
}

export function ComboboxTrigger({
  children,
  onClick,
  ref,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children" | "type"> & {
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly open: boolean; readonly disabled: boolean }) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  if (scope === null) {
    const content =
      typeof children === "function" ? children({ open: false, disabled: false }) : children;
    return ComboboxParts.ComboboxTrigger({ children: content, onClick, ref, ...rest } as never);
  }
  const content =
    typeof children === "function"
      ? children({ open: scope.open, disabled: scope.disabled })
      : children;
  return createElement(
    "button",
    {
      type: "button",
      "data-part": "trigger",
      disabled: scope.disabled,
      ref,
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        scope.setOpen(!scope.open);
        onClick?.(e);
      },
    },
    content,
  );
}

export function ComboboxClear({
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  if (scope === null) {
    return ComboboxParts.ComboboxClear({ children, onClick, ...rest } as never);
  }
  return createElement(
    "button",
    {
      type: "button",
      "data-part": "clear",
      disabled: scope.disabled || scope.readOnly,
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        scope.clear();
        onClick?.(e);
      },
    },
    children ?? "\u00d7",
  );
}

export function ComboboxLabel(props: ComponentPropsWithoutRef<"label">): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  if (scope === null) {
    return ComboboxParts.ComboboxLabel(props as never);
  }
  return createElement("span", { "data-part": "label", ...props });
}

export function ComboboxStatus({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly status: string;
        readonly loading: boolean;
        readonly count: number;
        readonly query: string;
        readonly empty: boolean;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  if (scope === null) {
    const content =
      typeof children === "function"
        ? children({ status: "idle", loading: false, count: 0, query: "", empty: false })
        : children;
    return ComboboxParts.ComboboxStatus({ ...rest, children: content } as never);
  }
  const content =
    typeof children === "function"
      ? children({
          status: scope.status,
          loading: scope.status === "loading",
          count: scope.matchingCount,
          query: scope.query,
          empty: scope.matchingCount === 0,
        })
      : children;
  return createElement("div", { role: "status", "data-part": "status", ...rest }, content);
}

export function ComboboxCreate({
  minLength = 1,
  onCreate,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly minLength?: number | undefined;
  readonly onCreate?: ((query: string) => unknown) | undefined;
  readonly children?:
    | ReactNode
    | ((state: {
        readonly query: string;
        readonly pending: boolean;
        readonly error: unknown;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  if (scope === null) {
    const content =
      typeof children === "function" ? children({ query: "", pending: false, error: undefined }) : children;
    return ComboboxParts.ComboboxCreate({ ...rest, children: content } as never);
  }
  const trimmed = scope.query.trim();
  if (trimmed.length < minLength) return null;
  const content =
    typeof children === "function"
      ? children({ query: trimmed, pending, error })
      : children;
  return createElement(
    "div",
    {
      role: "option",
      "data-part": "create",
      ...rest,
      onClick: (e: React.MouseEvent<HTMLDivElement>) => {
        if (onCreate) {
          try {
            const res = onCreate(trimmed);
            if (res && typeof (res as Promise<unknown>).then === "function") {
              setPending(true);
              setError(undefined);
              (res as Promise<unknown>).then(
                () => setPending(false),
                (err) => {
                  setPending(false);
                  setError(err);
                },
              );
            }
          } catch (err) {
            setError(err);
          }
        }
        onClick?.(e);
      },
    },
    content,
  );
}

export function ComboboxContent({
  children,
  side: _s,
  align: _a,
  sideOffset: _so,
  alignOffset: _ao,
  collisionPadding: _cp,
  collisionBoundary: _cb,
  anchor: _an,
  keepMounted: _km,
  ...dom
}: ComponentPropsWithoutRef<"div"> &
  PopupPlacementProps & {
    readonly anchor?: Element | null | undefined;
    readonly keepMounted?: boolean | undefined;
  }): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  if (scope !== null && !scope.open && !_km) return null;
  return createElement("div", { "data-part": "content", ...dom }, children);
}

export function ComboboxList({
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
  const scope = useContext(ComboboxCompoundScopeContext);
  const content =
    typeof children === "function"
      ? children({
          items: scope?.items ?? [],
          highlightedValue: scope?.activeValue,
        })
      : children;
  return createElement("div", { role: "listbox", "data-part": "list", ...rest }, content);
}

export function ComboboxEmpty({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly empty: boolean;
        readonly loading: boolean;
        readonly count: number;
        readonly query: string;
        readonly status: string;
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const empty = (scope?.matchingCount ?? 0) === 0;
  if (typeof children === "function") {
    const content = children({
      empty,
      loading: scope?.status === "loading",
      count: scope?.matchingCount ?? 0,
      query: scope?.query ?? "",
      status: scope?.status ?? "idle",
    });
    if (content === null || content === undefined || content === false) return null;
    return createElement("div", { "data-part": "empty", ...rest }, content);
  }
  if (scope !== null && !empty) return null;
  return createElement("div", { "data-part": "empty", ...rest }, children);
}

type ComboboxValueState = {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly label: string;
  readonly labels: readonly string[];
  readonly placeholder: boolean;
};

export function ComboboxValue({
  placeholder,
  maxLabels,
  getMoreLabel,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly placeholder?: string | undefined;
  readonly maxLabels?: number | undefined;
  readonly getMoreLabel?: ((count: number) => string) | undefined;
  readonly children?: ReactNode | ((state: ComboboxValueState) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const values = scope?.values ?? [];
  const labels = scope?.labels ?? [];
  const fullLabel = labels.join(", ");
  const truncatedLabel =
    maxLabels !== undefined && labels.length > maxLabels
      ? `${labels.slice(0, maxLabels).join(", ")} ${getMoreLabel ? getMoreLabel(labels.length - maxLabels) : `+${labels.length - maxLabels}`}`
      : fullLabel;
  const state: ComboboxValueState = {
    value: scope?.multiple ? values : scope?.value,
    values,
    label: truncatedLabel,
    labels,
    placeholder: values.length === 0,
  };
  const content =
    typeof children === "function"
      ? children(state)
      : children ?? (values.length > 0 ? truncatedLabel : placeholder);
  return createElement("span", { "data-part": "value", ...rest }, content);
}

export function ComboboxChips(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "chips", ...props });
}

export function ComboboxChip({
  value,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & { readonly value?: string | undefined }): ReactNode {
  return createElement(
    ComboboxChipScopeContext.Provider,
    { value: value === undefined ? null : { value } },
    createElement("span", { "data-part": "chip", ...rest }, children),
  );
}

export function ComboboxChipRemove({
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const chip = useContext(ComboboxChipScopeContext);
  return createElement(
    "button",
    {
      type: "button",
      "data-part": "chip-remove",
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        if (chip && scope) scope.removeValue(chip.value);
        onClick?.(e);
      },
    },
    children ?? "\u00d7",
  );
}

export function ComboboxItem({
  value,
  label: labelProp,
  keywords,
  index: _index,
  disabled = false,
  render,
  onSelect,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect" | "children"> & {
  readonly value: string;
  readonly label?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly index?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly render?:
    | ReactElement
    | RenderProp<
        PartElementProps<{ readonly selected: boolean; readonly highlighted: boolean; readonly disabled: boolean; readonly maxReached: boolean }>,
        { readonly selected: boolean; readonly highlighted: boolean; readonly disabled: boolean; readonly maxReached: boolean }
      >
    | undefined;
  readonly onSelect?: ((value: string) => void) | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly selected: boolean; readonly highlighted: boolean; readonly disabled: boolean; readonly maxReached: boolean }) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const textLabel =
    labelProp ?? (typeof children === "function" ? value : nodeText(children) || value);
  useEffect(() => {
    if (scope === null) return;
    return scope.registerItem(value, textLabel, keywords, disabled);
  }, [scope?.registerItem, value, textLabel, keywords, disabled]);

  if (scope !== null && scope.query) {
    const matches = scope.filter(
      { value, label: textLabel, ...(keywords ? { keywords } : {}) },
      scope.query,
    );
    if (!matches) return null;
  }

  const selected = scope !== null && scope.values.includes(value);
  const highlighted = scope !== null && scope.activeValue === value;
  const limitReached =
    scope !== null &&
    scope.multiple &&
    scope.maxSelected !== undefined &&
    scope.values.length >= scope.maxSelected &&
    !selected;
  const effectiveDisabled = disabled || limitReached;
  const itemState = { selected, highlighted, disabled: effectiveDisabled, maxReached: limitReached };
  const body = typeof children === "function" ? children(itemState) : children;

  const elementProps: Record<string, unknown> = {
    role: "option",
    "data-part": "option",
    "data-value": value,
    "aria-selected": selected ? "true" : "false",
    "data-selected": selected ? "" : undefined,
    "data-highlighted": highlighted ? "" : undefined,
    "aria-disabled": effectiveDisabled ? "true" : undefined,
    "data-disabled": effectiveDisabled ? "" : undefined,
    ...rest,
    onPointerMove: () => {
      if (scope !== null && !effectiveDisabled && scope.activeValue !== value) {
        scope.setActiveValue(value);
      }
    },
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      if (!effectiveDisabled) {
        scope?.toggleValue(value);
        onSelect?.(value);
      }
      onClick?.(e);
    },
  };

  let rendered: ReactNode;
  if (render !== undefined) {
    if (typeof render === "function") {
      rendered = render(elementProps as never, itemState);
    } else if (isValidElement(render)) {
      rendered = cloneElement(render as ReactElement<Record<string, unknown>>, elementProps, body);
    } else {
      rendered = createElement("div", elementProps, body);
    }
  } else {
    rendered = createElement("div", elementProps, body);
  }

  return createElement(
    ComboboxItemScopeContext.Provider,
    { value: { value, label: textLabel, selected } },
    rendered,
  );
}

export function ComboboxItemText({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly segments: readonly { readonly text: string; readonly match: boolean }[];
      }) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const item = useContext(ComboboxItemScopeContext);
  const label = item?.label ?? "";
  const content =
    typeof children === "function"
      ? children({ segments: buildMatchSegments(label, scope?.query ?? "") })
      : children ?? label;
  return createElement("span", { "data-part": "label", ...rest }, content);
}

export function ComboboxItemIndicator({
  render,
  keepMounted = false,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly keepMounted?: boolean | undefined;
  readonly render?:
    | RenderProp<PartElementProps<{ readonly selected: boolean }>, { readonly selected: boolean }>
    | undefined;
}): ReactNode {
  const item = useContext(ComboboxItemScopeContext);
  const selected = Boolean(item?.selected);
  if (render !== undefined) {
    const props = {
      "data-part": "indicator",
      "aria-hidden": "true",
      ...(selected ? { "data-selected": "" } : {}),
      ...rest,
    };
    return typeof render === "function" ? render(props as never, { selected }) : render;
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

export function ComboboxItemIcon({
  mirror: _mirror,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly mirror?: boolean | undefined;
}): ReactNode {
  return createElement("span", { "data-part": "icon", "aria-hidden": "true", ...rest }, children);
}

export function ComboboxValueIcon({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  return createElement("span", { "data-part": "value-icon", "aria-hidden": "true", ...rest }, children);
}

export function ComboboxChipsOverflow({
  count: countProp,
  render,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly count?: number | undefined;
  readonly render?:
    | ((
        props: ComponentPropsWithoutRef<"span">,
        state: { readonly count: number; readonly labels: readonly string[] },
      ) => ReactNode)
    | undefined;
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const labels = scope?.labels ?? [];
  const count = countProp ?? labels.length;
  if (render !== undefined) {
    return render({ "data-part": "chips-overflow", ...rest } as ComponentPropsWithoutRef<"span">, {
      count,
      labels,
    });
  }
  return createElement("span", { "data-part": "chips-overflow", ...rest }, children);
}

export function ComboboxGroup({
  label: _label,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  return createElement("div", { role: "group", "data-part": "group", ...rest }, children);
}

export function ComboboxGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "label", "data-scope": "group", ...props });
}

export function ComboboxSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-part": "separator", ...props });
}

export function ComboboxSelectAll({
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: { readonly checked: boolean; readonly indeterminate: boolean }) => ReactNode);
}): ReactNode {
  const scope = useContext(ComboboxCompoundScopeContext);
  const checked = Boolean(scope && scope.values.length > 0 && scope.values.length >= scope.matchingCount);
  const indeterminate = Boolean(
    scope && scope.values.length > 0 && scope.values.length < scope.matchingCount,
  );
  const content =
    typeof children === "function" ? children({ checked, indeterminate }) : children ?? "Select all";
  return createElement(
    "div",
    {
      role: "option",
      "data-part": "select-all",
      ...rest,
      onClick: (e: React.MouseEvent<HTMLDivElement>) => {
        scope?.selectAllValues();
        onClick?.(e);
      },
    },
    content,
  );
}

export {
  ComboboxRoot,
  ComboboxIcon,
  ComboboxIndicator,
} from "./combobox-parts";
export type { ComboboxRootProps } from "./combobox-parts";
