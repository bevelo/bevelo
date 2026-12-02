// The React adapter for the command palette primitive.
//
// `commandPrimitive` owns the open graph, the query, the filtered tree and the
// highlight; React owns every element. Markup is the view-based component's:
//
//   div[role=dialog][data-part=panel] > input[role=combobox]
//                                    + div[data-part=status]
//                                    + div[role=listbox] > div[role=group]...
//                                    + div[data-slot=panel-content]
//
// The panel is portalled into core's layer root, exactly as the view-based
// component portalled it, and its fixed centring style is the primitive's.
//
// What stays here, because the kernel has no element (plan W1-11):
//
// - the portal and its lifetime. `usePart`'s `portal` flag renders the panel
//   under `layerRoot()` once the client render runs.
// - the layer behaviours: an outside press closes the palette through
//   `bindDismissals`, Tab cycles inside it through `trapFocus`, and the focus
//   that opened it is remembered and restored. All three are bound on open and
//   released on close, so a closed palette neither swallows presses nor holds
//   focus.
// - the field's focus. The primitive bumps `state.focusRequest`; this wrapper
//   performs the focus after the panel is in the document.
// - the host's shortcut registry. Registering a chord is a host-owned effect
//   with a lifecycle, so the wrapper registers `openShortcut` with `shortcuts`
//   and releases it on unmount or when either changes.
// - the input's live `value`. The headless adapter turns the primitive's
//   `value` attribute into a controlled React prop; a no-op change handler keeps
//   React from warning while the primitive's own listener stays on `input`.
//
// @stable — follows semver.

import { Fragment, cloneElement, createContext, createElement, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, KeyboardEvent, ReactElement, ReactNode, Ref } from "react";
import type {
  CommandDismissReason,
  CommandFilter,
  CommandGroup as CommandGroupData,
  CommandItem as CommandItemData,
  ShortcutRegistrar,
} from "@bevelo/core";
import { commandPrimitive } from "@bevelo/core/primitives/command";
import type {
  CommandFlatOption,
  PrimitiveCommandApi,
  PrimitiveCommandOptions,
} from "@bevelo/core/primitives/command";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartOptions } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import type { PartElementProps, RenderProp } from "./primitive";
import { defaultCommandFilter } from "./text-match";
import { nodeText } from "./compound/_helpers";
import * as CommandParts from "./command-parts";

/** A command entry inside `CommandData`. */
export interface CommandDataItem {
  readonly value: string;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly shortcut?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly items?: CommandData | undefined;
  readonly icon?: unknown;
}

/** Structured command list data supported by `<Command items={...} />`. */
export type CommandData = readonly (
  | string
  | CommandDataItem
  | { readonly type: "separator" }
  | { readonly type: "group"; readonly label?: string | undefined; readonly items: CommandData }
)[];

/** The imperative surface for a `Command` palette. */
export type CommandApi = Omit<PrimitiveCommandApi, "run"> & {
  push(page: string): void;
  pop(): void;
  setValue(value: string | null): void;
  setQuery(query: string): void;
  run(id?: string): boolean | void;
  focus(): void;
};

export type CommandFilterProp =
  | CommandFilter
  | boolean
  | "fuzzy"
  | "contains"
  | "startsWith";

/** The panel's part state, as a render function sees it. */
export interface CommandPartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly query: string;
  readonly count: number;
}

export type CommandProps = {
  /** A present value makes the palette controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** A present value makes the query controlled; typing is then reported. */
  query?: string | undefined;
  /** Placeholder for the search field. */
  placeholder?: string | undefined;
  /** The palette's accessible name. */
  label?: string | undefined;
  /** The commands, grouped and titled. */
  groups?: readonly CommandGroupData[] | undefined;
  /** Structured command data for inline compound composition. */
  items?: CommandData | undefined;
  /** Loading status for async command lists. */
  status?: string | undefined;
  onLoadMore?: (() => void) | undefined;
  /** Controlled or uncontrolled inline query alias (`query` / `value`). */
  value?: string | null | undefined;
  defaultValue?: string | undefined;
  onValueChange?:
    | ((value: string | null, details: { readonly index: number }) => void)
    | undefined;
  /** Controlled page stack for multi-page `<CommandPage>` palettes. */
  pages?: readonly string[] | undefined;
  onPagesChange?: ((pages: string[]) => void) | undefined;
  /** Controlled page stack identifier for `<CommandPage>`. */
  page?: string | undefined;
  onPageChange?: ((page: string | undefined) => void) | undefined;
  /** Reports the id of the command that was run. */
  onRun?: ((id: string) => void) | undefined;
  /** Alias for `onRun` in inline command composition. */
  onAction?: ((id: string) => void) | undefined;
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  /** Reports every open request; the host owns what follows. */
  onOpenChange?:
    | ((open: boolean, reason: CommandDismissReason) => void)
    | undefined;
  /** Reports typing; required for a controlled query to be useful. */
  onInput?: ((query: string) => void) | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Overrides label+keyword matching. */
  filter?: CommandFilterProp | undefined;
  /**
   * A chord that opens the palette, like "mod+k". Structural: any object with a
   * `register` method works — normally `createShortcuts()`.
   */
  shortcuts?: ShortcutRegistrar | undefined;
  /** The chord registered with `shortcuts`, e.g. "mod+k". */
  openShortcut?: string | undefined;
  /** Id prefix for the field and the listbox. */
  id?: string | undefined;
  /** The adapter's stable id seed; `id` wins when both are given. */
  idSeed?: string | undefined;
  /** The host's own parts, placed after the palette's rows in the panel. */
  children?: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<CommandPartState>, CommandPartState> | undefined;
  /** The panel element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives `open()`, `close()`, `toggle()` and the rest of the palette's api while mounted. */
  controller?: Controller<CommandApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const noop = (): void => {};

/** Stable empty default: a fresh array on every render would look like a change. */
const NO_GROUPS: readonly CommandGroupData[] = [];

/** One row's content: its icon, label and shortcut. */
function CommandItemRow(props: {
  readonly handle: HeadlessHandle<PrimitiveCommandOptions, unknown, unknown>;
  readonly groupIndex: number;
  readonly itemIndex: number;
  readonly row: CommandFlatOption;
}): ReactNode {
  const address: PartOptions = {
    index: props.itemIndex,
    scope: String(props.groupIndex),
  };
  // Every part is read unconditionally: the hooks cannot be called from a
  // branch, and a part the primitive excludes (no icon, no shortcut) renders
  // null on its own.
  const icon = usePart(props.handle, "item-icon", {
    children: descriptionNodes(props.row.item.icon),
  }, undefined, address);
  const label = usePart(props.handle, "option-label", {
    children: props.row.item.label,
  }, undefined, address);
  const shortcut = usePart(props.handle, "option-shortcut", {
    children: props.row.item.shortcut,
  }, undefined, address);
  return usePart(props.handle, "option", {
    children: createElement(Fragment, null, icon, label, shortcut),
  }, undefined, address);
}

/**
 * One group. A component of its own: the number of groups depends on the
 * filter, and hooks cannot be called from a varying loop in the component that
 * owns the list.
 */
function CommandGroupRow(props: {
  readonly handle: HeadlessHandle<PrimitiveCommandOptions, unknown, unknown>;
  readonly groupIndex: number;
  readonly label: string;
  readonly rows: readonly CommandItemData[];
}): ReactNode {
  const heading = usePart(props.handle, "group-label", { children: props.label }, undefined, {
    index: props.groupIndex,
  });
  return usePart(
    props.handle,
    "group",
    {
      children: createElement(
        Fragment,
        null,
        heading,
        ...props.rows.map((item, itemIndex) =>
          createElement(CommandItemRow, {
            key: item.id,
            handle: props.handle,
            groupIndex: props.groupIndex,
            itemIndex,
            row: { groupIndex: props.groupIndex, itemIndex, item },
          }),
        ),
      ),
    },
    undefined,
    { index: props.groupIndex },
  );
}

type InternalFilterFn = (
  item: { readonly id: string; readonly label: string; readonly keywords?: readonly string[] },
  query: string,
) => boolean;

function resolveCommandFilter(filter: CommandFilterProp | undefined): InternalFilterFn {
  if (filter === false) return () => true;
  if (typeof filter === "function") {
    return (item, query) =>
      (filter as (entry: { readonly id: string; readonly label: string; readonly keywords?: readonly string[] }, q: string) => boolean)(item, query);
  }
  if (filter === "contains") {
    return (item, query) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      if (item.label.toLowerCase().includes(q)) return true;
      return item.keywords?.some((kw) => kw.toLowerCase().includes(q)) ?? false;
    };
  }
  if (filter === "startsWith") {
    return (item, query) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      if (item.label.toLowerCase().startsWith(q)) return true;
      return item.keywords?.some((kw) => kw.toLowerCase().startsWith(q)) ?? false;
    };
  }
  return defaultCommandFilter;
}

function buildTextSegments(
  text: string,
  query: string,
): readonly { readonly text: string; readonly match: boolean }[] {
  const q = query.trim();
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  const idx = lower.indexOf(qLower);
  if (idx === -1) return [{ text, match: false }];
  const segments: { readonly text: string; readonly match: boolean }[] = [];
  if (idx > 0) segments.push({ text: text.slice(0, idx), match: false });
  segments.push({ text: text.slice(idx, idx + q.length), match: true });
  if (idx + q.length < text.length) segments.push({ text: text.slice(idx + q.length), match: false });
  return segments;
}

interface CommandInlineScope {
  readonly query: string;
  readonly setQuery: (q: string) => void;
  readonly activeValue: string | undefined;
  readonly setActiveValue: (v: string | undefined, index?: number) => void;
  readonly page: string | undefined;
  readonly pushPage: (p: string) => void;
  readonly popPage: () => void;
  readonly filter: InternalFilterFn;
  readonly onRun: ((value: string) => void) | undefined;
  readonly status: string;
  readonly items: CommandData;
  readonly hasTreeMatch: boolean;
  readonly matchingCount: number;
  readonly registerItem: (
    value: string,
    label: string,
    keywords?: readonly string[],
    disabled?: boolean,
    onSelectRef?: { readonly current: ((value: string) => unknown) | undefined } | undefined,
  ) => () => void;
  readonly itemsRef: {
    current: Array<{
      value: string;
      label: string;
      keywords?: readonly string[] | undefined;
      disabled?: boolean | undefined;
      onSelectRef?: { readonly current: ((value: string) => unknown) | undefined } | undefined;
    }>;
  };
  readonly itemsVersion: number;
}
const CommandInlineContext = createContext<CommandInlineScope | null>(null);
const CommandItemScopeContext = createContext<{
  readonly label: string;
  readonly shortcut: string;
} | null>(null);

function inlineTreeHasMatch(
  node: ReactNode,
  query: string,
  filter: InternalFilterFn,
): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => inlineTreeHasMatch(child as ReactNode, query, filter));
  }
  if (!isValidElement(node)) return false;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === CommandItem) {
    if (!query) return true;
    const textLabel = nodeText(el.props["children"] as ReactNode);
    const id = typeof el.props["value"] === "string" ? el.props["value"] : textLabel;
    const keywords = el.props["keywords"] as readonly string[] | undefined;
    return filter(
      { id, label: textLabel, ...(keywords ? { keywords } : {}) },
      query,
    );
  }
  return inlineTreeHasMatch(el.props["children"] as ReactNode, query, filter);
}

function hasInlineCommandParts(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => hasInlineCommandParts(c as ReactNode));
  if (!isValidElement(node)) return false;
  if (node.type === Fragment) return hasInlineCommandParts((node.props as { children?: ReactNode }).children);
  if (
    node.type === CommandInput ||
    node.type === CommandList ||
    node.type === CommandGroup ||
    node.type === CommandItem ||
    node.type === CommandPage ||
    node.type === CommandStatus
  ) {
    return true;
  }
  return hasInlineCommandParts((node.props as { children?: ReactNode }).children);
}

function CommandInline(props: CommandProps): ReactNode {
  const {
    query: controlledQuery,
    value: controlledValue,
    defaultValue = "",
    onInput,
    onQueryChange,
    onValueChange,
    onRun,
    onAction,
    onHighlight,
    page: pageProp,
    pages: pagesProp,
    onPagesChange,
    items: itemsProp,
    status: statusProp = "idle",
    filter: filterProp,
    label = "Command",
    className,
    style,
    ref,
    controller,
    children,
    placeholder: _p,
    open: _o,
    defaultOpen: _do,
    groups: _g,
    onOpenChange: _oo,
    onLoadMore: _olm,
    shortcuts: _sc,
    openShortcut: _os,
    id: _id,
    idSeed: _ids,
    render: _r,
    onPageChange,
    ...rest
  } = props;
  const filter = useMemo(() => resolveCommandFilter(filterProp), [filterProp]);
  const [uncontrolledQuery, setUncontrolledQuery] = useState("");
  const query = controlledQuery ?? uncontrolledQuery;
  const [uncontrolledValue, setUncontrolledValue] = useState<string | undefined>(
    defaultValue || undefined,
  );
  const effectiveControlledVal = controlledValue === null ? undefined : controlledValue;
  const activeValueProp = controlledValue !== undefined ? effectiveControlledVal : uncontrolledValue;
  const [internalPages, setInternalPages] = useState<string[]>(() => (pageProp ? [pageProp] : []));
  const resolvedPages = pagesProp ?? (pageProp !== undefined ? [pageProp] : internalPages);
  const currentPage = resolvedPages.length > 0 ? resolvedPages[resolvedPages.length - 1] : undefined;
  const [itemsVersion, setItemsVersion] = useState(0);
  const rootElRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<
    Array<{
      value: string;
      label: string;
      keywords?: readonly string[] | undefined;
      disabled?: boolean | undefined;
      onSelectRef?: { readonly current: ((value: string) => unknown) | undefined } | undefined;
    }>
  >([]);

  const onRunCombined = onRun ?? onAction;

  const setQuery = useCallback(
    (next: string) => {
      if (controlledQuery === undefined) {
        setUncontrolledQuery(next);
      }
      onInput?.(next);
      onQueryChange?.(next);
    },
    [controlledQuery, onInput, onQueryChange],
  );

  const setActiveValue = useCallback(
    (next: string | undefined, index?: number) => {
      if (controlledValue === undefined) {
        setUncontrolledValue(next);
      }
      const idx =
        index ?? (next === undefined ? -1 : itemsRef.current.findIndex((i) => i.value === next));
      onValueChange?.(next ?? null, { index: idx });
      onHighlight?.(next, { index: idx });
    },
    [controlledValue, onValueChange, onHighlight],
  );

  const pushPage = useCallback(
    (page: string) => {
      const next = [...resolvedPages, page];
      if (pagesProp === undefined) setInternalPages(next);
      onPagesChange?.(next);
      onPageChange?.(page);
    },
    [resolvedPages, pagesProp, onPagesChange, onPageChange],
  );

  const popPage = useCallback(() => {
    const next = resolvedPages.slice(0, -1);
    if (pagesProp === undefined) setInternalPages(next);
    onPagesChange?.(next);
    onPageChange?.(next[next.length - 1]);
  }, [resolvedPages, pagesProp, onPagesChange, onPageChange]);

  const registerItem = useCallback(
    (
      value: string,
      text: string,
      keywords?: readonly string[],
      disabled?: boolean,
      onSelectRef?: { readonly current: ((value: string) => unknown) | undefined } | undefined,
    ) => {
      const entry = { value, label: text, keywords, disabled, onSelectRef };
      itemsRef.current = [...itemsRef.current.filter((i) => i.value !== value), entry];
      setItemsVersion((v) => v + 1);
      return () => {
        itemsRef.current = itemsRef.current.filter((i) => i.value !== value);
        setItemsVersion((v) => v + 1);
      };
    },
    [],
  );

  const matchingEnabled = useMemo(() => {
    void itemsVersion;
    return itemsRef.current.filter(
      (i) =>
        !i.disabled &&
        (!query ||
          filter(
            { id: i.value, label: i.label, ...(i.keywords ? { keywords: i.keywords } : {}) },
            query,
          )),
    );
  }, [itemsVersion, query, filter]);

  const effectiveActiveValue = useMemo(() => {
    if (activeValueProp !== undefined && matchingEnabled.some((i) => i.value === activeValueProp)) {
      return activeValueProp;
    }
    return matchingEnabled[0]?.value;
  }, [activeValueProp, matchingEnabled]);

  const hasTreeMatch = useMemo(
    () => inlineTreeHasMatch(children, query, filter),
    [children, query, filter],
  );

  const controllerApi = useMemo<CommandApi>(
    () => ({
      open: noop,
      close: noop,
      toggle: noop,
      setQuery,
      query: () => query,
      active: () =>
        effectiveActiveValue === undefined
          ? undefined
          : { groupIndex: 0, itemIndex: 0, item: { id: effectiveActiveValue, label: effectiveActiveValue } },
      activeId: () => effectiveActiveValue,
      move: () => {},
      run: (id?: string) => {
        const targetId = id ?? effectiveActiveValue;
        if (targetId === undefined) return false;
        const entry = itemsRef.current.find((i) => i.value === targetId);
        entry?.onSelectRef?.current?.(targetId);
        onRunCombined?.(targetId);
        return true;
      },
      isOpen: () => true,
      count: () => matchingEnabled.length,
      matches: () => [],
      options: () => [],
      runItem: (item) => {
        onRunCombined?.(item.id);
      },
      runActive: () => {
        if (effectiveActiveValue !== undefined) onRunCombined?.(effectiveActiveValue);
      },
      typeQuery: setQuery,
      inputId: () => "",
      listboxId: () => "",
      optionId: () => "",
      groupLabelId: () => "",
      instanceId: () => "",
      push: pushPage,
      pop: popPage,
      setValue: (v: string | null) => setActiveValue(v ?? undefined),
      focus: () => {
        rootElRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      },
    }),
    [setQuery, query, effectiveActiveValue, matchingEnabled.length, onRunCombined, pushPage, popPage, setActiveValue],
  );
  useControllerAttach(controller, controllerApi as never);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      const list = itemsRef.current.filter(
        (i) =>
          !i.disabled &&
          (!query ||
            filter(
              { id: i.value, label: i.label, ...(i.keywords ? { keywords: i.keywords } : {}) },
              query,
            )),
      );
      if (list.length === 0) return;
      const currentIdx = list.findIndex((i) => i.value === effectiveActiveValue);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextIdx = (currentIdx + 1) % list.length;
        const next = list[nextIdx];
        if (next) setActiveValue(next.value, nextIdx);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextIdx = (currentIdx - 1 + list.length) % list.length;
        const next = list[nextIdx];
        if (next) setActiveValue(next.value, nextIdx);
      } else if (e.key === "Home") {
        e.preventDefault();
        setActiveValue(list[0]?.value, 0);
      } else if (e.key === "End") {
        e.preventDefault();
        setActiveValue(list[list.length - 1]?.value, list.length - 1);
      } else if (e.key === "Enter") {
        const chosen = list[currentIdx >= 0 ? currentIdx : 0];
        if (chosen) {
          e.preventDefault();
          chosen.onSelectRef?.current?.(chosen.value);
          onRunCombined?.(chosen.value);
        }
      }
    },
    [effectiveActiveValue, query, filter, onRunCombined, setActiveValue],
  );

  const inlineItems: CommandData = itemsProp ?? [];

  return createElement(
    CommandInlineContext.Provider,
    {
      value: {
        query,
        setQuery,
        activeValue: effectiveActiveValue,
        setActiveValue,
        page: currentPage,
        pushPage,
        popPage,
        filter,
        onRun: onRunCombined,
        status: statusProp,
        items: inlineItems,
        hasTreeMatch,
        matchingCount: matchingEnabled.length,
        registerItem,
        itemsRef,
        itemsVersion,
      },
    },
    createElement(
      "div",
      {
        ...rest,
        role: "region",
        "aria-label": label,
        "data-slot": "command",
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

export function Command(props: CommandProps): ReactNode {
  const {
    open,
    defaultOpen,
    query,
    placeholder = "Type a command…",
    label = "Command palette",
    groups = NO_GROUPS,
    onRun,
    onAction,
    onOpenChange,
    onInput,
    onQueryChange,
    filter,
    shortcuts,
    openShortcut = "",
    id = "",
    idSeed,
    children,
    className,
    style,
    render,
    ref,
    controller,
    value: _v,
    defaultValue: _dv,
    onValueChange: _ov,
    onHighlight: _oh,
    page: _pg,
    onPageChange: _opg,
    pages: _pgs,
    onPagesChange: _opgs,
    items: _its,
    status: _st,
    onLoadMore: _olm,
    ...element
  } = props;

  if (
    props.groups === undefined &&
    open === undefined &&
    defaultOpen === undefined &&
    !props.openShortcut &&
    (hasInlineCommandParts(children) || props.items !== undefined || props.pages !== undefined)
  ) {
    return createElement(CommandInline, props);
  }

  const normalizedFilter = typeof filter === "function" ? (filter as CommandFilter) : undefined;
  const resolvedRun = onRun ?? onAction;

  const handle = usePrimitive(commandPrimitive, {
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    ...(query === undefined ? {} : { query }),
    placeholder,
    label,
    groups,
    ...(resolvedRun === undefined ? {} : { onRun: resolvedRun }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onQueryChange === undefined ? {} : { onQueryChange }),
    ...(normalizedFilter === undefined ? {} : { filter: normalizedFilter }),
    ...(shortcuts === undefined ? {} : { shortcuts }),
    openShortcut,
    id,
    ...(idSeed === undefined ? {} : { idSeed }),
  });

  const api = handle.api;
  const controllerApi = useMemo<CommandApi>(
    () => ({
      ...api,
      push: noop,
      pop: noop,
      setValue: noop,
      focus: noop,
    }),
    [api],
  );
  useControllerAttach(controller, controllerApi as never);
  const matched = api.matches();
  const total = api.count();

  const countText =
    total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands";

  const input = usePart(handle as never, "input", { onChange: noop });
  const status = usePart(handle as never, "status", {
    children: total > 0 ? countText : null,
  });
  const empty = usePart(handle as never, "empty", { children: "No commands found" });
  const list = usePart(handle as never, "list", {
    children: createElement(
      Fragment,
      null,
      ...matched.map((match, groupIndex) =>
        createElement(CommandGroupRow, {
          key: match.group.id,
          handle: handle as never,
          groupIndex,
          label: match.group.label,
          rows: match.items,
        }),
      ),
      total === 0 ? empty : null,
    ),
  });
  const body = createElement(
    "div",
    { "data-slot": "panel-content", style: { display: "contents" } },
    children,
  );

  return usePart<CommandPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, input, status, list, body),
    },
    render as never,
    { portal: true },
  );
}

Command.displayName = "Command";

/** A controller for a `Command` palette: its api, once it is mounted. */
export function createCommandController(): Controller<CommandApi> {
  return createController<CommandApi>();
}

export function CommandInput(props: ComponentPropsWithoutRef<"input">): ReactNode {
  const ctx = useContext(CommandInlineContext);
  if (ctx === null) {
    return CommandParts.CommandInput(props as never);
  }
  const { onChange, ...rest } = props;
  return createElement("input", {
    type: "text",
    role: "combobox",
    "aria-expanded": "true",
    "data-part": "input",
    ...rest,
    value: ctx.query,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      ctx.setQuery(e.target.value);
      onChange?.(e);
    },
  });
}

export function CommandList({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly items: CommandData;
        readonly highlightedValue?: string | undefined;
      }) => ReactNode);
}): ReactNode {
  const ctx = useContext(CommandInlineContext);
  if (ctx === null) {
    const content =
      typeof children === "function"
        ? children({ items: [], highlightedValue: undefined })
        : children;
    return CommandParts.CommandList({ ...rest, children: content } as never);
  }
  const content =
    typeof children === "function"
      ? children({ items: ctx.items, highlightedValue: ctx.activeValue })
      : children;
  return createElement("div", { role: "listbox", "data-part": "list", ...rest }, content);
}

export function CommandEmpty({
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
  const ctx = useContext(CommandInlineContext);
  if (ctx === null) {
    const content =
      typeof children === "function"
        ? children({ empty: false, loading: false, count: 0, query: "", status: "idle" })
        : children;
    return CommandParts.CommandEmpty({ ...rest, children: content } as never);
  }
  const anyRegisteredMatch =
    ctx.itemsRef.current.length > 0 &&
    ctx.itemsRef.current.some(
      (it) =>
        !ctx.query ||
        ctx.filter(
          { id: it.value, label: it.label, ...(it.keywords ? { keywords: it.keywords } : {}) },
          ctx.query,
        ),
    );
  const empty = !(ctx.hasTreeMatch || anyRegisteredMatch);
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

export function CommandGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const ctx = useContext(CommandInlineContext);
  if (ctx === null) {
    return CommandParts.CommandGroupLabel(props as never);
  }
  return createElement("div", { "data-part": "group-label", ...props });
}

export function CommandItemIcon({
  mirror: _mirror,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  readonly mirror?: boolean | undefined;
}): ReactNode {
  const ctx = useContext(CommandInlineContext);
  if (ctx === null) {
    return CommandParts.CommandItemIcon(props as never);
  }
  return createElement("span", { "data-part": "item-icon", "aria-hidden": "true", ...props });
}

export function CommandGroup({
  label,
  heading,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  readonly label?: ReactNode;
  readonly heading?: ReactNode;
}): ReactNode {
  const ctx = useContext(CommandInlineContext);
  if (ctx !== null && ctx.query && !inlineTreeHasMatch(children, ctx.query, ctx.filter)) {
    return null;
  }
  const groupTitle = label ?? heading;
  return createElement(
    "div",
    { role: "group", "data-part": "group", ...rest },
    groupTitle ? createElement("div", { "data-part": "group-label" }, groupTitle) : null,
    children,
  );
}

type CommandItemRenderState = {
  readonly highlighted: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly error: unknown;
};

export function CommandItem({
  value,
  label: labelProp,
  keywords,
  shortcut = "",
  page,
  index: _index,
  disabled = false,
  render,
  onSelect,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect" | "children"> & {
  readonly value?: string | undefined;
  readonly label?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly shortcut?: string | undefined;
  readonly page?: string | undefined;
  readonly index?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly render?:
    | ReactElement
    | RenderProp<PartElementProps<CommandItemRenderState>, CommandItemRenderState>
    | undefined;
  readonly onSelect?: ((value: string) => unknown) | undefined;
  readonly children?: ReactNode | ((state: CommandItemRenderState) => ReactNode);
}): ReactNode {
  const ctx = useContext(CommandInlineContext);
  const textLabel = labelProp ?? (typeof children === "function" ? value ?? "" : nodeText(children));
  const id = value ?? textLabel;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  useEffect(() => {
    if (ctx === null) return;
    return ctx.registerItem(id, textLabel, keywords, disabled, onSelectRef);
  }, [ctx?.registerItem, id, textLabel, keywords, disabled]);

  const active = ctx !== null && ctx.activeValue === id;
  const itemState: CommandItemRenderState = {
    highlighted: active,
    selected: active,
    disabled,
    pending,
    error,
  };
  const body = typeof children === "function" ? children(itemState) : children;

  const runSelection = () => {
    if (disabled) return;
    if (page !== undefined && ctx !== null) {
      ctx.pushPage(page);
    }
    if (onSelect) {
      try {
        const res = onSelect(id);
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
    ctx?.onRun?.(id);
  };

  if (ctx !== null && ctx.query) {
    const matches = ctx.filter(
      { id, label: textLabel, ...(keywords ? { keywords } : {}) },
      ctx.query,
    );
    if (!matches) return null;
  }

  const elementProps: Record<string, unknown> = {
    role: "option",
    tabIndex: -1,
    "data-part": "option",
    "data-value": id,
    "aria-selected": active ? "true" : "false",
    "data-active": active ? "" : undefined,
    "data-highlighted": active ? "" : undefined,
    "data-pending": pending ? "" : undefined,
    "aria-disabled": disabled ? "true" : undefined,
    "data-disabled": disabled ? "" : undefined,
    ...rest,
    onPointerMove: () => {
      if (ctx !== null && !disabled && ctx.activeValue !== id) ctx.setActiveValue(id);
    },
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      runSelection();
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
    CommandItemScopeContext.Provider,
    { value: { label: textLabel, shortcut } },
    rendered,
  );
}

export function CommandItemText({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: {
        readonly segments: readonly { readonly text: string; readonly match: boolean }[];
      }) => ReactNode);
}): ReactNode {
  const ctx = useContext(CommandInlineContext);
  const itemCtx = useContext(CommandItemScopeContext);
  const label = itemCtx?.label ?? "";
  const content =
    typeof children === "function"
      ? children({ segments: buildTextSegments(label, ctx?.query ?? "") })
      : children ?? label;
  return createElement("span", { "data-part": "option-label", ...rest }, content);
}

export function CommandShortcut({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?: ReactNode | ((state: { readonly text: string }) => ReactNode);
}): ReactNode {
  const itemCtx = useContext(CommandItemScopeContext);
  const text = itemCtx?.shortcut ?? "";
  const content =
    typeof children === "function" ? children({ text }) : children ?? text;
  return createElement(
    "span",
    { "data-part": "option-shortcut", "aria-hidden": "true", ...rest },
    content,
  );
}

export function CommandSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "separator", "data-slot": "command-separator", ...props });
}

export function CommandPage({
  id,
  value,
  children,
}: {
  readonly id?: string | undefined;
  readonly value?: string | undefined;
  readonly children?: ReactNode;
}): ReactNode {
  const ctx = useContext(CommandInlineContext);
  const pageKey = id ?? value;
  if (ctx && ctx.page !== pageKey) return null;
  return createElement(Fragment, null, children);
}

export function CommandStatus({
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
  const ctx = useContext(CommandInlineContext);
  if (ctx === null) {
    const content =
      typeof children === "function"
        ? children({ loading: false, count: 0, query: "", empty: false, status: "idle" })
        : children;
    return createElement(CommandParts.CommandStatus, { ...rest, children: content } as never);
  }
  const content =
    typeof children === "function"
      ? children({
          loading: ctx.status === "loading",
          count: ctx.matchingCount,
          query: ctx.query,
          empty: ctx.matchingCount === 0,
          status: ctx.status,
        })
      : children;
  return createElement(
    "div",
    {
      role: "status",
      "aria-live": "polite",
      "data-part": "status",
      ...rest,
    },
    content,
  );
}

export {
  CommandRoot,
  CommandOption,
  CommandOptionLabel,
  CommandOptionShortcut,
  CommandPanel,
} from "./command-parts";
export type { CommandRootProps } from "./command-parts";
