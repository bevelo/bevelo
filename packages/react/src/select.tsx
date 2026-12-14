import { ListItems, type ListParts } from "./list-items";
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
  useId,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, MouseEvent, ReactElement, ReactNode, Ref } from "react";
import {
  comboboxValueText,
  createDetails,
  lastPressWasScreenReader,
  resolvePlacement,
  selectPrimitive,
} from "@bevelo/core";
import { announce } from "@bevelo/dom";
import type {
  ChangeDetails,
  IndexedOption,
  ListboxOption,
  OptionSection,
  Placement,
  PopupPlacementProps,
  PrimitiveSelectApi,
  PrimitiveSelectOptions,
  PrimitiveSelectState,
  PrimitiveSelectValueChange,
  SelectChangeReason,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartHandle } from "./headless";
import { PortalTargetProvider } from "./portal-context";
import { useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import {
  asDecoration,
  asItemIcon,
  assignRef,
  buildMatchSegments,
  definedProps,
  iconNode,
  markSegments,
  nodeText,
  renderMirrorIcon,
  useOpenChangeComplete,
} from "./compound-helpers";
import type { ListDataItem } from "./compound-helpers";
import {
  normalizeValueProp,
  optionKey,
  optionLabel,
  originalValue,
  originalValues,
  renderOptionSections,
} from "./option-rows";
import { useAnnounce, useCollection, useCollectionItem, usePresence } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";
import type { ListData } from "./listbox";
import { COUNT_ANNOUNCE_DELAY, LOAD_MORE_THRESHOLD, defaultCountLabel } from "./list-field";
import { useLoadMore } from "./load-more";
import type { LoadMore } from "./load-more";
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
  getValue(): unknown;
};

export type SelectProps = PopupPlacementProps & {
  value?: string | readonly string[] | null | undefined;
  defaultValue?: string | readonly string[] | null | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  invalid?: boolean | undefined;
  label?: string | undefined;
  /** The options as data. With parts, a content part with no children renders them. */
  options?: readonly ListboxOption[] | ListData | undefined;
  /** What a searchable list shows while its search is empty, like recent choices. */
  emptyOptions?: ListData | undefined;
  placeholder?: string | undefined;
  clearable?: boolean | undefined;
  searchable?: boolean | undefined;
  /** Whether the search field filters the options; false leaves them to the host. */
  filter?: boolean | undefined;
  /** Keeps focus on the trigger while the list is open, which names the active option with aria-activedescendant. */
  virtualFocus?: boolean | undefined;
  selectAll?: boolean | undefined;
  /** Reports the search field's text as it changes. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Asks for the next page when the highlight reaches the last option or the list is scrolled near its end. Pass `undefined` on the last page. Needs composed parts. */
  onLoadMore?: (() => void | Promise<void>) | undefined;
  /** The status row shown at the end of the list while `onLoadMore` is pending. */
  loadingMoreLabel?: string | undefined;
  /** Says how many options match once a search pauses. Defaults to "1 result" and "2 results". */
  getCountLabel?: ((count: number) => string) | undefined;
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
  /** Names an option's string identity. Defaults to the value, or an object's `id`/`value`. */
  itemToValue?: ((value: unknown) => string) | undefined;
  /** Shows an option's label. Defaults to the item's label. */
  itemToLabel?: ((value: unknown) => string) | undefined;
  onOpenChange?: ((open: boolean, details: ChangeDetails<SelectChangeReason>) => void) | undefined;
  /** Reports a controlled open change once its render has settled. */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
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
const NO_ITEMS: ListData = [];

interface CarrierProps {
  readonly handle: Handle;
  readonly index: number;
}

/** One hidden form input per selected value; a component keeps its hook order. */
function SelectCarrier(props: CarrierProps): ReactNode {
  return usePart(props.handle, "carrier", {}, undefined, { index: props.index });
}

/** The form carrier a select shows even when the host gives it no name. */
function SelectFormInput(props: {
  readonly values: readonly string[];
  readonly name: string | undefined;
}): ReactNode {
  if (props.name !== undefined && props.name !== "") {
    return null;
  }
  return createElement("textarea", {
    "aria-hidden": "true",
    tabIndex: -1,
    "data-part": "form-input",
    "data-slot": "select-form-input",
    defaultValue: props.values.join(", "),
    style: {
      position: "absolute",
      width: 1,
      height: 1,
      padding: 0,
      border: 0,
      overflow: "hidden",
      clipPath: "inset(50%)",
      whiteSpace: "nowrap",
      pointerEvents: "none",
    },
  });
}

/** What the content part says about where the list goes. */
type ContentPlacement = PopupPlacementProps & { readonly alignItemWithTrigger?: boolean | undefined };

interface SelectCompoundScope {
  readonly register: RegisterEntry<ListboxOption>;
  readonly setContentPlacement: (placement: ContentPlacement | undefined) => void;
  readonly handle: Handle;
  readonly state: SelectPartState;
  readonly placeholder: string;
  readonly status: string;
  /** The rows on show, as list data: grouped, and filtered by the search. */
  readonly items: ListData;
  /** How many options are on show. */
  readonly count: number;
  readonly indexByValue: Map<string, number>;
  readonly labelByValue: Map<string, string>;
  /** The host's original value for each normalized key, for change reports. */
  readonly originals: ReadonlyMap<string, unknown>;
  readonly itemToValue: ((value: unknown) => string) | undefined;
  readonly itemToLabel: ((value: unknown) => string) | undefined;
  /** What each option put in its icon part, for the trigger to show. */
  readonly iconByValue: Map<string, ReactNode>;
  readonly triggerRef: { current: HTMLButtonElement | null };
  readonly containerElement: HTMLElement | DocumentFragment | undefined;
  readonly triggerId: string;
  readonly labelId: string | undefined;
  /** Whether the host placed its own `SelectList`, which is then the listbox. */
  readonly ownList: boolean;
  readonly announceLabel: () => () => void;
  readonly announceList: () => () => void;
  readonly announceInput: () => () => void;
  readonly announceSelectAll: () => () => void;
  readonly announceClear: () => () => void;
  /** Records whether the last press on the trigger was a screen reader's tap, which moves focus into the list. */
  readonly setTapFocus: (tapped: boolean) => void;
  readonly loadMore: LoadMore;
  readonly loadingMoreLabel: string;
}
const SelectCompoundContext = createContext<SelectCompoundScope | null>(null);
const SelectItemStateContext = createContext<{ selected: boolean } | null>(null);
const SelectExternalTriggerContext = createContext<boolean>(false);
/** The label of the group an item sits in, as the walk reads it. */
const SelectGroupLabelContext = createContext<string | undefined>(undefined);
/** The id a group's label takes, which names the group. */
const SelectGroupIdContext = createContext<string | undefined>(undefined);
/**
 * Whether the parts render only to make their items known: while the list is
 * closed, the content renders its children hidden, and each item renders a
 * marker that registers it, so the trigger has the labels and typing on it
 * reaches the items before the list has been on the page.
 */
const SelectCollectingContext = createContext(false);

function selectGroupLabel(label: unknown, children: ReactNode): string | undefined {
  if (typeof label === "string") return label;
  const arr = Array.isArray(children) ? children : [children];
  const lbl = arr.find((k) => isValidElement(k) && k.type === SelectGroupLabel);
  return isValidElement(lbl) ? nodeText((lbl.props as { children?: ReactNode }).children) : undefined;
}

function selectEntry(
  props: Record<string, unknown>,
  group: string | undefined,
  itemToValue?: ((value: unknown) => string) | undefined,
  itemToLabel?: ((value: unknown) => string) | undefined,
  originals?: Map<string, unknown>,
): ListboxOption {
  const explicitLabel = typeof props["label"] === "string" ? props["label"] : undefined;
  const text =
    explicitLabel ??
    (typeof props["textValue"] === "string"
      ? props["textValue"]
      : typeof props["children"] === "function"
        ? ""
        : nodeText(props["children"] as ReactNode));
  const raw = props["value"];
  // An object value is identified by `itemToValue`, or by its own `id`/`value`.
  const value = raw === undefined ? text : optionKey(raw, itemToValue);
  const label = optionLabel(raw, text, text || value, itemToLabel) || value;
  if (originals !== undefined && raw !== undefined && !originals.has(value)) {
    originals.set(value, raw);
  }
  return {
    value,
    label,
    ...(props["disabled"] === true ? { disabled: true } : {}),
    ...(group ? { group } : {}),
  };
}

/** List data as the primitive's options: groups name their rows' `group`. */
function dataOptions(
  items: ListData,
  itemToValue?: ((value: unknown) => string) | undefined,
  itemToLabel?: ((value: unknown) => string) | undefined,
  originals?: Map<string, unknown>,
): ListboxOption[] {
  const options: ListboxOption[] = [];
  const add = (entry: ListDataItem, group: string | undefined): void => {
    if (typeof entry === "string") {
      if (originals !== undefined && !originals.has(entry)) originals.set(entry, entry);
      options.push({ value: entry, label: entry, ...(group ? { group } : {}) });
      return;
    }
    const record = entry as Record<string, unknown>;
    if ("value" in record) {
      const raw = record["value"];
      const value = optionKey(raw, itemToValue);
      const label = optionLabel(raw, record["label"], value, itemToLabel);
      if (originals !== undefined && !originals.has(value)) originals.set(value, raw);
      const { type: _type, ...option } = record;
      const inGroup = group ?? record["group"];
      options.push({
        ...(option as unknown as ListboxOption),
        value,
        label,
        ...(typeof inGroup === "string" ? { group: inGroup } : {}),
      });
      return;
    }
    if (record["type"] === "group" && "items" in record && Array.isArray(record["items"])) {
      const label = typeof record["label"] === "string" ? record["label"] : undefined;
      for (const child of record["items"] as readonly ListDataItem[]) add(child, label);
    }
  };
  for (const entry of items) add(entry, undefined);
  return options;
}

/** The rows on show as list data, grouped as the primitive groups them. */
function sectionData(
  sections: readonly OptionSection[],
  originals?: ReadonlyMap<string, unknown>,
): ListData {
  const row = (entry: IndexedOption): Extract<ListDataItem, { readonly value: string }> => ({
    // The rows the host sees keep its own values, so composed items can name
    // them through `itemToValue` exactly as the host declared them.
    value: (originals?.get(entry.option.value) ?? entry.option.value) as string,
    label: entry.option.label,
    ...(entry.option.disabled === undefined ? {} : { disabled: entry.option.disabled }),
  });
  return sections.flatMap((section): ListDataItem[] =>
    section.group === undefined
      ? section.options.map(row)
      : [{ type: "group", label: section.group, items: section.options.map(row) }],
  );
}

/** What the root's walk finds among its children. */
interface SelectWalk {
  readonly options: ListboxOption[];
  readonly icons: Map<string, ReactNode>;
  /** The host's original value for each normalized key the walk found. */
  readonly originals: Map<string, unknown>;
  readonly searchable: boolean;
  readonly ownList: boolean;
  readonly selectAll: boolean;
}

/**
 * Reads the options, and which parts the host placed, from the children. A
 * render function of the content or the list is called with the data, so the
 * items it returns count before the list has ever been on the page.
 */
function walkSelect(
  children: ReactNode,
  items: ListData,
  itemToValue?: ((value: unknown) => string) | undefined,
  itemToLabel?: ((value: unknown) => string) | undefined,
): SelectWalk {
  const options: ListboxOption[] = [];
  const icons = new Map<string, ReactNode>();
  const originals = new Map<string, unknown>();
  let searchable = false;
  let ownList = false;
  let selectAll = false;
  const listState = { items, highlightedValue: undefined };
  const walk = (node: ReactNode, groupLabel?: string): void => {
    if (Array.isArray(node)) {
      for (const c of node) walk(c as ReactNode, groupLabel);
      return;
    }
    if (!isValidElement(node)) return;
    const el = node as ReactElement<Record<string, unknown>>;
    const kids = el.props["children"];
    if (el.type === SelectInput) {
      searchable = true;
      return;
    }
    if (el.type === SelectSelectAll) {
      selectAll = true;
      return;
    }
    if (el.type === SelectList) {
      ownList = true;
    }
    if (el.type === SelectList && typeof kids === "function") {
      walk((kids as (state: typeof listState) => ReactNode)(listState), groupLabel);
      return;
    }
    if (el.type === SelectGroup) {
      walk(kids as ReactNode, selectGroupLabel(el.props["label"], kids as ReactNode));
      return;
    }
    if (el.type === SelectItem) {
      const entry = selectEntry(el.props, groupLabel, itemToValue, itemToLabel, originals);
      options.push(entry);
      const icon = iconNode(kids as ReactNode);
      if (icon !== undefined) icons.set(entry.value, icon);
      return;
    }
    if (kids !== undefined && typeof kids !== "function") {
      walk(kids as ReactNode, groupLabel);
    }
  };
  walk(children);
  return { options, icons, originals, searchable, ownList, selectAll };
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

function SelectCompound(props: SelectProps): ReactNode {
  const {
    value,
    defaultValue,
    multiple = false,
    disabled = false,
    readOnly = false,
    invalid = false,
    label = "",
    options: optionsProp,
    emptyOptions,
    itemToValue,
    itemToLabel,
    placeholder = "Select",
    clearable = false,
    searchable: searchableProp = false,
    filter,
    virtualFocus = false,
    selectAll: selectAllProp = false,
    onQueryChange,
    onLoadMore,
    loadingMoreLabel,
    getCountLabel,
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
    offset,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    container,
    open,
    defaultOpen,
    onOpenChange,
    onClear,
    id,
    onChange: onChangeProp,
    onOpenChangeComplete,
    className,
    style,
    render,
    ref,
    controller,
    children,
    ...element
  } = props;

  const dataProp = optionsProp;
  // While the search is empty and open, `emptyOptions` stand in for the options.
  const [showEmpty, setShowEmpty] = useState(false);
  // A screen reader's tap on the trigger opens the list with focus in it: the options take real focus.
  const [tapFocus, setTapFocus] = useState(false);
  const data: ListData | undefined =
    showEmpty && emptyOptions !== undefined ? emptyOptions : (dataProp as ListData | undefined);
  const walked = useMemo(
    () => walkSelect(children, data ?? NO_ITEMS, itemToValue, itemToLabel),
    [children, data, itemToValue, itemToLabel],
  );
  const given = useMemo(() => {
    if (data === undefined) return undefined;
    const originals = new Map<string, unknown>();
    return { options: dataOptions(data, itemToValue, itemToLabel, originals), originals };
  }, [data, itemToValue, itemToLabel]);
  const collection = useCollection(given?.options ?? walked.options);
  const resolvedOptions = given?.options ?? collection.items;
  // Every key the host handed over maps back to its original value, so a
  // callback still sees the objects it passed in.
  const originals = useMemo(() => {
    const map = new Map<string, unknown>(walked.originals);
    if (given !== undefined) {
      for (const [key, value] of given.originals) map.set(key, value);
    }
    return map;
  }, [walked, given]);
  const primitiveValue = useMemo(
    () => normalizeValueProp(value, itemToValue) as string | readonly string[] | null | undefined,
    [value, itemToValue],
  );
  const resolvedDefaultValue = useMemo(
    () =>
      defaultValue === null
        ? undefined
        : (normalizeValueProp(defaultValue, itemToValue) as string | readonly string[] | undefined),
    [defaultValue, itemToValue],
  );

  const labelPresence = usePresence();
  const listPresence = usePresence();
  const inputPresence = usePresence();
  const selectAllPresence = usePresence();
  const clearPresence = usePresence();
  const searchable = searchableProp || walked.searchable || inputPresence.present;

  // `SelectContent`'s placement props win over the root's, prop by prop.
  const [contentPlacement, setContentPlacement] = useState<ContentPlacement | undefined>(undefined);
  const resolved = resolvePlacement({
    placement: contentPlacement?.side !== undefined || contentPlacement?.align !== undefined ? undefined : placementProp,
    side: contentPlacement?.side ?? side,
    align: contentPlacement?.align ?? align,
    offset: contentPlacement?.offset ?? offset,
    alignOffset: contentPlacement?.alignOffset ?? alignOffset,
    padding: contentPlacement?.padding ?? padding,
    boundary: contentPlacement?.boundary ?? boundary,
    defaultPlacement: "bottom-start",
    defaultOffset: 8,
  });

  // The primitive reports normalized keys; the host that passed objects hears
  // the same objects back.
  const reportChange = useMemo<PrimitiveSelectValueChange | undefined>(() => {
    const handler = onChangeProp;
    if (handler === undefined) return undefined;
    return (next, details) => {
      const mapped =
        next === null
          ? null
          : Array.isArray(next)
            ? originalValues(next, originals)
            : originalValue(next, originals);
      (handler as (value: unknown, details: unknown) => void)(mapped, details);
    };
  }, [onChangeProp, originals]);
  // The sibling kit reads `details.reason` from an open report; the primitive
  // reports the transition without details, so the adapter supplies them to a
  // handler that declares a second parameter.
  const reportOpenChange = useMemo(() => {
    if (onOpenChange === undefined) return undefined;
    const handler = onOpenChange as (
      open: boolean,
      details?: ChangeDetails<SelectChangeReason>,
    ) => void;
    return (next: boolean): void => {
      if (handler.length >= 2) {
        handler(next, createDetails<SelectChangeReason>({ reason: "imperative" }));
      } else {
        handler(next);
      }
    };
  }, [onOpenChange]);

  const handle = usePrimitive(selectPrimitive, definedProps({
    value: primitiveValue,
    defaultValue: resolvedDefaultValue,
    multiple,
    disabled,
    readOnly,
    invalid,
    label,
    options: resolvedOptions,
    placeholder,
    clearable: clearable || clearPresence.present,
    searchable,
    filter,
    virtualFocus,
    listFocus: tapFocus,
    alignItemWithTrigger: contentPlacement?.alignItemWithTrigger === true,
    selectAll: selectAllProp || walked.selectAll || selectAllPresence.present,
    status,
    indicator,
    valueIcon,
    name,
    form,
    required,
    placement: resolved.placement,
    offset: resolved.offset ?? 8,
    alignOffset: resolved.alignOffset,
    padding: resolved.padding,
    boundary: resolved.boundary,
    arrow,
    arrowPadding,
    open,
    defaultOpen,
    onChange: reportChange,
    onOpenChange: reportOpenChange,
    onClear,
    id,
  }) as Partial<PrimitiveSelectOptions>);

  const api = handle.api;
  const state = handle.state as unknown as SelectPartState;
  useOpenChangeComplete(state.open, onOpenChangeComplete);
  const nextShowEmpty = searchable && emptyOptions !== undefined && state.open && state.query === "";
  useIsomorphicLayoutEffect(() => {
    if (nextShowEmpty !== showEmpty) setShowEmpty(nextShowEmpty);
  });
  useSelectReports(state, onHighlight, onQueryChange);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!state.open) setTapFocus(false);
  }, [state.open]);
  const more = useLoadMore({
    onLoadMore,
    rows: resolvedOptions.length,
    query: state.query,
    open: state.open,
    blocked: disabled || readOnly,
  });
  const countLabel = useRef(getCountLabel);
  countLabel.current = getCountLabel;
  const controllerApi = useMemo<SelectApi>(
    () => ({
      ...api,
      focus: () => triggerRef.current?.focus(),
      setValue: (next) => {
        if (next === null) api.clear();
        else if (typeof next === "string") api.select(optionKey(next, itemToValue));
        else if (next.length > 0) api.select(optionKey(next[0]!, itemToValue));
      },
      getValue: () => {
        const current = api.value();
        if (current === undefined) return undefined;
        return Array.isArray(current)
          ? originalValues(current, originals)
          : originalValue(current, originals);
      },
    }),
    [api, itemToValue, originals],
  );
  useControllerAttach(controller, controllerApi);

  const sections = api.sections() as readonly OptionSection[];
  const shownCount = sections.reduce((total, section) => total + section.options.length, 0);
  // Once a search pauses, the count of matches is announced, unless a status part says it.
  const counting = state.open && state.query !== "" && status === undefined;
  useEffect(() => {
    if (!counting) return;
    const timer = setTimeout(() => {
      if (shownCount > 0) announce((countLabel.current ?? defaultCountLabel)(shownCount));
    }, COUNT_ANNOUNCE_DELAY);
    return () => clearTimeout(timer);
  }, [counting, state.query, shownCount]);
  // The highlight on the last option asks for the next page.
  useIsomorphicLayoutEffect(() => {
    if (!state.open || state.activeValue === undefined) return;
    const values = sections.flatMap((section) =>
      section.options.filter((entry) => entry.option.disabled !== true).map((entry) => entry.option.value),
    );
    if (values[values.length - 1] === state.activeValue) more.request();
    // Only a move of the highlight asks; rows arriving do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.activeValue]);
  const indexByValue = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sections) {
      for (const entry of s.options) {
        map.set(entry.option.value, entry.index);
      }
    }
    return map;
  }, [sections]);
  const labelByValue = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of resolvedOptions) map.set(option.value, option.label);
    for (const option of dataProp === undefined ? [] : dataOptions(dataProp as ListData, itemToValue, itemToLabel)) {
      if (!map.has(option.value)) map.set(option.value, option.label);
    }
    return map;
  }, [resolvedOptions, dataProp, itemToValue, itemToLabel]);
  const contextItems = useMemo(() => sectionData(sections, originals), [sections, originals]);
  const resolvedContainer = typeof container === "function" ? container() : container;
  const containerElement = resolvedContainer === null ? undefined : resolvedContainer;
  const carriers = state.values.map((v, index) => (
    <SelectCarrier key={"carrier:" + v + ":" + String(index)} handle={handle} index={index} />
  ));
  const instanceId = api.instanceId();
  const validity = usePart(handle, "validity");
  const contextStatus = status ?? "idle";
  const contextOwnList = walked.ownList || listPresence.present;
  const contextTriggerId = instanceId + "-trigger";
  const contextLabelId = labelPresence.present ? instanceId + "-label" : undefined;
  const contextLoadingMoreLabel = loadingMoreLabel ?? "Loading more\u2026";
  const contextValue = useMemo(
    () => ({
      handle,
      state,
      placeholder,
      status: contextStatus,
      items: contextItems,
      count: shownCount,
      indexByValue,
      labelByValue,
      originals,
      itemToValue,
      itemToLabel,
      iconByValue: walked.icons,
      triggerRef,
      containerElement,
      register: collection.register,
      setContentPlacement,
      triggerId: contextTriggerId,
      labelId: contextLabelId,
      ownList: contextOwnList,
      announceLabel: labelPresence.announce,
      announceList: listPresence.announce,
      announceInput: inputPresence.announce,
      announceSelectAll: selectAllPresence.announce,
      announceClear: clearPresence.announce,
      setTapFocus,
      loadMore: more,
      loadingMoreLabel: contextLoadingMoreLabel,
    }),
    [
      handle,
      state,
      placeholder,
      contextStatus,
      contextItems,
      shownCount,
      indexByValue,
      labelByValue,
      originals,
      itemToValue,
      itemToLabel,
      walked.icons,
      containerElement,
      collection.register,
      setContentPlacement,
      contextTriggerId,
      contextLabelId,
      contextOwnList,
      labelPresence.announce,
      listPresence.announce,
      inputPresence.announce,
      selectAllPresence.announce,
      clearPresence.announce,
      more,
      contextLoadingMoreLabel,
    ],
  );

  return createElement(
    PortalTargetProvider,
    { container: containerElement },
    createElement(
      SelectCompoundContext.Provider,
      { value: contextValue },
      usePart<SelectPartState>(
        handle,
        "root",
        {
          ...element,
          className,
          style,
          ref,
          children: createElement(Fragment, null, children, carriers, validity, createElement(SelectFormInput, { values: state.values, name: props.name })),
        },
        render,
      ),
    ),
  );
}

export function Select(props: SelectProps): ReactNode {
  if (props.children !== undefined) {
    return createElement(SelectCompound, props);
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
    emptyOptions: _emptyOptions,
    itemToValue,
    itemToLabel,
    filter,
    virtualFocus = false,
    placeholder = "Select",
    clearable = false,
    searchable = false,
    selectAll = false,
    onQueryChange,
    onLoadMore: _lm,
    loadingMoreLabel: _lml,
    getCountLabel: _gcl,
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
    offset,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    container,
    open,
    defaultOpen,
    onChange: onChangeProp,
    onOpenChange,
    onOpenChangeComplete,
    onClear,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const optionsProp = options;
  const normalized = useMemo(() => {
    if (optionsProp === undefined) {
      return { options: EMPTY_OPTIONS as readonly ListboxOption[], originals: new Map<string, unknown>() };
    }
    const originals = new Map<string, unknown>();
    return {
      options: dataOptions(optionsProp as ListData, itemToValue, itemToLabel, originals),
      originals,
    };
  }, [optionsProp, itemToValue, itemToLabel]);
  const resolvedOptions = normalized.options;
  const primitiveValue = useMemo(
    () => normalizeValueProp(value, itemToValue) as string | readonly string[] | null | undefined,
    [value, itemToValue],
  );
  const resolvedDefaultValue = useMemo(
    () =>
      defaultValue === null
        ? undefined
        : (normalizeValueProp(defaultValue, itemToValue) as string | readonly string[] | undefined),
    [defaultValue, itemToValue],
  );
  const reportChange = useMemo<PrimitiveSelectValueChange | undefined>(() => {
    const handler = onChangeProp;
    if (handler === undefined) return undefined;
    return (next, details) => {
      const mapped =
        next === null
          ? null
          : Array.isArray(next)
            ? originalValues(next, normalized.originals)
            : originalValue(next, normalized.originals);
      (handler as (value: unknown, details: unknown) => void)(mapped, details);
    };
  }, [onChangeProp, normalized.originals]);
  const reportOpenChange = useMemo(() => {
    if (onOpenChange === undefined) return undefined;
    const handler = onOpenChange as (
      open: boolean,
      details?: ChangeDetails<SelectChangeReason>,
    ) => void;
    return (next: boolean): void => {
      if (handler.length >= 2) {
        handler(next, createDetails<SelectChangeReason>({ reason: "imperative" }));
      } else {
        handler(next);
      }
    };
  }, [onOpenChange]);

  const resolved = resolvePlacement({
    placement: placementProp,
    side,
    align,
    offset,
    alignOffset,
    padding,
    boundary,
    defaultPlacement: "bottom",
    defaultOffset: 8,
  });
  const placement = resolved.placement;
  const resolvedOffset = resolved.offset ?? 8;

  const handle = usePrimitive(selectPrimitive, definedProps({
    value: primitiveValue,
    defaultValue: resolvedDefaultValue,
    multiple,
    disabled,
    readOnly,
    invalid,
    label,
    options: resolvedOptions,
    placeholder,
    clearable,
    searchable,
    filter,
    virtualFocus,
    selectAll,
    status,
    indicator,
    valueIcon,
    name,
    form,
    required,
    placement,
    offset: resolvedOffset,
    alignOffset,
    padding: resolved.padding,
    boundary: resolved.boundary,
    arrow,
    arrowPadding,
    open,
    defaultOpen,
    onChange: reportChange,
    onOpenChange: reportOpenChange,
    onClear,
    id,
  }) as Partial<PrimitiveSelectOptions>);

  const api = handle.api;
  const state = handle.state as unknown as SelectPartState;
  useOpenChangeComplete(state.open, onOpenChangeComplete);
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
          for (const item of next) api.select(optionKey(item, itemToValue));
          return;
        }
        api.select(optionKey(next, itemToValue));
      },
      getValue: () => {
        const current = state.value;
        if (current === null || current === undefined) return undefined;
        return typeof current === "string"
          ? originalValue(current, normalized.originals)
          : originalValues(current, normalized.originals);
      },
      focus: () => triggerRef.current?.focus(),
    }),
    [api, handle, itemToValue, normalized.originals],
  );
  useControllerAttach(controller, controllerApi);

  const selected = state.values;
  const selectedOption =
    selected.length === 1 ? resolvedOptions.find((option) => option.value === selected[0]) : undefined;
  const sections = api.sections() as readonly OptionSection[];

  const valueText = usePart(handle, "value", { children: state.text });
  const valueIconPart = usePart(
    handle,
    "icon",
    selectedOption?.icon === undefined
      ? {}
      : { children: descriptionNodes([selectedOption.icon]) },
    undefined,
    { scope: "value" },
  );
  const clearButton = usePart(handle, "clear", { children: "\u00d7" });
  const triggerButton = usePart(
    handle,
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

  const search = usePart(handle, "input", { onChange: noop }, undefined);
  const selectAllRow = usePart(handle, "all", { children: "Select all" });
  const carriers = selected.map((v, index) => (
    <SelectCarrier key={"carrier:" + v + ":" + String(index)} handle={handle} index={index} />
  ));
  const rows = renderOptionSections(handle, sections);
  const formInput = createElement(SelectFormInput, { values: selected, name: props.name });
  const listbox = usePart(handle, "listbox", {
    children: createElement(Fragment, null, selectAllRow, rows),
  });
  const statusRegion = usePart(handle, "status", { children: status });
  const resolvedContainer = typeof container === "function" ? container() : container;
  const containerElement = resolvedContainer === null ? undefined : resolvedContainer;
  const content = usePart(
    handle,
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
      handle,
      "root",
      {
        ...element,
        className,
        style,
        ref,
        children: createElement(Fragment, null, trigger, content, carriers, formInput),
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

type TriggerState = { readonly open: boolean; readonly disabled: boolean; readonly value: string | readonly string[] | null | undefined };

export function SelectTrigger({
  render,
  controller,
  onClick,
  className,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type" | "className"> & {
  readonly render?: RenderProp<PartElementProps<SelectPartState>, SelectPartState> | undefined;
  readonly controller?: Controller<SelectApi> | undefined;
  /** A class name, or a function of the trigger's state that returns one. */
  readonly className?: string | ((state: TriggerState) => string | undefined) | undefined;
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  if (scope === null) {
    const plainClass = typeof className === "function" ? className({ open: false, disabled: false, value: null }) : className;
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
            className: plainClass,
            onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
              (controller as { open?: () => void }).open?.();
              onClick?.(event);
            },
          },
          children,
        ),
      );
    }
    return SelectParts.SelectButtonPart({ render, children, onClick, className: plainClass, ...rest });
  }
  const triggerState: TriggerState = {
    open: scope.state.open,
    disabled: scope.state.disabled,
    value: scope.state.value,
  };
  return usePart(
    scope.handle,
    "button",
    {
      id: scope.triggerId,
      ...(scope.labelId === undefined ? {} : { "aria-labelledby": scope.labelId }),
      ...rest,
      className: typeof className === "function" ? className(triggerState) : className,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        scope.setTapFocus(lastPressWasScreenReader());
      },
      ref: (node: HTMLButtonElement | null) => {
        scope.triggerRef.current = node;
      },
      children,
    },
    render,
  );
}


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
    return SelectParts.SelectClearPart({ render, children, ...rest });
  }
  return createElement(ClearPart, { scope, host: { ...rest, children: children ?? "\u00d7" }, render });
}

/** The clear button of a composed select; it makes the select clearable while it is mounted. */
function ClearPart(props: {
  readonly scope: SelectCompoundScope;
  readonly host: Record<string, unknown>;
  readonly render: RenderProp<PartElementProps<SelectPartState>, SelectPartState> | undefined;
}): ReactNode {
  useAnnounce(props.scope.announceClear);
  return usePart(props.scope.handle, "clear", props.host, props.render);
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
    return SelectParts.SelectValuePart<SelectValueState>({ children, ...rest });
  }
  const hasSelection = scope.state.values.length > 0;
  const labels = scope.state.values.map((v) => scope.labelByValue.get(v) ?? v);
  const label = hasSelection ? comboboxValueText(labels, maxLabels, getMoreLabel) : "";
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
  return usePart(scope.handle, "value", {
    ...rest,
    "data-placeholder": !hasSelection ? "" : undefined,
    children: display,
  });
}

/** The listbox part around the rows, named by the select's label. */
function ListboxPart(props: { readonly scope: SelectCompoundScope; readonly host: Record<string, unknown> }): ReactNode {
  const { scope, host } = props;
  return usePart(scope.handle, "listbox", {
    ...(scope.labelId === undefined ? {} : { "aria-labelledby": scope.labelId }),
    ...host,
  });
}

/** The rows of a data select, as the primitive renders them. */
function DataRows({ scope }: { readonly scope: SelectCompoundScope }): ReactNode {
  return renderOptionSections(scope.handle, scope.handle.api.sections() as readonly OptionSection[]);
}

export function SelectContent({
  children,
  style,
  side,
  align,
  offset,
  alignOffset,
  padding,
  boundary,
  alignItemWithTrigger,
  ...domProps
}: Omit<ComponentPropsWithoutRef<"div">, "children"> &
  PopupPlacementProps & {
    /** Places the list so its selected item sits over the trigger. */
    readonly alignItemWithTrigger?: boolean | undefined;
    /** The rows, or a function of the list's data that returns them. */
    readonly children?:
      | ReactNode
      | ((state: {
          readonly items: ListData;
          readonly highlightedValue?: string | undefined;
        }) => ReactNode);
  }): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const setContentPlacement = scope?.setContentPlacement;
  useIsomorphicLayoutEffect(() => {
    if (setContentPlacement === undefined) return;
    const placement = { side, align, offset, alignOffset, padding, boundary, alignItemWithTrigger };
    if (Object.values(placement).every((entry) => entry === undefined || entry === false)) return;
    setContentPlacement(placement);
    return () => setContentPlacement(undefined);
  }, [setContentPlacement, side, align, offset, alignOffset, padding, boundary, alignItemWithTrigger]);
  if (scope === null) {
    const content =
      typeof children === "function"
        ? children({ items: NO_ITEMS, highlightedValue: undefined })
        : children;
    return SelectParts.SelectContentPart({ children: content, style, ...domProps });
  }
  // The sibling kit hands the content's rows as a function of its data; call
  // it here so a function child never reaches React as a child.
  const rendered =
    typeof children === "function"
      ? children({ items: scope.items, highlightedValue: scope.state.activeValue })
      : children;
  const body = children === undefined ? createElement(DataRows, { scope }) : rendered;
  if (!scope.state.open) {
    return children === undefined
      ? null
      : createElement(
          SelectCollectingContext.Provider,
          { value: true },
          createElement("div", { hidden: true, "data-slot": "select-collector" }, body),
        );
  }
  return createElement(ContentPart, { scope, domProps, style, body });
}

function ContentPart(props: {
  readonly scope: SelectCompoundScope;
  readonly domProps: Record<string, unknown>;
  readonly style: CSSProperties | undefined;
  readonly body: ReactNode;
}): ReactNode {
  const { scope, domProps, style, body } = props;
  const node = useRef<HTMLElement | null>(null);
  const requestMore = scope.loadMore.request;
  // A scroll near the end of the list asks for the next page. Scroll does not bubble, so it is captured.
  useIsomorphicLayoutEffect(() => {
    const el = node.current;
    if (el === null) return;
    const onScroll = (event: Event): void => {
      const target = event.target as HTMLElement | null;
      if (target === null || typeof target.scrollHeight !== "number") return;
      if (target.scrollHeight - target.scrollTop - target.clientHeight <= LOAD_MORE_THRESHOLD) requestMore();
    };
    el.addEventListener("scroll", onScroll, true);
    return () => el.removeEventListener("scroll", onScroll, true);
  }, [requestMore]);
  const loading = scope.loadMore.loading
    ? createElement("div", { "data-part": "loading", "data-slot": "select-loading" }, scope.loadingMoreLabel)
    : null;
  return usePart(
    scope.handle,
    "content",
    {
      ...domProps,
      ref: (el: HTMLElement | null) => {
        node.current = el;
        assignRef(domProps.ref as Ref<HTMLElement> | undefined, el);
      },
      style: style === undefined ? PANEL_STYLE : { ...PANEL_STYLE, ...style },
      children: scope.ownList
        ? createElement(Fragment, null, body, loading)
        : createElement(ListboxPart, { scope, host: { children: createElement(Fragment, null, body, loading) } }),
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
  className,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children" | "className"> & {
  readonly value: string;
  readonly index?: number | undefined;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly textValue?: string | undefined;
  readonly className?: string | ((state: SelectItemState) => string | undefined) | undefined;
  readonly render?: RenderProp<PartElementProps<SelectItemState>, SelectItemState> | undefined;
  readonly children?: ReactNode | ((state: SelectItemState) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const group = useContext(SelectGroupLabelContext);
  const collecting = useContext(SelectCollectingContext);
  // A host that passes object values names them through `itemToValue`; the
  // parts here are keyed by that string.
  const key = optionKey(value, scope?.itemToValue);
  const itemRef = useCollectionItem(
    scope?.register,
    selectEntry({ value, label, textValue, disabled, children }, group, scope?.itemToValue, scope?.itemToLabel),
  );
  if (scope === null) {
    return null;
  }
  if (collecting) return createElement("div", { ref: itemRef, hidden: true });
  const index = indexProp ?? scope.indexByValue.get(key);
  // An item the search filtered out, or that the root has not registered yet,
  // holds its place in document order with a hidden marker.
  if (index === undefined) return createElement("div", { ref: itemRef, hidden: true });
  const selected = scope.state.values.includes(key);
  const itemState: SelectItemState = {
    selected,
    disabled: Boolean(disabled),
    active: scope.state.activeValue === key,
  };
  const content = typeof children === "function" ? children(itemState) : children;
  return createElement(
    SelectItemStateContext.Provider,
    { value: selected ? SELECTED_TRUE : SELECTED_FALSE },
    createElement(OptionPart, {
      handle: scope.handle,
      index,
      host: {
        ...rest,
        className: typeof className === "function" ? className(itemState) : className,
        ref: itemRef,
        children: content,
      },
      render,
    }),
  );
}

type SelectItemState = { readonly selected: boolean; readonly disabled: boolean; readonly active: boolean };
const SELECTED_TRUE = { selected: true } as const;
const SELECTED_FALSE = { selected: false } as const;

/** An option part as its own component, so an item that has no index yet calls no part hooks. */
function OptionPart(props: {
  readonly handle: PartHandle;
  readonly index: number;
  readonly host: Record<string, unknown>;
  readonly render: RenderProp<PartElementProps<SelectItemState>, SelectItemState> | undefined;
}): ReactNode {
  return usePart(props.handle, "option", props.host, props.render, { index: props.index });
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
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
  readonly mirror?: boolean | undefined;
}): ReactNode {
  return renderMirrorIcon(mirror, rest as Record<string, unknown>, { "data-part": "icon" });
}
/** The chosen option's icon, beside the trigger's value. Empty while none is chosen. */
export function SelectValueIcon({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const chosen = scope?.state.values[0];
  const display = children ?? (chosen === undefined ? undefined : scope?.iconByValue.get(chosen));
  return createElement(
    "span",
    { "data-part": "value-icon", "data-slot": "select-value-icon", "aria-hidden": "true", ...rest },
    display,
  );
}

type MatchSegments = readonly { readonly text: string; readonly match: boolean }[];

/** An item's label. While a search is under way, the text it matched is marked. */
export function SelectItemText({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?: ReactNode | ((state: { readonly segments: MatchSegments }) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const query = scope?.state.query ?? "";
  const text = typeof children === "string" ? children : undefined;
  const segments: MatchSegments = text === undefined ? [] : buildMatchSegments(text, query);
  const display =
    typeof children === "function"
      ? children({ segments })
      : text !== undefined && query.trim() !== ""
        ? markSegments(segments)
        : children;
  return createElement("span", { "data-part": "item-text", ...rest }, display);
}

type SelectEmptyState = {
  readonly status: string;
  readonly query: string;
  readonly count: number;
  readonly empty: boolean;
  readonly loading: boolean;
};

/** What the list shows when no option is on show; nothing while there is one. */
export function SelectEmpty({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?: ReactNode | ((state: SelectEmptyState) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const collecting = useContext(SelectCollectingContext);
  const status = scope?.status ?? "idle";
  const count = scope?.count ?? 0;
  if (count > 0 || collecting) return null;
  const display =
    typeof children === "function"
      ? children({
          status,
          query: scope?.state.query ?? "",
          count,
          empty: true,
          loading: status === "loading",
        })
      : children;
  // While the list is open, a text empty part is a live region, so it says itself.
  const live = scope?.state.open === true && typeof display === "string" && display !== "";
  return createElement(
    "div",
    {
      "data-part": "empty",
      "data-slot": "select-empty",
      ...(live ? { role: "status", "aria-live": "polite", "aria-atomic": "true" } : {}),
      ...rest,
    },
    display,
  );
}

/**
 * The listbox, for a list that holds more than the options, like a search
 * field above them. Without it, the content is the listbox.
 */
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
  const collecting = useContext(SelectCollectingContext);
  useAnnounce(scope?.announceList);
  const display =
    typeof children === "function"
      ? children({
          items: scope?.items ?? NO_ITEMS,
          highlightedValue: scope?.state.activeValue ?? undefined,
        })
      : children;
  if (scope === null || collecting) {
    return scope === null ? createElement("div", { role: "listbox", "data-part": "list", ...rest }, display) : display;
  }
  return createElement(ListboxPart, { scope, host: { ...rest, children: display } });
}

/** The search field in the list: a combobox that filters it while focus stays in it. */
export function SelectInput({
  render,
  ...rest
}: Omit<ComponentPropsWithoutRef<"input">, "children"> & {
  readonly render?: RenderProp<PartElementProps<SelectPartState>, SelectPartState> | ReactElement | undefined;
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const collecting = useContext(SelectCollectingContext);
  useAnnounce(scope?.announceInput);
  if (scope === null || collecting) {
    return null;
  }
  return createElement(InputPart, { handle: scope.handle, host: rest, render });
}

function InputPart(props: {
  readonly handle: Handle;
  readonly host: Record<string, unknown>;
  readonly render: RenderProp<PartElementProps<SelectPartState>, SelectPartState> | undefined;
}): ReactNode {
  return usePart(props.handle, "input", props.host, props.render);
}

export function SelectArrow({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  return createElement("span", { "data-part": "arrow", "aria-hidden": "true", ...rest }, children);
}

/** An option that selects every option on show, or clears them once they all are. */
export function SelectSelectAll({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: { readonly checked: boolean; readonly indeterminate: boolean }) => ReactNode);
}): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const collecting = useContext(SelectCollectingContext);
  useAnnounce(scope?.announceSelectAll);
  if (collecting) return null;
  if (scope === null) {
    const display =
      typeof children === "function"
        ? children({ checked: false, indeterminate: false })
        : children ?? "Select all";
    return createElement("div", { role: "option", "data-part": "select-all", ...rest }, display);
  }
  const all = scope.handle.api.selectAllState();
  const display =
    typeof children === "function"
      ? children({ checked: all.checked, indeterminate: all.indeterminate })
      : children ?? "Select all";
  return createElement(SelectAllPart, { handle: scope.handle, host: { ...rest, children: display } });
}

function SelectAllPart(props: { readonly handle: Handle; readonly host: Record<string, unknown> }): ReactNode {
  return usePart(props.handle, "all", props.host);
}

/** The select's label, which names its trigger and its list. A press on it focuses the trigger. */
export function SelectLabel({ children, onClick, ...rest }: ComponentPropsWithoutRef<"label">): ReactNode {
  const scope = useContext(SelectCompoundContext);
  useAnnounce(scope?.announceLabel);
  if (scope === null) {
    return SelectParts.SelectLabelPart({ children, onClick, ...rest });
  }
  return createElement(
    "label",
    {
      id: scope.handle.api.instanceId() + "-label",
      "data-part": "label",
      "data-slot": "select-label",
      ...rest,
      onClick: (event: React.MouseEvent<HTMLLabelElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) scope.triggerRef.current?.focus();
      },
    },
    children,
  );
}

/** A group of options, named by its `SelectGroupLabel`. */
export function SelectGroup({
  label,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  const scope = useContext(SelectCompoundContext);
  const labelId = useId();
  if (scope === null) {
    return SelectParts.SelectGroupPart({ children, ...rest });
  }
  const name = selectGroupLabel(label, children);
  const hasLabelPart = name !== undefined && typeof label !== "string";
  return createElement(
    SelectGroupLabelContext.Provider,
    { value: name },
    createElement(
      SelectGroupIdContext.Provider,
      { value: labelId },
      createElement(
        "div",
        {
          role: "group",
          "data-part": "group",
          "data-slot": "select-group",
          ...(hasLabelPart ? { "aria-labelledby": labelId } : name === undefined ? {} : { "aria-label": name }),
          ...rest,
        },
        children,
      ),
    ),
  );
}

export function SelectGroupLabel({ children, ...rest }: ComponentPropsWithoutRef<"div">): ReactNode {
  const id = useContext(SelectGroupIdContext);
  return createElement(
    "div",
    { id, "data-part": "label", "data-scope": "group", "data-slot": "select-group-label", ...rest },
    children,
  );
}

export function SelectSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-part": "separator", ...props });
}

// Decoration, kept out of an item's label: see `asDecoration`.
asDecoration(SelectItemIndicator);
asItemIcon(SelectItemIcon);
asDecoration(SelectValueIcon);

/** Renders this list's data with its own parts, for custom layouts. */
export function SelectItems({ items }: { readonly items: readonly ListDataItem[] }) {
  return ListItems({
    items,
    parts: {
      Item: SelectItem,
      Group: SelectGroup,
      GroupLabel: SelectGroupLabel,
      Separator: SelectSeparator,
    } satisfies ListParts,
  });
}


/** A polite live region for the list's loading and result counts. */
export function SelectStatus(props: ComponentPropsWithoutRef<"div">) {
  const scope = useContext(SelectCompoundContext);
  if (scope === null) {
    return createElement("div", { role: "status", "data-part": "status", ...props });
  }
  return usePart(scope.handle, "status", props);
}

function scrollListFrom(from: HTMLElement, direction: 1 | -1): void {
  let node = from.parentElement;
  while (node !== null) {
    if (node.scrollHeight > node.clientHeight && node.clientHeight > 0) {
      node.scrollTop += direction * node.clientHeight * 0.8;
      return;
    }
    node = node.parentElement;
  }
}

/** A strip at the top of the list that scrolls it up when pressed. */
export function SelectScrollUpArrow({ onClick, ...props }: ComponentPropsWithoutRef<"div">) {
  return createElement("div", {
    "data-part": "scroll-up-arrow",
    ...props,
    onClick: (event: MouseEvent<HTMLDivElement>) => {
      scrollListFrom(event.currentTarget, -1);
      onClick?.(event);
    },
  });
}

/** A strip at the bottom of the list that scrolls it down when pressed. */
export function SelectScrollDownArrow({ onClick, ...props }: ComponentPropsWithoutRef<"div">) {
  return createElement("div", {
    "data-part": "scroll-down-arrow",
    ...props,
    onClick: (event: MouseEvent<HTMLDivElement>) => {
      scrollListFrom(event.currentTarget, 1);
      onClick?.(event);
    },
  });
}

// Compatibility names for this entry.
export * from "./compat/select";
