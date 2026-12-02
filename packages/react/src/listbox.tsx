/**
 * @stable
 */
import { createContext, createElement, Fragment, isValidElement, useContext, useEffect, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { listboxPrimitive } from "@bevelo/core";
import type {
  IndexedOption,
  ListboxOption,
  OptionSection,
  PrimitiveListboxApi,
  PrimitiveListboxOptions,
  PrimitiveListboxState,
  ValueChange,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, renderElement } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import { flattenListData, nodeText } from "./compound-helpers";
import type { ListDataItem } from "./compound-helpers";
import { useEntryRegistry, useRegisterEntry } from "./compound-registry";

// The headless path for Listbox: the primitive owns the option model, the
// selection, the active row and the keyboard; React owns every element.
//
// Markup is the view-based component's own: `div[role=listbox][data-slot=listbox]`
// with one `div[role=option][data-slot=listbox-item]` per host-array position,
// wrapped in `div[role=group][data-slot=listbox-group]` for a run of consecutive
// rows that share a heading, with the optional icon and indicator spans inside
// the row. `onChange` and the older `onValueChange` are folded by the kernel, so
// a host writes either and gets one call per gesture.
//
// What stays here: rendering the rows (the kernel has no children — plan
// W1-14), focusing the root after a row press (the kernel has no element —
// plan W1-11), and the controller that carries the api.

/** The root's part state, as a render function sees it. */
export interface ListboxPartState {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly activeValue: string | undefined;
  readonly activeIndex: number | undefined;
  readonly multiple: boolean;
  readonly disabled: boolean;
}

/** The imperative surface: the primitive's api plus focus, selectAll, and clear. */
export type ListboxApi = PrimitiveListboxApi & {
  focus(): void;
  selectAll(): void;
  clear(): void;
};

export type ListData = readonly ListDataItem[];

export type ListboxProps = {
  /** The host's selection. A present value makes selection controlled. */
  value?: string | readonly string[] | null | undefined;
  /** What is selected when the host does not control it. */
  defaultValue?: string | readonly string[] | null | undefined;
  multiple?: boolean | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Axis for arrow navigation. */
  orientation?: "horizontal" | "vertical" | undefined;
  /** Accessible name of the listbox. */
  label?: string | undefined;
  options?: readonly ListboxOption[] | undefined;
  /** Alias for `options`. */
  items?: ListData | undefined;
  /** Renders the selected-state indicator in each selected row. */
  indicator?: boolean | undefined;
  onChange?: ValueChange | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ValueChange | undefined;
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  children?: ReactNode;
  /** Id prefix for the option ids. */
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<ListboxPartState>, ListboxPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`focus`, `select`, `values`, ...) while mounted. */
  controller?: Controller<ListboxApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type Handle = HeadlessHandle<PrimitiveListboxOptions, PrimitiveListboxState, PrimitiveListboxApi>;

/** The options a host that passed none gets: one identity, not a new array. */
const EMPTY_OPTIONS: readonly ListboxOption[] = [];

interface RowProps {
  readonly handle: Handle;
  readonly entry: IndexedOption;
}

/**
 * One option row. It is a component of its own because the primitive addresses a
 * repetition by index and React's hooks may not be called in a loop: each row
 * calls the icon, indicator and option parts once, in a fixed order.
 */
function ListboxRow(props: RowProps): ReactNode {
  const { handle, entry } = props;
  const option = entry.option;
  const icon = usePart(
    handle as never,
    "icon",
    option.icon === undefined ? {} : { children: descriptionNodes([option.icon]) },
    undefined,
    { index: entry.index },
  );
  const indicator = usePart(
    handle as never,
    "indicator",
    { children: "\u2713" },
    undefined,
    { index: entry.index },
  );
  return usePart(
    handle as never,
    "option",
    {
      children: createElement(Fragment, null, icon, option.label, indicator),
    },
    undefined,
    { index: entry.index },
  );
}

interface SectionProps {
  readonly handle: Handle;
  readonly section: OptionSection;
  readonly index: number;
}

/** A group wrapper is a part too, so its role and label come from the primitive. */
function ListboxSection(props: SectionProps): ReactNode {
  const { handle, section, index } = props;
  return usePart(
    handle as never,
    "group",
    {
      children: section.options.map((entry) =>
        createElement(ListboxRow, {
          key: entry.option.value,
          handle,
          entry,
        }),
      ),
    },
    undefined,
    { index },
  );
}

const ListboxCompoundContext = createContext<{
  readonly handle: Handle;
  readonly state: ListboxPartState;
  readonly indexByValue: Map<string, number>;
  /** Values the root found in its own children. */
  readonly walked: ReadonlySet<string>;
  readonly register: (option: ListboxOption) => () => void;
} | null>(null);
const ListboxItemStateContext = createContext<{ readonly selected: boolean } | null>(null);

function extractListboxOptions(children: ReactNode): ListboxOption[] {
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
    if (el.type === ListboxGroup) {
      const kids = el.props["children"] as ReactNode;
      const arr = Array.isArray(kids) ? kids : [kids];
      const lbl = arr.find((k) => isValidElement(k) && k.type === ListboxGroupLabel);
      const gLabel =
        typeof el.props["label"] === "string"
          ? el.props["label"]
          : isValidElement(lbl)
            ? nodeText((lbl.props as { children?: ReactNode }).children)
            : undefined;
      walk(kids, gLabel);
      return;
    }
    if (el.type === ListboxItem) {
      const val = typeof el.props["value"] === "string" ? el.props["value"] : "";
      const labelProp = el.props["label"];
      const textVal = typeof labelProp === "string" ? labelProp : nodeText(el.props["children"] as ReactNode);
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

export function Listbox(props: ListboxProps): ReactNode {
  const {
    value,
    defaultValue,
    multiple = false,
    disabled = false,
    readOnly = false,
    orientation,
    label = "",
    options,
    items,
    indicator = false,
    onChange,
    onValueChange,
    onHighlight,
    children,
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const extracted = useMemo(
    () => (options === undefined && children !== undefined ? extractListboxOptions(children) : EMPTY_OPTIONS),
    [options, children],
  );
  const flattenedItems = useMemo(
    () => (items === undefined ? undefined : flattenListData(items)),
    [items],
  );
  // Items the walk cannot see (inside another component) register once mounted.
  const registry = useEntryRegistry<ListboxOption>();
  const { withRegistered } = registry;
  const compoundOptions = useMemo(
    () => withRegistered(extracted),
    [withRegistered, extracted],
  );
  const walked = useMemo(
    () => new Set(extracted.map((option) => option.value)),
    [extracted],
  );
  const isCompound = children !== undefined && (options === undefined || items !== undefined);
  const resolvedOptions = options ?? flattenedItems ?? (isCompound ? compoundOptions : EMPTY_OPTIONS);
  const resolvedValue = value === null ? undefined : value;
  const resolvedDefaultValue = defaultValue === null ? undefined : defaultValue;
  const effectiveValue =
    resolvedValue !== undefined
      ? resolvedValue
      : readOnly
        ? (resolvedDefaultValue ?? (multiple ? [] : ""))
        : undefined;
  const resolvedLabel =
    label || (typeof element["aria-label"] === "string" ? element["aria-label"] : "");

  const handle = usePrimitive(listboxPrimitive, {
    ...(effectiveValue === undefined ? {} : { value: effectiveValue }),
    ...(resolvedDefaultValue === undefined ? {} : { defaultValue: resolvedDefaultValue }),
    multiple,
    disabled,
    label: resolvedLabel,
    options: resolvedOptions,
    indicator,
    // Both names go in: the kernel folds the alias and calls it once.
    ...(readOnly || onChange === undefined ? {} : { onChange }),
    ...(readOnly || onValueChange === undefined ? {} : { onValueChange }),
    ...(id === undefined ? {} : { id }),
  });

  const api = handle.api;
  const state = handle.state as unknown as ListboxPartState;
  const prevActiveRef = useRef<string | undefined>(state.activeValue);
  const onHighlightRef = useRef(onHighlight);
  onHighlightRef.current = onHighlight;
  useEffect(() => {
    if (prevActiveRef.current !== state.activeValue) {
      prevActiveRef.current = state.activeValue;
      onHighlightRef.current?.(state.activeValue, { index: state.activeIndex ?? -1 });
    }
  }, [state.activeValue, state.activeIndex]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sections = api.sections() as readonly OptionSection[];
  const indexByValue = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sections) {
      for (const entry of s.options) {
        map.set(entry.option.value, entry.index);
      }
    }
    return map;
  }, [sections]);

  const controllerApi = useMemo<ListboxApi>(
    () => ({
      ...api,
      focus: () => rootRef.current?.focus(),
      selectAll: () => {
        const all = api
          .entries()
          .filter((entry) => entry.option.disabled !== true)
          .map((entry) => entry.option.value);
        api.writeSelection(all, multiple ? all : all[0] ?? "");
      },
      clear: () => {
        api.writeSelection([], multiple ? [] : "");
      },
    }),
    [api, multiple],
  );
  useControllerAttach(controller, controllerApi);

  const sectionNodes = isCompound
    ? children
    : sections.map((section, index) =>
        section.group === undefined
          ? section.options.map((entry) =>
              createElement(ListboxRow, {
                key: entry.option.value,
                handle,
                entry,
              }),
            )
          : createElement(ListboxSection, {
              key: `section:${index}`,
              handle,
              section,
              index,
            }),
      );

  // The host's ref is the root element; the wrapper also keeps the node so a
  // row press or the controller can move focus back to the list.
  const capture = useMemo(
    () =>
      mergeRefs<HTMLDivElement>((node) => {
        rootRef.current = node;
      }, ref as Ref<HTMLDivElement> | undefined),
    [ref],
  );

  const root = usePart<ListboxPartState>(
    handle as never,
    "root",
    {
      ...element,
      ...(orientation === undefined ? {} : { "data-orientation": orientation }),
      ...(readOnly ? { "aria-readonly": "true", "data-readonly": "" } : {}),
      className,
      style,
      ref: capture,
      children: createElement(Fragment, null, sectionNodes),
    },
    render,
  );

  if (!isCompound) {
    return root;
  }
  return createElement(
    ListboxCompoundContext.Provider,
    { value: { handle, state, indexByValue, walked, register: registry.register } },
    root,
  );
}

Listbox.displayName = "listbox";

/** A controller for a `Listbox`: its api, once the list is mounted. */
export function createListboxController<_Value = string, _Multiple = boolean>(): Controller<ListboxApi> {
  return createController<ListboxApi>();
}

interface ListboxItemState {
  readonly index: number;
  readonly value: string | undefined;
  readonly label: string | undefined;
  readonly disabled: boolean;
  readonly selected: boolean;
  readonly active: boolean;
}

export function ListboxItem({
  value,
  disabled,
  label,
  index: explicitIndex,
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly label?: string | undefined;
  readonly index?: number | undefined;
  readonly render?: RenderProp<PartElementProps<ListboxItemState>, ListboxItemState> | undefined;
  readonly children?: ReactNode | ((state: ListboxItemState) => ReactNode) | undefined;
}): ReactNode {
  const scope = useContext(ListboxCompoundContext);
  const registeredLabel = label ?? (typeof children === "function" ? "" : nodeText(children));
  useRegisterEntry<ListboxOption>(
    scope?.register,
    {
      value,
      label: registeredLabel || value,
      ...(disabled === true ? { disabled: true } : {}),
    },
    scope === null || scope.walked.has(value),
  );
  if (scope === null) {
    const fallbackState: ListboxItemState = {
      index: explicitIndex ?? 0,
      value,
      label,
      disabled: disabled === true,
      selected: false,
      active: false,
    };
    return renderElement(
      "div",
      {
        role: "option",
        "data-part": "option",
        "data-value": value,
        "aria-disabled": disabled ? "true" : undefined,
        ...rest,
        children,
      },
      render as RenderProp<PartElementProps<ListboxItemState>, ListboxItemState> | undefined,
      fallbackState,
    );
  }
  const index = scope.indexByValue.get(value) ?? explicitIndex;
  if (index === undefined) return null;
  const selected = scope.state.values.includes(value);
  return createElement(
    ListboxItemStateContext.Provider,
    { value: { selected } },
    createElement(OptionPart, { handle: scope.handle, index, host: { ...rest, children }, render }),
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

export function ListboxItemIndicator({ children, ...rest }: ComponentPropsWithoutRef<"span">): ReactNode {
  const item = useContext(ListboxItemStateContext);
  if (item !== null && !item.selected) return null;
  return createElement("span", { "data-part": "indicator", "aria-hidden": "true", ...rest }, children);
}
export function ListboxItemIcon({
  mirror,
  style,
  ...rest
}: ComponentPropsWithoutRef<"span"> & { readonly mirror?: boolean | undefined }): ReactNode {
  return createElement("span", {
    "data-part": "icon",
    "aria-hidden": "true",
    ...(mirror ? { "data-mirror": "" } : {}),
    style: mirror ? { transform: "scaleX(-1)", ...style } : style,
    ...rest,
  });
}
export function ListboxGroup({
  label: _label,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly label?: string | undefined }): ReactNode {
  return createElement("div", { role: "group", "data-part": "group", ...rest }, children);
}
export function ListboxGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "label", "data-scope": "group", ...props });
}
export function ListboxSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-part": "separator", ...props });
}

