/**
 * @stable
 */
import { Fragment, createElement, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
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
import type { ListData } from "./listbox";
import * as ComboboxParts from "./combobox-parts";
import { asDecoration, asItemIcon, asListItem } from "./compound-helpers";
import {
  FieldChip,
  FieldChipRemove,
  FieldChips,
  FieldClear,
  FieldContent,
  FieldCreate,
  FieldEmpty,
  FieldGroup,
  FieldGroupLabel,
  FieldInput,
  FieldItem,
  FieldItemIndicator,
  FieldItemText,
  FieldLabel,
  FieldList,
  FieldSelectAll,
  FieldStatus,
  FieldTrigger,
  FieldValue,
  ListFieldRoot,
  useListField,
  useListFieldRoot,
} from "./list-field";
import type { InputState, ItemState, ListFieldProps, ListState, ListStatusState, ValueState } from "./list-field";

// The headless path for Combobox: the primitive owns the query, the selection,
// the filter, the create row, the open transitions and every attribute; React
// owns every element, the portal, the position binding, the dismissals and focus.
//
// The markup: `div[data-slot=combobox]` with the
// optional value icon and visible label, the input, the optional trigger and clear
// buttons, and a portalled panel holding the listbox, its group wrappers, the
// create row, the empty status and the polite status region.
//
// What stays here, because the kernel has no element: the portal,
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
  defaultQuery?: string | undefined;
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
  loop?: boolean | undefined;
  /** Highlights the first match while typing, so Enter chooses it. */
  autoHighlight?: boolean | undefined;
  /** Form field name: the selected value submits under it. */
  name?: string | undefined;
  /** Id of a form elsewhere on the page that this combobox belongs to. */
  form?: string | undefined;
  /** Marks the field required for assistive technology and validation styling. */
  required?: boolean | undefined;
  /** Preferred side; flips when there is no room. `side`/`align` compose into this. */
  placement?: Placement | undefined;
  /** Gap between the input and the panel, in pixels. */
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
  filter?: ComboboxFilterProp | undefined;
  /** Reports a chosen option. `details.reason` names the cause and
   * `details.cancel()` keeps the current value when the combobox owns it. */
  onChange?: ComboboxValueChangeHandler | undefined;
  onInput?: PrimitiveComboboxValueChange | undefined;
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
const NO_ITEMS: ListData = [];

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


function ComboboxCompound(props: ComboboxProps): ReactNode {
  const {
    value,
    defaultValue,
    multiple,
    maxSelected,
    allowCustomValue,
    open,
    defaultOpen,
    inputValue,
    defaultQuery,
    onHighlight,
    disabled,
    readOnly,
    label,
    showLabel: _sl,
    trigger: _tr,
    clearable: _cl,
    create: _cr,
    onCreate: _oc,
    indicator: _ind,
    status,
    valueIcon: _vi,
    loop,
    autoHighlight,
    name,
    form,
    required,
    placement,
    offset,
    side,
    align,
    alignOffset,
    padding,
    boundary,
    arrow: _ar,
    arrowPadding: _ap,
    container,
    options: _op,
    items,
    emptyItems,
    itemToLabel,
    filter,
    onChange,
    onInput,
    onOpenChange,
    controller,
    children,
    id: _id,
    render: _r,
    ...element
  } = props;
  const scope = useListFieldRoot({
    kind: "combobox",
    value,
    defaultValue,
    text: inputValue,
    defaultText: defaultQuery,
    multiple,
    maxSelected,
    allowCustomValue,
    open,
    defaultOpen,
    disabled,
    readOnly,
    required,
    name,
    form,
    loop,
    autoHighlight,
    status,
    items,
    emptyItems,
    itemToLabel,
    filter,
    container,
    placement,
    offset,
    side,
    align,
    alignOffset,
    padding,
    boundary,
    onChange: onChange as ListFieldProps["onChange"],
    onInput,
    onOpenChange,
    onHighlight,
    children,
  });

  const controllerApi = useMemo<ComboboxApi>(
    () => ({
      value: () => scope.values[0],
      inputValue: () => scope.displayed,
      isOpen: () => scope.open,
      open: scope.imperative.open,
      close: scope.imperative.close,
      dismiss: scope.imperative.close,
      toggle: () => (scope.open ? scope.imperative.close() : scope.imperative.open()),
      clear: () => scope.clear(),
      choose: (v: string) => scope.choose(v),
      chooseActive: () => {
        if (scope.active !== undefined) scope.choose(scope.active);
      },
      createValue: () => {},
      moveActive: () => {},
      typeText: scope.imperative.typeText,
      setQuery: scope.imperative.typeText,
      setValue: scope.imperative.setValue,
      getValue: () => (scope.multiple ? [...scope.values] : scope.values[0]),
      displayedText: () => scope.displayed,
      visible: () => [],
      sections: () => [],
      nav: () => [],
      activeValue: () => scope.active,
      activeEntry: () => undefined,
      createText: () => scope.createText,
      instanceId: () => "",
      listboxId: () => scope.ids.listbox,
      optionId: () => "",
      focus: () => scope.inputRef.current?.focus(),
    }),
    [scope],
  );
  useControllerAttach(controller, controllerApi);

  return createElement(ListFieldRoot, {
    scope,
    element: { ...element, name, form, ...(label ? { "aria-label": label } : {}) },
    children,
  });
}

export function Combobox(
  props: Omit<ComboboxProps, "onChange"> & {
    readonly multiple: true;
    readonly onChange?: ((value: string[], details: ChangeDetails<string>) => void) | undefined;
  },
): ReactNode;
export function Combobox(
  props: Omit<ComboboxProps, "onChange"> & {
    readonly multiple?: false | undefined;
    readonly onChange?: ((value: string, details: ChangeDetails<string>) => void) | undefined;
  },
): ReactNode;
export function Combobox(props: ComboboxProps): ReactNode;
export function Combobox(props: ComboboxProps): ReactNode {
  // Children are the compound parts; the data path renders its own from `options`.
  if (props.children !== undefined || props.items !== undefined) {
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
    defaultQuery: _dq,
    onHighlight: _oh,
    placement: placementProp,
    offset: offsetProp,
    side,
    align,
    alignOffset,
    padding,
    boundary,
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
    loop: _lp,
    autoHighlight: _ah,
    name,
    form,
    required = false,
    options = EMPTY_OPTIONS,
    items: _its,
    emptyItems: _eits,
    itemToLabel: _itl,
    filter,
    onChange,
    onInput,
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

  const resolved = resolvePlacement({
    placement: placementProp,
    side,
    align,
    offset: offsetProp,
    alignOffset,
    padding,
    boundary,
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
    ...(onInput === undefined ? {} : { onInput }),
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

export function ComboboxInput(
  props: Omit<ComponentPropsWithoutRef<"input">, "className"> & {
    readonly className?: string | ((state: InputState) => string | undefined) | undefined;
    readonly render?: ReactElement | ((props: Record<string, unknown>) => ReactNode) | undefined;
    readonly ref?: Ref<HTMLInputElement> | undefined;
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { className, render: _render, ...rest } = props;
    return createElement("input", {
      "data-part": "input",
      ...rest,
      className: typeof className === "function" ? className({ open: false, disabled: false }) : className,
    });
  }
  return createElement(FieldInput, { scope, ...props });
}

export function ComboboxTrigger({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children" | "type"> & {
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly open: boolean; readonly disabled: boolean }) => ReactNode);
}): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const content =
      typeof children === "function" ? children({ open: false, disabled: false }) : children;
    return ComboboxParts.ComboboxTriggerPart({ children: content, ...rest } as never);
  }
  return createElement(FieldTrigger, { scope, ...rest, children });
}

export function ComboboxClear(props: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const scope = useListField();
  if (scope === null) return ComboboxParts.ComboboxClearPart(props as never);
  return createElement(FieldClear, { scope, ...props });
}

export function ComboboxLabel(props: ComponentPropsWithoutRef<"label">): ReactNode {
  const scope = useListField();
  if (scope === null) return ComboboxParts.ComboboxLabelPart(props as never);
  return createElement(FieldLabel, { scope, ...props });
}

export function ComboboxStatus({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?: ReactNode | ((state: ListStatusState) => ReactNode);
}): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const content =
      typeof children === "function"
        ? children({ status: "idle", loading: false, count: 0, query: "", empty: false })
        : children;
    return ComboboxParts.ComboboxStatusPart({ ...rest, children: content } as never);
  }
  return createElement(FieldStatus, { scope, ...rest, children });
}

export function ComboboxCreate({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly minLength?: number | undefined;
  readonly onCreate?: ((query: string) => unknown) | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly query: string; readonly pending: boolean; readonly error: unknown }) => ReactNode);
}): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { minLength: _min, onCreate: _create, ...dom } = rest;
    const content =
      typeof children === "function" ? children({ query: "", pending: false, error: undefined }) : children;
    return ComboboxParts.ComboboxCreatePart({ ...dom, children: content } as never);
  }
  return createElement(FieldCreate, { scope, ...rest, children });
}

export function ComboboxContent(
  props: ComponentPropsWithoutRef<"div"> & {
    /** Keeps the content in the page while the list is closed. */
    readonly keepMounted?: boolean | undefined;
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { keepMounted: _keep, ...dom } = props;
    return createElement("div", { "data-part": "content", ...dom });
  }
  return createElement(FieldContent, { scope, ...props });
}

export function ComboboxList(
  props: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
    readonly children?: ReactNode | ((state: ListState) => ReactNode);
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { children, ...rest } = props;
    const content = typeof children === "function" ? children({ items: NO_ITEMS, highlightedValue: undefined }) : children;
    return createElement("div", { role: "listbox", "data-part": "list", ...rest }, content);
  }
  return createElement(FieldList, { scope, ...props });
}

export function ComboboxEmpty(
  props: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
    readonly children?: ReactNode | ((state: ListStatusState) => ReactNode);
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { children, ...rest } = props;
    const content =
      typeof children === "function"
        ? children({ status: "idle", loading: false, count: 0, query: "", empty: true })
        : children;
    return createElement("div", { "data-part": "empty", ...rest }, content);
  }
  return createElement(FieldEmpty, { scope, ...props });
}

export function ComboboxValue(
  props: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly placeholder?: string | undefined;
    readonly maxLabels?: number | undefined;
    readonly getMoreLabel?: ((count: number) => string) | undefined;
    readonly children?: ReactNode | ((state: ValueState) => ReactNode);
  },
): ReactNode {
  return createElement(FieldValue, { scope: useListField(), ...props });
}

export function ComboboxChips(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement(FieldChips, { scope: useListField(), ...props });
}

export function ComboboxChip(props: ComponentPropsWithoutRef<"span"> & { readonly value?: string | undefined }): ReactNode {
  return createElement(FieldChip, { scope: useListField(), ...props });
}

export function ComboboxChipRemove(props: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  return createElement(FieldChipRemove, { scope: useListField(), ...props });
}

export function ComboboxItem({
  index: _index,
  ...props
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect" | "children"> & {
  readonly value: string;
  readonly label?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly index?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly render?: ReactElement | ((props: Record<string, unknown>, state: ItemState) => ReactNode) | undefined;
  readonly onSelect?: ((value: string) => void) | undefined;
  readonly children?: ReactNode | ((state: ItemState) => ReactNode);
}): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { value, label: _label, keywords: _keywords, disabled, render: _render, onSelect: _onSelect, children, ...rest } = props;
    const state = { selected: false, highlighted: false, disabled: disabled === true, maxReached: false };
    return createElement(
      "div",
      { role: "option", "data-part": "option", "data-value": value, ...rest },
      typeof children === "function" ? children(state) : children,
    );
  }
  return createElement(FieldItem, { scope, ...props });
}

export function ComboboxItemText(
  props: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly children?:
      | ReactNode
      | ((state: { readonly segments: readonly { readonly text: string; readonly match: boolean }[] }) => ReactNode);
  },
): ReactNode {
  return createElement(FieldItemText, { scope: useListField(), ...props });
}

export function ComboboxItemIndicator(
  props: ComponentPropsWithoutRef<"span"> & {
    readonly keepMounted?: boolean | undefined;
    readonly render?:
      | ((props: Record<string, unknown>, state: { readonly selected: boolean }) => ReactNode)
      | undefined;
  },
): ReactNode {
  return createElement(FieldItemIndicator, props);
}

export function ComboboxItemIcon({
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

/** The chosen item's icon, beside the input. Empty while nothing is chosen. */
export function ComboboxValueIcon({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  const scope = useListField();
  const chosen = scope?.values[0];
  const display = children ?? (chosen === undefined ? undefined : scope?.iconFor(chosen));
  return createElement(
    "span",
    { "data-part": "value-icon", "data-slot": "combobox-value-icon", "aria-hidden": "true", ...rest },
    display,
  );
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
  const scope = useListField();
  const labels = scope?.values.map(scope.labelFor) ?? [];
  const count = countProp ?? labels.length;
  if (render !== undefined) {
    return render({ "data-part": "chips-overflow", ...rest } as ComponentPropsWithoutRef<"span">, {
      count,
      labels,
    });
  }
  return createElement("span", { "data-part": "chips-overflow", ...rest }, children);
}

export function ComboboxGroup(props: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { label: _label, ...rest } = props;
    return createElement("div", { role: "group", "data-part": "group", ...rest });
  }
  return createElement(FieldGroup, { scope, ...props });
}

export function ComboboxGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const scope = useListField();
  if (scope === null) return createElement("div", { "data-part": "label", "data-scope": "group", ...props });
  return createElement(FieldGroupLabel, { scope, ...props });
}

export function ComboboxSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", {
    role: "separator",
    "data-part": "separator",
    "data-slot": "combobox-separator",
    ...props,
  });
}

export function ComboboxSelectAll(
  props: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
    readonly children?:
      | ReactNode
      | ((state: { readonly checked: boolean; readonly indeterminate: boolean }) => ReactNode);
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { children, ...rest } = props;
    const content =
      typeof children === "function" ? children({ checked: false, indeterminate: false }) : (children ?? "Select all");
    return createElement("div", { role: "option", "data-part": "select-all", ...rest }, content);
  }
  return createElement(FieldSelectAll, { scope, ...props });
}

// Decoration, kept out of an item's label: see `asDecoration`.
asDecoration(ComboboxItemIndicator);
asItemIcon(ComboboxItemIcon);
asDecoration(ComboboxValueIcon);

asListItem(ComboboxItem);
