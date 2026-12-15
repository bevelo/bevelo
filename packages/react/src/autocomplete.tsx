import type { ListDataItem } from "./compound-helpers";
import { ListItems, type ListParts } from "./list-items";
// The React adapter for the autocomplete primitive.
//
// `autocompletePrimitive` owns the value/text split, the controlled props, the
// filter, the open state, the highlight and every part's attributes; React owns
// every element. The markup a stylesheet keys on:
//
//   div[data-part=root] > label? + input[role=combobox] + button[data-part=trigger]?
//                        + button[data-part=clear]? + div[data-part=popup]
//
// The popup always renders (its id is the input's `aria-controls`) and is
// `hidden` while closed; while open it holds exactly one of the loading status,
// the empty status or the listbox.
//
// What stays here, because the kernel has no element:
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

import { Fragment, createElement, useMemo } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import * as AutocompleteParts from "./autocomplete-parts";
import { createDetails } from "@bevelo/core";
import type { AutocompleteFilter, ChangeDetails, Child, Description, Placement, PopupPlacementProps } from "@bevelo/core";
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
import {
  asItemIcon,
  asListItem,
  definedProps,
  nodeText,
  renderMirrorIcon,
  useOpenChangeComplete,
} from "./compound-helpers";
import {
  FieldClear,
  FieldContent,
  FieldEmpty,
  FieldGroup,
  FieldGroupLabel,
  FieldInput,
  FieldItem,
  FieldItemText,
  FieldLabel,
  FieldList,
  FieldStatus,
  FieldTrigger,
  ListFieldRoot,
  useListField,
  useListFieldRoot,
} from "./list-field";
import type { InputState, ItemState, ListFieldProps, ListState, ListStatusState } from "./list-field";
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

export type AutocompleteProps = PopupPlacementProps & {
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
   * Icons for suggestions, keyed by the suggestion's text. A `Child`
   * description or a React node.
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
  loop?: boolean | undefined;
  openOnFocus?: boolean | undefined;
  submitOnSelect?: boolean | undefined;
  /** Highlights the first match while typing, so Enter chooses it. */
  autoHighlight?: boolean | undefined;
  /** Fills in the rest of the first match after the caret, selected. */
  inlineComplete?: boolean | undefined;
  /** The element the suggestions portal into. Defaults to the document body. */
  container?: HTMLElement | DocumentFragment | null | (() => HTMLElement | DocumentFragment | null | undefined) | undefined;
  /** Preferred side of the suggestions; flips when there is no room. */
  placement?: Placement | undefined;
  onSubmit?: ((value: string) => void) | undefined;
  items?: ListData | undefined;
  emptyItems?: ListData | undefined;
  /** Form field name the input's text submits under. */
  name?: string | undefined;
  /** Id of a form elsewhere on the page the input belongs to. */
  form?: string | undefined;
  /** Marks the input required for native form validation. */
  required?: boolean | undefined;
  /** Reports the text as it changes. `details.reason` names the cause, and
   * `details.cancel()` keeps the current text when the field owns it. */
  onChange?: ((value: string, details: ChangeDetails<string>) => void) | undefined;
  /** Reports every keystroke, including text the host controls. */
  onInput?: ((query: string) => void) | undefined;
  onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  /** Reports a controlled open change once its render has settled. */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  /** Asks for the next page when the highlight reaches the last row or the list is scrolled near its end. Pass `undefined` on the last page. Needs composed parts or `items`. */
  onLoadMore?: (() => void | Promise<void>) | undefined;
  /** The status row shown at the end of the list while `onLoadMore` is pending. */
  loadingMoreLabel?: string | undefined;
  /** Says how many rows match once typing pauses. Defaults to "1 result" and "2 results". */
  getCountLabel?: ((count: number) => string) | undefined;
  /** Says that a chip was removed, from its label. Defaults to "Chile removed". */
  getRemovedLabel?: ((label: string) => string) | undefined;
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

/** The native form attributes the input carries, only those the host gave. */
function fieldAttributes(
  name: string | undefined,
  form: string | undefined,
  required: boolean | undefined,
): { readonly name?: string; readonly form?: string; readonly required?: boolean } {
  return {
    ...(name === undefined ? {} : { name }),
    ...(form === undefined ? {} : { form }),
    ...(required === undefined ? {} : { required }),
  };
}

/** Stable empty default: a fresh array on every render would look like a change. */
const NO_OPTIONS: readonly string[] = [];
const NO_ITEMS: ListData = [];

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


function AutocompleteCompound(props: AutocompleteProps): ReactNode {
  const {
    value,
    defaultValue,
    query,
    options: _o,
    label,
    showLabel: _sl,
    trigger: _tr,
    optionIcons: _oi,
    disabled,
    readOnly,
    loading = false,
    status,
    open,
    defaultOpen,
    loop = false,
    openOnFocus,
    submitOnSelect,
    autoHighlight,
    inlineComplete,
    onSubmit,
    items,
    emptyItems,
    name,
    form,
    required,
    onChange,
    onInput,
    onOpenChange,
    onOpenChangeComplete,
    onHighlight,
    onLoadMore,
    loadingMoreLabel,
    getCountLabel,
    getRemovedLabel,
    filter,
    container,
    placement,
    side,
    align,
    offset,
    alignOffset,
    padding,
    boundary,
    controller,
    children,
    id: _id,
    idSeed: _ids,
    render: _r,
    ...element
  } = props;
  const scope = useListFieldRoot({
    kind: "autocomplete",
    value,
    defaultValue,
    text: query,
    open,
    defaultOpen,
    disabled,
    readOnly,
    required,
    name,
    form,
    loop,
    autoHighlight,
    inlineComplete,
    openOnFocus,
    submitOnSelect,
    status: status ?? (loading ? "loading" : "idle"),
    items,
    emptyItems,
    filter: typeof filter === "function" ? (option, text) => filter(option.label || option.value, text) : filter,
    container,
    placement,
    side,
    align,
    offset,
    alignOffset,
    padding,
    boundary,
    onChange: onChange as ListFieldProps["onChange"],
    onInput,
    onOpenChange,
    onHighlight,
    onSubmit,
    onLoadMore,
    loadingMoreLabel,
    getCountLabel,
    getRemovedLabel,
    children,
  });
  useOpenChangeComplete(scope.open, onOpenChangeComplete);

  const controllerApi = useMemo<AutocompleteApi>(
    () => ({
      open: scope.imperative.open,
      close: scope.imperative.close,
      toggle: () => (scope.open ? scope.imperative.close() : scope.imperative.open()),
      text: () => scope.displayed,
      typeText: scope.imperative.typeText,
      value: () => scope.displayed,
      isOpen: () => scope.open,
      setValue: (v: string) => scope.imperative.setValue(v),
      select: (v: string) => scope.imperative.setValue(v),
      clear: () => scope.clear(),
      visible: scope.imperative.visible,
      activeOption: () => scope.active,
      move: () => {},
      commit: () => {
        if (scope.active !== undefined) scope.choose(scope.active);
      },
      inputId: () => scope.ids.input,
      listboxId: () => scope.ids.listbox,
      popupId: () => "",
      labelId: () => scope.ids.label,
      optionId: () => "",
      focus: () => scope.inputRef.current?.focus(),
    }),
    [scope],
  );
  useControllerAttach(controller, controllerApi);

  return createElement(ListFieldRoot, {
    scope,
    element: { ...element, ...(label ? { "aria-label": label } : {}) },
    children,
  });
}

export function Autocomplete(props: AutocompleteProps): ReactNode {
  // Children are the compound parts; the data path renders its own from `options`.
  if (props.children !== undefined || props.items !== undefined) {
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
    loop: _lp,
    openOnFocus = false,
    submitOnSelect: _sos,
    autoHighlight: _ah,
    inlineComplete: _ic,
    container: _ct,
    placement: _pl,
    side: _si,
    align: _al,
    offset: _of,
    alignOffset: _ao,
    padding: _pd,
    boundary: _bd,
    onSubmit: _osub,
    items: _its,
    emptyItems: _eits,
    name,
    form,
    required,
    onChange,
    onInput,
    onOpenChange: _ooc,
    onHighlight: _ohl,
    onLoadMore: _olm,
    loadingMoreLabel: _lml,
    getCountLabel: _gcl,
    getRemovedLabel: _grl,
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

  const handle = usePrimitive(autocompletePrimitive, definedProps({
    value,
    defaultValue,
    query,
    options,
    label,
    showLabel,
    trigger,
    optionIcons,
    disabled,
    loading,
    onChange:
      onChange === undefined
        ? undefined
        : (next: string) =>
            onChange(next, createDetails({ reason: next === "" ? "clear-press" : "item-press" })),
    onInput,
    filter: normalizedFilter,
    id,
    idSeed,
  }));

  const api = handle.api;
  const controllerApi = useMemo<AutocompleteApi>(
    () => ({ ...api, focus: noop }),
    [api],
  );
  useControllerAttach(controller, controllerApi);
  const visible = api.visible();

  const labelNode = usePart(handle, "label", { children: label });
  const input = usePart(handle, "input", {
    ...fieldAttributes(name, form, required),
    // React needs a change handler beside a controlled `value`; the primitive's
    // own listener is the `onInput` one.
    onChange: noop,
    // The primitive opens on every focus; without `openOnFocus` the veto keeps
    // it closed until the user types, presses an arrow or the trigger.
    onFocus: (event: React.FocusEvent<HTMLInputElement>) => {
      if (!openOnFocus) event.preventDefault();
    },
    onClick: () => {
      if (openOnFocus) api.open();
    },
  });
  const triggerNode = usePart(handle, "trigger", {
    children: createElement("span", { "aria-hidden": "true" }, "\u25be"),
  });
  const clearNode = usePart(handle , "clear", { children: "\u00d7" });
  const loadingNode = usePart(handle, "loading", { children: "Loading" });
  const emptyNode = usePart(handle, "empty", { children: "No suggestions" });
  const listbox = usePart(handle, "listbox", {
    children: visible.map((option, index) =>
      createElement(AutocompleteOptionRow, {
        key: option + ":" + String(index),
        handle: handle,
        index,
        option,
        icon: optionIcons?.[option],
      }),
    ),
  });
  const popup = usePart(handle, "popup", {
    children: createElement(Fragment, null, loadingNode, emptyNode, listbox),
  });

  return usePart<AutocompletePartState>(
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, labelNode, input, triggerNode, clearNode, popup),
    },
    render,
  );
}

Autocomplete.displayName = "Autocomplete";

/** A controller for an `Autocomplete`: its api, once the field is mounted. */
export function createAutocompleteController(): Controller<AutocompleteApi> {
  return createController<AutocompleteApi>();
}

export function AutocompleteContent(
  props: ComponentPropsWithoutRef<"div"> & {
    /** Keeps the content in the page while the list is closed. */
    readonly keepMounted?: boolean | undefined;
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { keepMounted: _keep, ...dom } = props;
    return createElement("div", { "data-part": "popup", ...dom });
  }
  return createElement(FieldContent, { scope, ...props });
}

export function AutocompleteList(
  props: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
    readonly children?: ReactNode | ((state: ListState) => ReactNode);
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { children, ...rest } = props;
    const content = typeof children === "function" ? children({ items: NO_ITEMS, highlightedValue: undefined }) : children;
    return createElement("div", { role: "listbox", "data-part": "listbox", ...rest }, content);
  }
  return createElement(FieldList, { scope, ...props });
}

export function AutocompleteInput(
  props: Omit<ComponentPropsWithoutRef<"input">, "className"> & {
    readonly className?: string | ((state: InputState) => string | undefined) | undefined;
    readonly ref?: Ref<HTMLInputElement> | undefined;
  },
): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { className, ...rest } = props;
    return AutocompleteParts.AutocompleteInputPart({
      ...rest,
      className: typeof className === "function" ? className({ open: false, disabled: false }) : className,
    });
  }
  return createElement(FieldInput, { scope, ...props });
}

export function AutocompleteTrigger({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly children?: ReactNode | ((state: { readonly open: boolean; readonly disabled: boolean }) => ReactNode);
}): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const content = typeof children === "function" ? children({ open: false, disabled: false }) : children;
    return AutocompleteParts.AutocompleteTriggerPart({ ...rest, children: content });
  }
  return createElement(FieldTrigger, { scope, ...rest, children });
}

export function AutocompleteClear(
  props: ComponentPropsWithoutRef<"button"> & { readonly keepMounted?: boolean | undefined },
): ReactNode {
  const { keepMounted: _keepMounted, ...rest } = props;
  const scope = useListField();
  if (scope === null) return AutocompleteParts.AutocompleteClearPart(rest);
  return createElement(FieldClear, { scope, ...rest });
}

export function AutocompleteLabel(props: ComponentPropsWithoutRef<"label">): ReactNode {
  const scope = useListField();
  if (scope === null) return AutocompleteParts.AutocompleteLabelPart(props);
  return createElement(FieldLabel, { scope, ...props });
}

export function AutocompleteEmpty({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?: ReactNode | ((state: ListStatusState) => ReactNode);
}): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const content =
      typeof children === "function"
        ? children({ empty: false, loading: false, count: 0, query: "", status: "idle" })
        : children;
    return AutocompleteParts.AutocompleteEmptyPart({ ...rest, children: content });
  }
  return createElement(FieldEmpty, { scope, ...rest, children });
}

export function AutocompleteStatus({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?: ReactNode | ((state: ListStatusState) => ReactNode);
}): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const content =
      typeof children === "function"
        ? children({ loading: false, count: 0, query: "", empty: true, status: "idle" })
        : children;
    return createElement("div", { role: "status", "data-part": "status", ...rest }, content);
  }
  return createElement(FieldStatus, { scope, ...rest, children });
}

export function AutocompleteGroup(props: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  const scope = useListField();
  if (scope === null) {
    const { label: _label, ...rest } = props;
    return createElement("div", { role: "group", "data-part": "group", ...rest });
  }
  return createElement(FieldGroup, { scope, ...props });
}

export function AutocompleteGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const scope = useListField();
  if (scope === null) return createElement("div", { "data-part": "label", "data-scope": "group", ...props });
  return createElement(FieldGroupLabel, { scope, ...props });
}

export function AutocompleteSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", {
    role: "separator",
    "data-part": "separator",
    "data-slot": "autocomplete-separator",
    ...props,
  });
}

export function AutocompleteItemText(
  props: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly children?:
      | ReactNode
      | ((state: { readonly segments: readonly { readonly text: string; readonly match: boolean }[] }) => ReactNode);
  },
): ReactNode {
  return createElement(FieldItemText, { scope: useListField(), ...props });
}

export const AutocompleteItemIcon = /* @__PURE__ */ asItemIcon(
  function AutocompleteItemIcon({
    mirror,
    ...props
  }: ComponentPropsWithoutRef<"span"> & {
    /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
    readonly mirror?: boolean | undefined;
  }): ReactNode {
    return renderMirrorIcon(mirror, props as Record<string, unknown>, { "data-part": "icon" });
  },
);

/** An item's render state; `active` and `highlighted` both say the item is highlighted. */
type AutocompleteItemState = ItemState & { readonly active: boolean };

export const AutocompleteItem = /* @__PURE__ */ asListItem(
  function AutocompleteItem({
    value,
    index: _index,
    render,
    onSelect,
    children,
    ...props
  }: Omit<ComponentPropsWithoutRef<"div">, "onSelect"> & {
    readonly value?: string | undefined;
    readonly label?: string | undefined;
    readonly keywords?: readonly string[] | undefined;
    readonly disabled?: boolean | undefined;
    readonly index?: number | undefined;
    readonly render?:
      | ReactElement
      | ((props: Record<string, unknown>, state: AutocompleteItemState) => ReactNode)
      | undefined;
    readonly onSelect?: (() => void) | undefined;
  }): ReactNode {
    const scope = useListField();
    const key = value ?? props.label ?? nodeText(children);
    if (scope === null) {
      const { label: _label, keywords: _keywords, disabled: _disabled, ...rest } = props;
      return createElement("div", { role: "option", "data-part": "option", ...rest }, children);
    }
    return createElement(FieldItem, {
      scope,
      value: key,
      ...props,
      children,
      ...(onSelect === undefined ? {} : { onSelect: () => onSelect() }),
      ...(render === undefined
        ? {}
        : {
            render:
              typeof render === "function"
                ? (p: Record<string, unknown>, state: ItemState) => render(p, { ...state, active: state.highlighted })
                : render,
          }),
    });
  },
);

/** Renders this list's data with its own parts, for custom layouts. */
export function AutocompleteItems({ items }: { readonly items: readonly ListDataItem[] }) {
  return ListItems({
    items,
    parts: {
      Item: AutocompleteItem,
      Group: AutocompleteGroup,
      GroupLabel: AutocompleteGroupLabel,
      Separator: AutocompleteSeparator,
    } satisfies ListParts,
  });
}


/** The arrow drawn beside an autocomplete trigger. */
export function AutocompleteArrow(props: ComponentPropsWithoutRef<"span">) {
  return createElement("span", { "aria-hidden": "true", "data-part": "arrow", ...props });
}

// Compatibility names for this entry.
export * from "./compat/autocomplete";
