// The React adapter for the autocomplete primitive.
//
// `autocompletePrimitive` owns the value/text split, the controlled props, the
// filter, the open state, the highlight and every part's attributes; React owns
// every element. The markup is the view-based component's, so a stylesheet built
// against `data-slot="autocomplete"` keeps working:
//
//   div[data-part=root] > label? + input[role=combobox] + button[data-part=trigger]?
//                        + button[data-part=clear]? + div[data-part=popup]
//
// The popup always renders (its id is the input's `aria-controls`) and is
// `hidden` while closed; while open it holds exactly one of the loading status,
// the empty status or the listbox.
//
// What stays here, because the kernel has no element (plan W1-11):
//
// - the field's focus. The primitive bumps `state.focusRequest` when a gesture
//   (clear, the trigger) would have focused the field; this wrapper performs it.
// - closing on `focusout`. Whether the next focused node is still inside the
//   field's box is a DOM question (`Node.contains`), so it is answered here and
//   the primitive is asked to close.
// - the input's live `value`. The headless adapter turns the primitive's `value`
//   attribute into a controlled React prop, and React's controlled-input rule
//   needs a change handler to avoid a read-only warning; this wrapper supplies a
//   no-op one while the primitive's own listener stays on `input`.
//
// @stable — follows semver.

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
import * as AutocompleteParts from "./autocomplete-parts";
import type { AutocompleteFilter, Child, Description, PopupPlacementProps } from "@bevelo/core";
import { autocompletePrimitive } from "@bevelo/core/primitives/autocomplete";
import type {
  PrimitiveAutocompleteApi,
  PrimitiveAutocompleteOptions,
} from "@bevelo/core/primitives/autocomplete";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartOptions } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import { buildMatchSegments, nodeText } from "./compound/_helpers";
import type { ListData } from "./listbox";

/** The filter contract, re-exported so a host names its predicate the same way. */
export type { AutocompleteFilter };

export type AutocompleteFilterProp =
  | AutocompleteFilter
  | boolean
  | "contains"
  | "startsWith"
  | "fuzzy";

/** The imperative surface for an `Autocomplete` field. */
export type AutocompleteApi = PrimitiveAutocompleteApi & {
  focus(): void;
};

/** The root's part state, as a render function sees it. */
export interface AutocompletePartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly state: "open" | "closed";
  readonly text: string;
  readonly value: string;
  readonly active: string | undefined;
}

export type AutocompleteProps = {
  /** A present value makes the field's value controlled. */
  value?: string | undefined;
  /** The value before the host controls it. */
  defaultValue?: string | undefined;
  /** A present value makes the field's text controlled. */
  query?: string | undefined;
  /** The suggestions, in the order the host wants them. */
  options?: readonly string[] | undefined;
  /** The field's accessible name. */
  label?: string | undefined;
  /** Renders a visible `<label>` for the field. */
  showLabel?: boolean | undefined;
  /** Renders the trigger button that opens and closes the suggestions. */
  trigger?: boolean | undefined;
  /**
   * Icons for suggestions, keyed by the suggestion's text. A `Child` is the
   * description shape the view-based component took; a React node also renders,
   * which is what a host porting JSX expects.
   */
  optionIcons?: Readonly<Record<string, Child>> | undefined;
  /** Disables typing, opening and selection. */
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Shows a loading status instead of suggestions. */
  loading?: boolean | undefined;
  status?: string | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  autoHighlight?: boolean | undefined;
  loop?: boolean | undefined;
  inlineComplete?: boolean | undefined;
  openOnFocus?: boolean | undefined;
  submitOnSelect?: boolean | undefined;
  onSubmit?: ((value: string) => void) | undefined;
  modal?: boolean | "pointer" | undefined;
  container?:
    | HTMLElement
    | DocumentFragment
    | null
    | (() => HTMLElement | DocumentFragment | null)
    | undefined;
  presentation?: string | undefined;
  items?: ListData | undefined;
  emptyItems?: ListData | undefined;
  onLoadMore?: (() => void) | undefined;
  announcement?:
    | ((change: { readonly type?: string; readonly count?: number; readonly [key: string]: unknown }) => string | null)
    | undefined;
  name?: string | undefined;
  form?: string | undefined;
  required?: boolean | undefined;
  debug?: boolean | undefined;
  /** Reports a committed value. */
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  /** Reports every keystroke, including text the host controls. */
  onInput?: ((query: string) => void) | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onQueryChange?: ((query: string) => void) | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  /** Overrides the case-insensitive substring match. */
  filter?: AutocompleteFilterProp | undefined;
  /** Id prefix for the field, popup and listbox. */
  id?: string | undefined;
  /** The adapter's stable id seed; `id` wins when both are given. */
  idSeed?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?:
    | RenderProp<PartElementProps<AutocompletePartState>, AutocompletePartState>
    | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`setValue`, `open`, `close`, ...) while mounted. */
  controller?: Controller<AutocompleteApi> | undefined;
  children?: ReactNode;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const noop = (): void => {};

/** Stable empty default: a fresh array on every render would look like a change. */
const NO_OPTIONS: readonly string[] = [];

/** A suggestion's icon: a description, a string, or an already-shaped node. */
function iconNode(icon: Child | ReactNode): ReactNode {
  if (icon === null || icon === undefined || icon === false) {
    return null;
  }
  if (typeof icon === "string" || typeof icon === "number" || typeof icon === "bigint") {
    return icon;
  }
  if (typeof icon === "object" && "tag" in (icon as object)) {
    return descriptionNode(icon as unknown as Description, 0);
  }
  return icon as ReactNode;
}

/** One suggestion row. A component of its own, so the row's hooks are its own. */
function AutocompleteOptionRow(props: {
  readonly handle: HeadlessHandle<PrimitiveAutocompleteOptions, unknown, unknown>;
  readonly index: number;
  readonly option: string;
  readonly icon: Child | ReactNode | undefined;
}): ReactNode {
  const address: PartOptions = { index: props.index };
  const icon = usePart(
    props.handle,
    "option-icon",
    props.icon === undefined ? {} : { children: iconNode(props.icon) },
    undefined,
    address,
  );
  const text = usePart(props.handle, "option-label", { children: props.option }, undefined, address);
  return usePart(
    props.handle,
    "option",
    { children: createElement(Fragment, null, icon, text) },
    undefined,
    address,
  );
}

type AutocompleteMatchFilter = (
  option: { readonly value: string; readonly label: string; readonly keywords?: readonly string[] },
  query: string,
) => boolean;

function resolveAutocompleteFilter(filter: AutocompleteFilterProp | undefined): AutocompleteMatchFilter {
  if (filter === false) return () => true;
  if (typeof filter === "function") {
    return (opt, q) => filter(opt.label || opt.value, q);
  }
  if (filter === "startsWith") {
    return (opt, q) => {
      const needle = q.trim().toLowerCase();
      if (!needle) return true;
      if (opt.label.toLowerCase().startsWith(needle)) return true;
      return opt.keywords?.some((kw) => kw.toLowerCase().startsWith(needle)) ?? false;
    };
  }
  return (opt, q) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    if (opt.label.toLowerCase().includes(needle)) return true;
    return opt.keywords?.some((kw) => kw.toLowerCase().includes(needle)) ?? false;
  };
}

interface AutocompleteCompoundScope {
  readonly query: string;
  readonly setQuery: (q: string) => void;
  readonly commitValue: (v: string) => void;
  readonly clear: () => void;
  readonly open: boolean;
  readonly setOpen: (o: boolean) => void;
  readonly activeValue: string | undefined;
  readonly setActiveValue: (v: string | undefined, idx?: number) => void;
  readonly filter: AutocompleteMatchFilter;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly status: string;
  readonly items: ListData;
  readonly emptyItems: ListData;
  readonly matchingCount: number;
  readonly registerItem: (value: string, label: string, keywords?: readonly string[], disabled?: boolean) => () => void;
}

const AutocompleteCompoundContext = createContext<AutocompleteCompoundScope | null>(null);
const AutocompleteItemScopeContext = createContext<{ readonly label: string } | null>(null);

function hasAutocompleteCompound(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => hasAutocompleteCompound(c as ReactNode));
  if (!isValidElement(node)) return false;
  if (node.type === Fragment) return hasAutocompleteCompound((node.props as { children?: ReactNode }).children);
  if (
    node.type === AutocompleteInput ||
    node.type === AutocompleteContent ||
    node.type === AutocompleteList ||
    node.type === AutocompleteItem ||
    node.type === AutocompleteLabel ||
    node.type === AutocompleteTrigger ||
    node.type === AutocompleteClear
  ) {
    return true;
  }
  return hasAutocompleteCompound((node.props as { children?: ReactNode }).children);
}

function AutocompleteCompound(props: AutocompleteProps): ReactNode {
  const {
    value: valueProp,
    defaultValue = "",
    query: queryProp,
    options: _o,
    label = "",
    showLabel: _sl,
    trigger: _tr,
    optionIcons: _oi,
    disabled = false,
    readOnly = false,
    loading = false,
    status: statusProp,
    open: openProp,
    defaultOpen = false,
    autoHighlight: _ah,
    loop = true,
    inlineComplete: _ic,
    openOnFocus = false,
    submitOnSelect = false,
    onSubmit,
    modal: _m,
    container: _ct,
    presentation: _pr,
    items: itemsProp,
    emptyItems: emptyItemsProp,
    onLoadMore: _olm,
    announcement: _an,
    name: _nm,
    form: _fm,
    required: _rq,
    debug: _db,
    onChange,
    onValueChange,
    onInput,
    onQueryChange,
    onOpenChange,
    onOpenChangeComplete: _occ,
    onHighlight,
    filter: filterProp,
    className,
    style,
    ref,
    controller,
    children,
    id: _id,
    idSeed: _ids,
    render: _r,
    ...element
  } = props;

  const filter = useMemo(() => resolveAutocompleteFilter(filterProp), [filterProp]);
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const currentText = queryProp ?? valueProp ?? uncontrolledValue;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = openProp ?? uncontrolledOpen;
  const [activeValue, setActiveValueState] = useState<string | undefined>(undefined);
  const [itemsVersion, setItemsVersion] = useState(0);
  const rootElRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<
    Array<{ value: string; label: string; keywords?: readonly string[] | undefined; disabled?: boolean | undefined }>
  >([]);

  const setOpen = useCallback(
    (next: boolean) => {
      if (disabled || (readOnly && next)) return;
      if (openProp === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [disabled, readOnly, openProp, onOpenChange],
  );

  const setQuery = useCallback(
    (next: string) => {
      if (disabled || readOnly) return;
      if (queryProp === undefined && valueProp === undefined) {
        setUncontrolledValue(next);
      }
      onInput?.(next);
      onQueryChange?.(next);
      onChange?.(next);
      onValueChange?.(next);
    },
    [disabled, readOnly, queryProp, valueProp, onInput, onQueryChange, onChange, onValueChange],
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

  const commitValue = useCallback(
    (next: string) => {
      if (disabled || readOnly) return;
      if (queryProp === undefined && valueProp === undefined) {
        setUncontrolledValue(next);
      }
      onChange?.(next);
      onValueChange?.(next);
      setOpen(false);
      if (submitOnSelect) onSubmit?.(next);
    },
    [disabled, readOnly, queryProp, valueProp, onChange, onValueChange, setOpen, submitOnSelect, onSubmit],
  );

  const clear = useCallback(() => {
    setQuery("");
    setActiveValue(undefined, -1);
  }, [setQuery, setActiveValue]);

  const registerItem = useCallback(
    (value: string, itemLabel: string, keywords?: readonly string[], itemDisabled?: boolean) => {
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
        (!currentText ||
          filter(
            { value: it.value, label: it.label, ...(it.keywords ? { keywords: it.keywords } : {}) },
            currentText,
          )),
    );
  }, [itemsVersion, currentText, filter]);

  const controllerApi = useMemo<AutocompleteApi>(
    () => ({
      open: () => setOpen(true),
      close: () => setOpen(false),
      toggle: () => setOpen(!isOpen),
      text: () => currentText,
      typeText: setQuery,
      value: () => currentText,
      isOpen: () => isOpen,
      setValue: commitValue,
      select: commitValue,
      clear,
      visible: () => visibleItems.map((i) => i.value),
      activeOption: () => activeValue,
      move: () => {},
      commit: () => {
        if (activeValue !== undefined) commitValue(activeValue);
      },
      inputId: () => "",
      listboxId: () => "",
      popupId: () => "",
      labelId: () => "",
      optionId: () => "",
      focus: () => {
        rootElRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      },
    }),
    [setOpen, isOpen, currentText, setQuery, commitValue, clear, visibleItems, activeValue],
  );
  useControllerAttach(controller, controllerApi);

  const status = statusProp ?? (loading ? "loading" : "idle");
  const resolvedItems: ListData = useMemo(() => {
    if (!currentText.trim() && emptyItemsProp !== undefined) return emptyItemsProp;
    return itemsProp ?? [];
  }, [currentText, emptyItemsProp, itemsProp]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      if (disabled) return;
      if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (visibleItems.length === 0) return;
      const curIdx = visibleItems.findIndex((i) => i.value === activeValue);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!isOpen) setOpen(true);
        const nextIdx =
          curIdx === -1 ? 0 : loop ? (curIdx + 1) % visibleItems.length : Math.min(curIdx + 1, visibleItems.length - 1);
        setActiveValue(visibleItems[nextIdx]?.value, nextIdx);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextIdx =
          curIdx === -1
            ? visibleItems.length - 1
            : loop
              ? (curIdx - 1 + visibleItems.length) % visibleItems.length
              : Math.max(curIdx - 1, 0);
        setActiveValue(visibleItems[nextIdx]?.value, nextIdx);
      } else if (e.key === "Enter" && activeValue !== undefined) {
        e.preventDefault();
        commitValue(activeValue);
      }
    },
    [disabled, isOpen, setOpen, visibleItems, activeValue, loop, setActiveValue, commitValue],
  );

  return createElement(
    AutocompleteCompoundContext.Provider,
    {
      value: {
        query: currentText,
        setQuery,
        commitValue,
        clear,
        open: isOpen,
        setOpen: (o) => {
          if (openOnFocus || o === false) setOpen(o);
          else setOpen(o);
        },
        activeValue,
        setActiveValue,
        filter,
        disabled,
        readOnly,
        status,
        items: resolvedItems,
        emptyItems: emptyItemsProp ?? [],
        matchingCount: visibleItems.length,
        registerItem,
      },
    },
    createElement(
      "div",
      {
        ...element,
        role: "group",
        "aria-label": label || undefined,
        "data-slot": "autocomplete",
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

export function Autocomplete(props: AutocompleteProps): ReactNode {
  if (hasAutocompleteCompound(props.children) || props.items !== undefined) {
    return createElement(AutocompleteCompound, props);
  }

  const {
    value,
    defaultValue,
    query,
    options = NO_OPTIONS,
    label = "",
    showLabel = false,
    trigger = false,
    optionIcons,
    disabled = false,
    readOnly: _ro,
    loading = false,
    status: _st,
    open: _op,
    defaultOpen: _do,
    autoHighlight: _ah,
    loop: _lp,
    inlineComplete: _ic,
    openOnFocus: _oof,
    submitOnSelect: _sos,
    onSubmit: _osub,
    modal: _md,
    container: _ct,
    presentation: _pr,
    items: _its,
    emptyItems: _eits,
    onLoadMore: _olm,
    announcement: _an,
    name: _nm,
    form: _fm,
    required: _rq,
    debug: _db,
    onChange,
    onValueChange,
    onInput,
    onQueryChange,
    onOpenChange: _ooc,
    onOpenChangeComplete: _oocc,
    onHighlight: _ohl,
    filter,
    id = "",
    idSeed,
    className,
    style,
    render,
    ref,
    controller,
    children: _ch,
    ...element
  } = props;

  const normalizedFilter = typeof filter === "function" ? filter : undefined;

  const handle = usePrimitive(autocompletePrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(query === undefined ? {} : { query }),
    options,
    label,
    showLabel,
    trigger,
    ...(optionIcons === undefined ? {} : { optionIcons }),
    disabled,
    loading,
    // Both names go in: the kernel folds an alias onto its canonical name and
    // calls it once, so the host's spelling reaches the same handler.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onQueryChange === undefined ? {} : { onQueryChange }),
    ...(normalizedFilter === undefined ? {} : { filter: normalizedFilter }),
    id,
    ...(idSeed === undefined ? {} : { idSeed }),
  });

  const api = handle.api;
  const controllerApi = useMemo<AutocompleteApi>(
    () => ({ ...api, focus: noop }),
    [api],
  );
  useControllerAttach(controller, controllerApi);
  const visible = api.visible();

  const labelNode = usePart(handle as never, "label", { children: label });
  const input = usePart(handle as never, "input", {
    // React needs a change handler beside a controlled `value`; the primitive's
    // own listener is the `onInput` one.
    onChange: noop,
  });
  const triggerNode = usePart(handle as never, "trigger", {
    children: createElement("span", { "aria-hidden": "true" }, "\u25be"),
  });
  const clearNode = usePart(handle as never, "clear", { children: "\u00d7" });
  const loadingNode = usePart(handle as never, "loading", { children: "Loading" });
  const emptyNode = usePart(handle as never, "empty", { children: "No suggestions" });
  const listbox = usePart(handle as never, "listbox", {
    children: visible.map((option, index) =>
      createElement(AutocompleteOptionRow, {
        key: option + ":" + String(index),
        handle: handle as never,
        index,
        option,
        icon: optionIcons?.[option],
      }),
    ),
  });
  const popup = usePart(handle as never, "popup", {
    children: createElement(Fragment, null, loadingNode, emptyNode, listbox),
  });

  return usePart<AutocompletePartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, labelNode, input, triggerNode, clearNode, popup),
    },
    render as never,
  );
}

Autocomplete.displayName = "Autocomplete";

/** A controller for an `Autocomplete`: its api, once the field is mounted. */
export function createAutocompleteController(): Controller<AutocompleteApi> {
  return createController<AutocompleteApi>();
}

export function AutocompleteContent({
  children,
  side: _s,
  align: _a,
  sideOffset: _so,
  alignOffset: _ao,
  collisionPadding: _cp,
  collisionBoundary: _cb,
  anchor: _an,
  keepMounted: _km,
  ...rest
}: ComponentPropsWithoutRef<"div"> &
  PopupPlacementProps & {
    readonly anchor?: Element | null | undefined;
    readonly keepMounted?: boolean | undefined;
  }): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  if (ctx !== null && !ctx.open && !_km) return null;
  return createElement("div", { "data-part": "popup", ...rest }, children);
}
export function AutocompleteList({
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
  const ctx = useContext(AutocompleteCompoundContext);
  const content =
    typeof children === "function"
      ? children({
          items: ctx?.items ?? [],
          highlightedValue: ctx?.activeValue,
        })
      : children;
  return createElement("div", { role: "listbox", "data-part": "listbox", ...rest }, content);
}
export function AutocompleteInput(props: ComponentPropsWithoutRef<"input">): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  if (ctx === null) {
    return AutocompleteParts.AutocompleteInput(props as never);
  }
  const { onChange, onFocus, ...rest } = props;
  return createElement("input", {
    type: "text",
    role: "combobox",
    "aria-expanded": ctx.open ? "true" : "false",
    "data-part": "input",
    disabled: ctx.disabled,
    readOnly: ctx.readOnly,
    ...rest,
    value: ctx.query,
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
      ctx.setOpen(true);
      onFocus?.(e);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      ctx.setQuery(e.target.value);
      ctx.setOpen(true);
      onChange?.(e);
    },
  });
}
export function AutocompleteTrigger({
  onClick,
  children,
  ...rest
}: ComponentPropsWithoutRef<"button">): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  if (ctx === null) {
    return AutocompleteParts.AutocompleteTrigger({ onClick, children, ...rest } as never);
  }
  return createElement(
    "button",
    {
      type: "button",
      "data-part": "trigger",
      disabled: ctx.disabled,
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        ctx.setOpen(!ctx.open);
        onClick?.(e);
      },
    },
    children,
  );
}
export function AutocompleteClear({
  onClick,
  children,
  ...rest
}: ComponentPropsWithoutRef<"button">): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  if (ctx === null) {
    return AutocompleteParts.AutocompleteClear({ onClick, children, ...rest } as never);
  }
  return createElement(
    "button",
    {
      type: "button",
      "data-part": "clear",
      disabled: ctx.disabled || ctx.readOnly,
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        ctx.clear();
        onClick?.(e);
      },
    },
    children,
  );
}
export function AutocompleteLabel(props: ComponentPropsWithoutRef<"label">): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  if (ctx === null) {
    return AutocompleteParts.AutocompleteLabel(props as never);
  }
  return createElement("span", { "data-part": "label", ...props });
}
export function AutocompleteEmpty({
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
  const ctx = useContext(AutocompleteCompoundContext);
  if (ctx === null) {
    const content =
      typeof children === "function"
        ? children({ empty: false, loading: false, count: 0, query: "", status: "idle" })
        : children;
    return AutocompleteParts.AutocompleteEmpty({ ...rest, children: content } as never);
  }
  const empty = ctx.matchingCount === 0;
  if (typeof children === "function") {
    const content = children({
      empty,
      loading: ctx.status === "loading",
      count: ctx.matchingCount,
      query: ctx.query,
      status: ctx.status,
    });
    if (content === null || content === undefined || content === false) return null;
    return createElement("div", { "data-part": "empty", ...rest }, content);
  }
  if (!empty) return null;
  return createElement("div", { "data-part": "empty", ...rest }, children);
}
export function AutocompleteStatus({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly loading: boolean;
        readonly count: number;
        readonly query: string;
        readonly empty: boolean;
        readonly status: string;
      }) => ReactNode);
}): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  const content =
    typeof children === "function"
      ? children({
          loading: ctx?.status === "loading",
          count: ctx?.matchingCount ?? 0,
          query: ctx?.query ?? "",
          empty: (ctx?.matchingCount ?? 0) === 0,
          status: ctx?.status ?? "idle",
        })
      : children;
  return createElement("div", { role: "status", "data-part": "status", ...rest }, content);
}
export function AutocompleteGroup({
  label: _label,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  return createElement("div", { role: "group", "data-part": "group", ...rest }, children);
}
export function AutocompleteGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "label", "data-scope": "group", ...props });
}
export function AutocompleteSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-part": "separator", ...props });
}
export function AutocompleteItemText({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly segments: readonly { readonly text: string; readonly match: boolean }[];
      }) => ReactNode);
}): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  const itemCtx = useContext(AutocompleteItemScopeContext);
  const label = itemCtx?.label ?? "";
  const content =
    typeof children === "function"
      ? children({ segments: buildMatchSegments(label, ctx?.query ?? "") })
      : children ?? label;
  return createElement("span", { "data-part": "label", ...rest }, content);
}
export function AutocompleteItemIcon({
  mirror: _mirror,
  ...props
}: ComponentPropsWithoutRef<"span"> & { readonly mirror?: boolean | undefined }): ReactNode {
  return createElement("span", { "data-part": "icon", "aria-hidden": "true", ...props });
}
export function AutocompleteItem({
  value,
  label: labelProp,
  keywords,
  disabled = false,
  index: _index,
  render,
  onSelect,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect"> & {
  readonly value?: string | undefined;
  readonly label?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly disabled?: boolean | undefined;
  readonly index?: number | undefined;
  readonly render?:
    | ReactElement
    | RenderProp<PartElementProps<{ readonly active: boolean; readonly disabled: boolean }>, { readonly active: boolean; readonly disabled: boolean }>
    | undefined;
  readonly onSelect?: (() => void) | undefined;
}): ReactNode {
  const ctx = useContext(AutocompleteCompoundContext);
  const textLabel = labelProp ?? nodeText(children) ?? value ?? "";
  const id = value ?? textLabel;
  useEffect(() => {
    if (ctx === null) return;
    return ctx.registerItem(id, textLabel, keywords, disabled);
  }, [ctx?.registerItem, id, textLabel, keywords, disabled]);

  if (ctx !== null && ctx.query) {
    const matches = ctx.filter(
      { value: id, label: textLabel, ...(keywords ? { keywords } : {}) },
      ctx.query,
    );
    if (!matches) return null;
  }

  const active = ctx !== null && ctx.activeValue === id;
  const elementProps: Record<string, unknown> = {
    role: "option",
    "data-part": "option",
    "data-highlighted": active ? "" : undefined,
    "aria-disabled": disabled ? "true" : undefined,
    "data-disabled": disabled ? "" : undefined,
    ...rest,
    onPointerMove: () => {
      if (ctx !== null && !disabled && ctx.activeValue !== id) ctx.setActiveValue(id);
    },
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      if (!disabled) {
        ctx?.commitValue(id);
        onSelect?.();
      }
      onClick?.(e);
    },
  };

  let rendered: ReactNode;
  if (render !== undefined) {
    if (typeof render === "function") {
      rendered = render(elementProps as never, { active, disabled });
    } else if (isValidElement(render)) {
      rendered = cloneElement(render as ReactElement<Record<string, unknown>>, elementProps, children);
    } else {
      rendered = createElement("div", elementProps, children);
    }
  } else {
    rendered = createElement("div", elementProps, children);
  }

  return createElement(
    AutocompleteItemScopeContext.Provider,
    { value: { label: textLabel } },
    rendered,
  );
}

export {
  AutocompleteRoot,
  AutocompleteLoading,
  AutocompleteOption,
  AutocompleteIcon,
  AutocompletePopup,
} from "./autocomplete-parts";
export type { AutocompleteRootProps } from "./autocomplete-parts";
