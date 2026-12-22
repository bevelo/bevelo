import type { ListDataItem } from "./compound-helpers";
import { ListItems, type ListParts } from "./list-items";
// The React adapter for the command palette primitive.
//
// `commandPrimitive` owns the open graph, the query, the filtered tree and the
// highlight; React owns every element. The markup:
//
//   div[role=dialog][data-part=panel] > input[role=combobox]
//                                    + div[data-part=status]
//                                    + div[role=listbox] > div[role=group]...
//                                    + div[data-slot=panel-content]
//
// The panel is portalled into core's layer root, and its fixed centring style
// is the primitive's.
//
// What stays here, because the kernel has no element:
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

import { Fragment, cloneElement, createContext, createElement, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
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
import { useTextControlProps } from "./text-control";
import type { HeadlessHandle, PartOptions } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import { fuzzyCommandFilter } from "./text-match";
import { commandTextSegments } from "@bevelo/core";
import type { CommandTextSegment } from "@bevelo/core";
import { asDecoration, asItemIcon, assignRef, definedProps, hasItemIcon, iconNode, itemTextToMark, markSegments, nodeText, renderMirrorIcon } from "./compound-helpers";
import { registerShortcut, useShortcutHint } from "./shortcuts";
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
  /** The page on top of the stack, or null on the first page. */
  readonly page: string | null;
  readonly loading: boolean;
}

/** Why the highlighted command changed. */
export type CommandHighlightReason =
  | "list-navigation"
  | "item-hover"
  | "input-change"
  | "item-press"
  | "shortcut"
  | "back"
  | "escape-key"
  | "imperative";

/** What `onHighlight` receives besides the value. */
export interface CommandHighlightDetails {
  /** Where the command sits among the ones a reader can reach; -1 for none. */
  readonly index: number;
  readonly reason: CommandHighlightReason;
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
  /** Controlled page stack for multi-page `<CommandPage>` palettes. */
  pages?: readonly string[] | undefined;
  /** The pages open at first, when the host does not control the stack. */
  defaultPages?: readonly string[] | undefined;
  onPagesChange?: ((pages: string[]) => void) | undefined;
  /** Controlled page stack identifier for `<CommandPage>`. */
  page?: string | undefined;
  onPageChange?: ((page: string | undefined) => void) | undefined;
  /**
   * Reports the id of the command that was run. A returned Promise marks that
   * command pending until it settles; a rejection puts the reason in its
   * `error` state until its next run.
   */
  onRun?: ((id: string) => unknown) | undefined;
  /** A query the field starts with when the host does not control it. */
  defaultQuery?: string | undefined;
  /** The highlighted command, when the host controls the highlight. */
  value?: string | null | undefined;
  /** The command highlighted at first, when the host does not control it. */
  defaultValue?: string | null | undefined;
  onHighlight?: ((value: string | undefined, details: CommandHighlightDetails) => void) | undefined;
  /**
   * Whether the first command is highlighted while nothing else is, and the
   * best match as the reader types, so Enter runs it.
   */
  autoHighlight?: boolean | undefined;
  /** Whether the arrow keys wrap from the last command to the first. */
  loop?: boolean | undefined;
  /** Reports every open request; the host owns what follows. */
  onOpenChange?:
    | ((open: boolean, reason: CommandDismissReason) => void)
    | undefined;
  /** Reports typing; required for a controlled query to be useful. */
  onInput?: ((query: string) => void) | undefined;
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
  className?: string | ((state: CommandPartState) => string) | undefined;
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
const NO_ITEMS: CommandData = [];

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
  return fuzzyCommandFilter;
}

/** One row an inline command list knows about. */
interface InlineEntry {
  readonly value: string;
  readonly label: string;
  readonly keywords?: readonly string[] | undefined;
  readonly disabled?: boolean | undefined;
  readonly shortcut?: string | undefined;
  readonly page?: string | undefined;
  readonly onSelect?: ((value: string) => unknown) | undefined;
  readonly onSelectRef?: { readonly current: ((value: string) => unknown) | undefined } | undefined;
}

function isPromise(value: unknown): value is Promise<unknown> {
  return typeof value === "object" && value !== null && typeof (value as Promise<unknown>).then === "function";
}

/**
 * A shortcut written as a chord ("mod+p"), which the platform's own key names
 * and `aria-keyshortcuts` are derived from; null for one written as the keys to
 * show ("⌘N"), which is shown as it was given and binds nothing.
 */
function chordOf(shortcut: string): string | null {
  return shortcut !== "" && /^[\w+ -]+$/.test(shortcut) ? shortcut : null;
}

/** An id fragment a command's value can always be written as. */
function idPart(value: string): string {
  return encodeURIComponent(value).replace(/[^a-zA-Z0-9_-]/g, "_");
}

function entryMatches(entry: InlineEntry, query: string, filter: InternalFilterFn): boolean {
  if (query === "") return true;
  return filter(
    { id: entry.value, label: entry.label, ...(entry.keywords === undefined ? {} : { keywords: entry.keywords }) },
    query,
  );
}

interface CommandInlineScope {
  readonly listId: string;
  readonly optionId: (value: string) => string;
  /** How the search field is named, which the list is named by too. */
  readonly fieldName: { readonly label?: string | undefined; readonly labelledBy?: string | undefined };
  readonly publishFieldName: (name: { label?: string | undefined; labelledBy?: string | undefined }) => void;
  readonly query: string;
  readonly setQuery: (query: string, reason?: CommandHighlightReason) => void;
  readonly highlighted: string | undefined;
  readonly highlight: (value: string | undefined, reason: CommandHighlightReason) => void;
  readonly page: string | undefined;
  readonly filter: InternalFilterFn;
  readonly status: string;
  readonly items: CommandData;
  readonly matchingCount: number;
  readonly empty: boolean;
  readonly pending: readonly string[];
  readonly errorOf: (value: string) => unknown;
  readonly run: (value: string, event?: Event) => void;
  readonly registerItem: (entry: InlineEntry) => () => void;
}

const CommandInlineContext = /* @__PURE__ */ createContext<CommandInlineScope | null>(null);
const CommandItemScopeContext = /* @__PURE__ */ createContext<{
  readonly label: string;
  readonly shortcut: string;
} | null>(null);
const CommandGroupContext = /* @__PURE__ */ createContext<{ readonly labelId: string } | null>(null);

/** The text a command is matched by, and the value that identifies it. */
function entryOfProps(props: Record<string, unknown>): InlineEntry {
  const labelProp = props["label"];
  const children = props["children"];
  const value = typeof props["value"] === "string" ? props["value"] : undefined;
  const label =
    typeof labelProp === "string"
      ? labelProp
      : typeof children === "function"
        ? value ?? ""
        : nodeText(children as ReactNode);
  return {
    value: value ?? label,
    label,
    keywords: props["keywords"] as readonly string[] | undefined,
    disabled: props["disabled"] === true,
    shortcut: typeof props["shortcut"] === "string" ? props["shortcut"] : undefined,
    page: typeof props["page"] === "string" ? props["page"] : undefined,
    onSelect: props["onSelect"] as ((value: string) => unknown) | undefined,
  };
}

/**
 * The commands of the page on top of the stack, read off the element tree in
 * document order.
 *
 * A command the host wrote is in the tree before its own effect could announce
 * it, so this is what keeps the highlight, the arrow keys and the empty message
 * right in the commit a page opens in, rather than one commit later. Commands a
 * host component or a list render function produces are invisible here and
 * announce themselves instead; `registerItem` collects those.
 */
function collectEntries(node: ReactNode, page: string | undefined, out: InlineEntry[]): void {
  if (Array.isArray(node)) {
    for (const child of node) collectEntries(child as ReactNode, page, out);
    return;
  }
  if (!isValidElement(node)) return;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === CommandPage) {
    const key = (el.props["id"] ?? el.props["value"]) as string | undefined;
    if (key !== page) return;
    collectEntries(el.props["children"] as ReactNode, page, out);
    return;
  }
  if (el.type === CommandItem) {
    out.push(entryOfProps(el.props));
    return;
  }
  collectEntries(el.props["children"] as ReactNode, page, out);
}

function drawnRows(root: HTMLElement): readonly string[] {
  const rows = root.querySelectorAll<HTMLElement>('[data-part="option"][data-value]');
  return [...new Set(Array.from(rows, (row) => row.dataset["value"] ?? ""))];
}

function followsDrawn(entries: readonly InlineEntry[], drawn: readonly string[]): boolean {
  const place = new Map(drawn.map((value, index) => [value, index]));
  let last = -1;
  for (const { value } of entries) {
    const at = place.get(value);
    if (at === undefined) continue;
    if (at < last) return false;
    last = at;
  }
  return true;
}

function inOrder(entries: readonly InlineEntry[], order: readonly string[]): readonly InlineEntry[] {
  const place = new Map(order.map((value, index) => [value, index]));
  const at = (entry: InlineEntry): number => place.get(entry.value) ?? order.length;
  return [...entries].sort((a, b) => at(a) - at(b));
}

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
    const entry = entryOfProps(el.props);
    return entryMatches(entry, query, filter);
  }
  return inlineTreeHasMatch(el.props["children"] as ReactNode, query, filter);
}

/** Whether a group's children name it, so the group can point at that label. */
function hasGroupLabel(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasGroupLabel(child as ReactNode));
  }
  if (!isValidElement(node)) return false;
  return (node as ReactElement).type === CommandGroupLabel;
}

function CommandInline(props: CommandProps): ReactNode {
  const {
    query: controlledQuery,
    onInput: onInputProp,
    onRun,
    onHighlight,
    value: controlledValue,
    defaultValue,
    defaultQuery,
    autoHighlight = true,
    loop = true,
    page: pageProp,
    pages: pagesProp,
    defaultPages,
    onPagesChange,
    onPageChange,
    items: itemsProp,
    status: statusProp = "idle",
    filter: filterProp,
    className,
    style,
    ref,
    controller,
    children,
    id: idProp,
    idSeed,
    label: _label,
    placeholder: _placeholder,
    open: _open,
    defaultOpen: _defaultOpen,
    groups: _groups,
    onOpenChange: _onOpenChange,
    shortcuts: _shortcuts,
    openShortcut: _openShortcut,
    render: _render,
    ...rest
  } = props;

  const generatedId = useId();
  const baseId = idProp ?? idSeed ?? generatedId;
  const listId = `${baseId}-list`;
  const optionId = useCallback((value: string) => `${baseId}-o-${idPart(value)}`, [baseId]);

  const filter = useMemo(() => resolveCommandFilter(filterProp), [filterProp]);

  const [uncontrolledQuery, setUncontrolledQuery] = useState(() => defaultQuery ?? "");
  const query = controlledQuery ?? uncontrolledQuery;

  const [requestedState, setRequestedState] = useState<string | null>(() => defaultValue ?? null);
  const requested = (controlledValue === undefined ? requestedState : controlledValue) ?? undefined;

  const [internalPages, setInternalPages] = useState<readonly string[]>(() =>
    pageProp === undefined ? (defaultPages ?? []) : [pageProp],
  );
  const resolvedPages = pagesProp ?? (pageProp === undefined ? internalPages : [pageProp]);
  const currentPage = resolvedPages.length > 0 ? resolvedPages[resolvedPages.length - 1] : undefined;

  const [fieldName, setFieldName] = useState<{ label?: string | undefined; labelledBy?: string | undefined }>({});
  const [entriesVersion, setEntriesVersion] = useState(0);
  const [pending, setPending] = useState<readonly string[]>([]);
  const [failure, setFailure] = useState<{ readonly key: string; readonly reason: unknown } | undefined>(undefined);
  const entriesRef = useRef<InlineEntry[]>([]);
  const queriesRef = useRef<string[]>([]);
  const rootElRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef<readonly string[]>(pending);
  pendingRef.current = pending;
  // The reader's last action, which names the reason the highlight moved next.
  const causeRef = useRef<CommandHighlightReason>("input-change");
  const reportedRef = useRef<string | undefined>(undefined);

  const publishFieldName = useCallback(
    (name: { label?: string | undefined; labelledBy?: string | undefined }) => {
      setFieldName((current) =>
        current.label === name.label && current.labelledBy === name.labelledBy ? current : { ...name },
      );
    },
    [],
  );

  const registerItem = useCallback((entry: InlineEntry) => {
    const list = entriesRef.current;
    const at = list.findIndex((other) => other.value === entry.value);
    entriesRef.current =
      at === -1 ? [...list, entry] : [...list.slice(0, at), entry, ...list.slice(at + 1)];
    setEntriesVersion((version) => version + 1);
    return () => {
      entriesRef.current = entriesRef.current.filter((other) => other !== entry);
      setEntriesVersion((version) => version + 1);
    };
  }, []);

  const collected = useMemo(() => {
    const found: InlineEntry[] = [];
    collectEntries(children, currentPage, found);
    return found;
  }, [children, currentPage]);
  const registered = useMemo(() => {
    void entriesVersion;
    return entriesRef.current;
  }, [entriesVersion]);
  // The tree's commands first, in their own order, then the ones only their
  // own effects could announce, such as a list render function's.
  const known = useMemo(() => {
    if (collected.length === 0) return registered;
    const values = new Set(collected.map((entry) => entry.value));
    return [...collected, ...registered.filter((entry) => !values.has(entry.value))];
  }, [collected, registered]);
  const [drawnOrder, setDrawnOrder] = useState<readonly string[] | null>(null);
  const entries = useMemo(() => (drawnOrder === null ? known : inOrder(known, drawnOrder)), [known, drawnOrder]);
  const allRef = useRef<readonly InlineEntry[]>(entries);
  allRef.current = entries;
  const knownRef = useRef(known);
  knownRef.current = known;
  const orderSettledRef = useRef(true);
  const syncOrder = useCallback(() => {
    const root = rootElRef.current;
    if (root === null) return;
    const drawn = drawnRows(root);
    orderSettledRef.current = followsDrawn(allRef.current, drawn);
    if (!orderSettledRef.current) setDrawnOrder(followsDrawn(knownRef.current, drawn) ? null : drawn);
  }, []);
  useIsomorphicLayoutEffect(syncOrder);
  useEffect(() => {
    const root = rootElRef.current;
    if (root === null) return;
    const observer = new MutationObserver(syncOrder);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [syncOrder]);
  const chords = entries
    .map((entry) => `${entry.value}:${entry.shortcut ?? ""}`)
    .join("|");
  const matching = useMemo(
    () => entries.filter((entry) => entryMatches(entry, query, filter)),
    [entries, query, filter],
  );
  const runnable = useMemo(() => matching.filter((entry) => entry.disabled !== true), [matching]);
  const highlighted = useMemo(() => {
    if (requested !== undefined && runnable.some((entry) => entry.value === requested)) return requested;
    return autoHighlight ? runnable[0]?.value : undefined;
  }, [requested, runnable, autoHighlight]);

  useEffect(() => {
    if (!orderSettledRef.current || reportedRef.current === highlighted) return;
    reportedRef.current = highlighted;
    const index = highlighted === undefined ? -1 : runnable.findIndex((entry) => entry.value === highlighted);
    onHighlight?.(highlighted, { index, reason: causeRef.current });
  });

  const highlight = useCallback(
    (value: string | undefined, reason: CommandHighlightReason) => {
      causeRef.current = reason;
      if (controlledValue === undefined) setRequestedState(value ?? null);
    },
    [controlledValue],
  );

  const setQuery = useCallback(
    (next: string, reason: CommandHighlightReason = "input-change") => {
      causeRef.current = reason;
      if (controlledQuery === undefined) setUncontrolledQuery(next);
      onInputProp?.(next);
    },
    [controlledQuery, onInputProp],
  );

  const setPages = useCallback(
    (next: readonly string[]) => {
      if (pagesProp === undefined && pageProp === undefined) setInternalPages(next);
      onPagesChange?.([...next]);
      onPageChange?.(next[next.length - 1]);
    },
    [pagesProp, pageProp, onPagesChange, onPageChange],
  );

  // Opening a page empties the field and remembers what was typed there.
  const pushPage = useCallback(
    (page: string, reason: CommandHighlightReason) => {
      queriesRef.current[resolvedPages.length] = query;
      setPages([...resolvedPages, page]);
      setQuery("", reason);
    },
    [resolvedPages, query, setPages, setQuery],
  );

  const popPage = useCallback(
    (reason: CommandHighlightReason) => {
      if (resolvedPages.length === 0) return;
      const next = resolvedPages.slice(0, -1);
      setPages(next);
      setQuery(queriesRef.current[next.length] ?? "", reason);
    },
    [resolvedPages, setPages, setQuery],
  );

  const settle = useCallback((value: string) => {
    setPending((current) => current.filter((other) => other !== value));
  }, []);

  const run = useCallback(
    (value: string, event?: Event) => {
      const entry = allRef.current.find((other) => other.value === value);
      if (entry === undefined || entry.disabled === true || pendingRef.current.includes(value)) {
        // A command rendered as a link would still follow its href.
        if (event?.type === "click") event.preventDefault();
        return;
      }
      setFailure((current) => (current?.key === value ? undefined : current));
      const results: unknown[] = [];
      const own = entry.onSelect ?? entry.onSelectRef?.current;
      if (own !== undefined) {
        try {
          results.push(own(value));
        } catch (thrown) {
          setFailure({ key: value, reason: thrown });
        }
      }
      if (entry.page !== undefined) {
        pushPage(entry.page, "item-press");
      } else {
        results.push(onRun?.(value));
      }
      const promises = results.filter(isPromise);
      if (promises.length === 0) return;
      setPending((current) => [...current, value]);
      Promise.all(promises).then(
        () => settle(value),
        (reason: unknown) => {
          settle(value);
          setFailure({ key: value, reason });
        },
      );
    },
    [onRun, pushPage, settle],
  );
  const runRef = useRef(run);
  runRef.current = run;

  // A command's shortcut runs it from anywhere in the page, whatever the search
  // hides and whatever page the list is on.
  useEffect(() => {
    const offs = allRef.current
      .map((entry) => ({ value: entry.value, chord: chordOf(entry.shortcut ?? "") }))
      .filter((bound): bound is { value: string; chord: string } => bound.chord !== null)
      .map(({ value, chord }) =>
        registerShortcut(chord, (event) => {
          runRef.current(value, event as Event);
          return true;
        }),
      );
    return () => {
      for (const off of offs) off();
    };
  }, [chords]);

  const controllerApi = useMemo<CommandApi>(
    () => ({
      open: noop,
      close: noop,
      toggle: noop,
      setQuery: (next: string) => setQuery(next, "imperative"),
      query: () => query,
      active: () =>
        highlighted === undefined
          ? undefined
          : { groupIndex: 0, itemIndex: 0, item: { id: highlighted, label: highlighted } },
      activeId: () => highlighted,
      move: () => {},
      run: (id?: string) => {
        const target = id ?? highlighted;
        if (target === undefined) return false;
        runRef.current(target);
        return true;
      },
      isOpen: () => true,
      count: () => runnable.length,
      matches: () => [],
      options: () => [],
      runItem: (item) => {
        runRef.current(item.id);
      },
      runActive: () => {
        if (highlighted !== undefined) runRef.current(highlighted);
      },
      typeQuery: (next: string) => setQuery(next, "imperative"),
      inputId: () => "",
      listboxId: () => listId,
      optionId: () => "",
      groupLabelId: () => "",
      instanceId: () => baseId,
      push: (page: string) => pushPage(page, "imperative"),
      pop: () => popPage("imperative"),
      setValue: (value: string | null) => highlight(value ?? undefined, "imperative"),
      focus: () => {
        rootElRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      },
    }),
    [setQuery, query, highlighted, runnable.length, pushPage, popPage, highlight, listId, baseId],
  );
  useControllerAttach(controller, controllerApi);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (runnable.length === 0) return;
        event.preventDefault();
        const current = runnable.findIndex((entry) => entry.value === highlighted);
        const last = runnable.length - 1;
        const next =
          event.key === "ArrowDown"
            ? current >= last
              ? loop
                ? 0
                : last
              : current + 1
            : current <= 0
              ? loop
                ? last
                : 0
              : current - 1;
        const entry = runnable[next];
        if (entry !== undefined) highlight(entry.value, "list-navigation");
        return;
      }
      if (event.key === "Enter") {
        // The search is not form data, so Enter never submits a form around it.
        event.preventDefault();
        if (highlighted === undefined) return;
        const element =
          typeof document === "undefined" ? null : document.getElementById(optionId(highlighted));
        // A command rendered as a link follows itself, so routers keep working.
        if (element !== null && element.matches("a[href]")) element.click();
        else runRef.current(highlighted, event.nativeEvent);
        return;
      }
      // Escape steps back one thing at a time: the search text, then a page.
      if (event.key === "Escape") {
        if (query === "" && resolvedPages.length === 0) return;
        event.preventDefault();
        if (query === "") popPage("escape-key");
        else setQuery("", "escape-key");
        return;
      }
      if (event.key === "Backspace") {
        const field = event.target as HTMLInputElement;
        if (field.value === "" && resolvedPages.length > 0) {
          event.preventDefault();
          popPage("back");
        }
      }
    },
    [runnable, highlighted, loop, highlight, optionId, query, resolvedPages.length, popPage, setQuery],
  );

  const loading = statusProp === "loading";
  const rootState: CommandPartState = {
    open: true,
    state: "open",
    query,
    count: matching.length,
    page: currentPage ?? null,
    loading,
  };

  const scope: CommandInlineScope = {
    listId,
    optionId,
    fieldName,
    publishFieldName,
    query,
    setQuery,
    highlighted,
    highlight,
    page: currentPage,
    filter,
    status: statusProp,
    items: itemsProp ?? NO_ITEMS,
    matchingCount: runnable.length,
    empty: entries.length > 0 && matching.length === 0,
    pending,
    errorOf: (value: string) => (failure?.key === value ? failure.reason : undefined),
    run,
    registerItem,
  };

  return createElement(
    CommandInlineContext.Provider,
    { value: scope },
    createElement(
      "div",
      {
        ...rest,
        "data-slot": "command",
        ...(currentPage === undefined ? {} : { "data-page": currentPage }),
        ...(loading ? { "data-loading": "" } : {}),
        className: typeof className === "function" ? className(rootState) : className,
        style,
        ref: (node: HTMLDivElement | null) => {
          rootElRef.current = node;
          assignRef(ref, node);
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
    onOpenChange,
    onInput,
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
    onHighlight: _oh,
    defaultQuery,
    page: _pg,
    onPageChange: _opg,
    pages: _pgs,
    onPagesChange: _opgs,
    items: _its,
    status: _st,
    ...element
  } = props;

  const [uncontrolledQuery, setUncontrolledQuery] = useState(() => defaultQuery ?? "");
  const resolvedQuery = query ?? uncontrolledQuery;
  const reportInput = (next: string): void => {
    if (query === undefined) setUncontrolledQuery(next);
    onInput?.(next);
  };

  if (
    props.groups === undefined &&
    open === undefined &&
    defaultOpen === undefined &&
    !props.openShortcut &&
    (children !== undefined || props.items !== undefined || props.pages !== undefined)
  ) {
    return createElement(CommandInline, props);
  }

  const normalizedFilter = typeof filter === "function" ? (filter as CommandFilter) : undefined;

  const handle = usePrimitive(commandPrimitive, definedProps({
    open,
    defaultOpen,
    query: resolvedQuery,
    placeholder,
    label,
    groups,
    onRun,
    onOpenChange,
    onInput: reportInput,
    filter: normalizedFilter,
    shortcuts,
    openShortcut,
    id,
    idSeed,
  }));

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
  useControllerAttach(controller, controllerApi);
  const matched = api.matches();
  const total = api.count();

  const countText =
    total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands";

  const input = usePart(handle, "input", { onChange: noop, ...useTextControlProps(query) });
  const status = usePart(handle, "status", {
    children: total > 0 ? countText : null,
  });
  const empty = usePart(handle, "empty", { children: "No commands found" });
  const list = usePart(handle, "list", {
    children: createElement(
      Fragment,
      null,
      ...matched.map((match, groupIndex) =>
        createElement(CommandGroupRow, {
          key: match.group.id,
          handle: handle,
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
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, input, status, list, body),
    },
      render,
      { portal: true },
    );
}

Command.displayName = "Command";

/** A controller for a `Command` palette: its api, once it is mounted. */
export function createCommandController(): Controller<CommandApi> {
  return createController<CommandApi>();
}

/** The search field, inside an inline list: a combobox over the always-open list. */
function CommandInlineInput({
  scope,
  ...props
}: ComponentPropsWithoutRef<"input"> & { readonly scope: CommandInlineScope }): ReactNode {
  const { onChange, ...rest } = props;
  const label = typeof props["aria-label"] === "string" ? props["aria-label"] : undefined;
  const labelledBy = typeof props["aria-labelledby"] === "string" ? props["aria-labelledby"] : undefined;
  const publishFieldName = scope.publishFieldName;
  useEffect(() => {
    publishFieldName({ label, labelledBy });
  }, [publishFieldName, label, labelledBy]);
  return createElement("input", {
    type: "text",
    role: "combobox",
    autoComplete: "off",
    spellCheck: false,
    "aria-autocomplete": "list",
    "aria-expanded": "true",
    "aria-controls": scope.listId,
    ...(scope.highlighted === undefined
      ? {}
      : { "aria-activedescendant": scope.optionId(scope.highlighted) }),
    "data-part": "input",
    "data-slot": "command-input",
    ...rest,
    value: scope.query,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      scope.setQuery(event.target.value);
      onChange?.(event);
    },
  });
}

export function CommandInput(props: ComponentPropsWithoutRef<"input">): ReactNode {
  const ctx = useContext(CommandInlineContext);
  if (ctx === null) {
    return createElement(CommandParts.CommandInputPart, props);
  }
  return createElement(CommandInlineInput, { ...props, scope: ctx });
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
    return CommandParts.CommandListPart({ ...rest, children: content });
  }
  const content =
    typeof children === "function"
      ? children({ items: ctx.items, highlightedValue: ctx.highlighted })
      : children;
  const { label, labelledBy } = ctx.fieldName;
  return createElement(
    "div",
    {
      role: "listbox",
      id: ctx.listId,
      // The list is named by the field, not by what the field holds.
      ...(label === undefined ? {} : { "aria-label": label }),
      ...(label === undefined && labelledBy !== undefined ? { "aria-labelledby": labelledBy } : {}),
      ...(ctx.status === "loading" ? { "aria-busy": "true" } : {}),
      "data-part": "list",
      "data-slot": "command-list",
      ...(hasItemIcon(content) ? { "data-has-icons": "" } : {}),
      ...rest,
    },
    content,
  );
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
    return CommandParts.CommandEmptyPart({ ...rest, children: content });
  }
  const content =
    typeof children === "function"
      ? children({
          empty: ctx.empty,
          loading: ctx.status === "loading",
          count: ctx.matchingCount,
          query: ctx.query,
          status: ctx.status,
        })
      : ctx.empty
        ? children
        : null;
  return createElement(
    "div",
    {
      role: "status",
      "aria-live": "polite",
      "aria-atomic": "true",
      "data-part": "empty",
      "data-slot": "command-empty",
      ...rest,
    },
    content ?? undefined,
  );
}

export function CommandGroupLabel(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const ctx = useContext(CommandInlineContext);
  const group = useContext(CommandGroupContext);
  if (ctx === null) {
    return CommandParts.CommandGroupLabelPart(props);
  }
  return createElement("div", {
    ...(group === null ? {} : { id: group.labelId }),
    "data-part": "group-label",
    "data-slot": "command-group-label",
    ...props,
  });
}

export const CommandItemIcon = /* @__PURE__ */ asItemIcon(
  function CommandItemIcon({
    mirror,
    ...rest
  }: ComponentPropsWithoutRef<"span"> & {
    /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
    readonly mirror?: boolean | undefined;
  }): ReactNode {
    const ctx = useContext(CommandInlineContext);
    const props = mirror ? { "data-mirror": "", ...rest } : rest;
    if (ctx === null) {
      return CommandParts.CommandItemIconPart(props);
    }
    return renderMirrorIcon(mirror, rest as Record<string, unknown>, {
      "data-part": "item-icon",
      "data-slot": "command-item-icon",
    });
  },
);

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
  const labelId = useId();
  const group = useMemo(() => ({ labelId }), [labelId]);
  // A group the search has emptied hides rather than unmounts, so the commands
  // inside keep their shortcuts and still count as commands the search hid.
  const hidden =
    ctx !== null && ctx.query !== "" && !inlineTreeHasMatch(children, ctx.query, ctx.filter);
  const groupTitle = label ?? heading;
  const named = groupTitle !== undefined || hasGroupLabel(children);
  return createElement(
    CommandGroupContext.Provider,
    { value: group },
    createElement(
      "div",
      {
        role: "group",
        ...(named ? { "aria-labelledby": labelId } : {}),
        ...(hidden ? { hidden: true } : {}),
        "data-part": "group",
        "data-slot": "command-group",
        ...rest,
      },
      groupTitle === undefined
        ? null
        : createElement("div", { id: labelId, "data-part": "group-label" }, groupTitle),
      children,
    ),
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
  onPointerMove,
  className,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect" | "children" | "className"> & {
  readonly value?: string | undefined;
  readonly label?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly shortcut?: string | undefined;
  readonly page?: string | undefined;
  readonly index?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | ((state: CommandItemRenderState) => string) | undefined;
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
  const hint = useShortcutHint(chordOf(shortcut));
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const registerItem = ctx?.registerItem;
  const keywordsKey = keywords === undefined ? undefined : keywords.join("\u0000");
  const keywordsRef = useRef(keywords);
  keywordsRef.current = keywords;
  useEffect(() => {
    if (registerItem === undefined) return;
    return registerItem({
      value: id,
      label: textLabel,
      keywords: keywordsRef.current,
      disabled,
      shortcut,
      page,
      onSelectRef,
    });
  }, [registerItem, id, textLabel, keywordsKey, disabled, shortcut, page]);

  const active = ctx !== null && ctx.highlighted === id;
  const itemScopeValue = useMemo(() => ({ label: textLabel, shortcut }), [textLabel, shortcut]);
  const pending = ctx?.pending.includes(id) ?? false;
  const itemState: CommandItemRenderState = {
    highlighted: active,
    selected: active,
    disabled,
    pending,
    error: ctx?.errorOf(id),
  };
  const body = typeof children === "function" ? children(itemState) : children;

  if (ctx !== null && ctx.query) {
    const matches = ctx.filter(
      { id, label: textLabel, ...(keywords ? { keywords } : {}) },
      ctx.query,
    );
    if (!matches) return null;
  }

  const elementProps: Record<string, unknown> = {
    ...(ctx === null ? {} : { id: ctx.optionId(id) }),
    role: "option",
    tabIndex: -1,
    "data-part": "option",
    "data-slot": "command-item",
    "data-value": id,
    ...(iconNode(body) === undefined ? {} : { "data-has-icon": "" }),
    "aria-selected": active ? "true" : "false",
    "data-active": active ? "" : undefined,
    "data-highlighted": active ? "" : undefined,
    "data-pending": pending ? "" : undefined,
    "aria-busy": pending ? "true" : undefined,
    "aria-disabled": disabled || pending ? "true" : undefined,
    "data-disabled": disabled ? "" : undefined,
    ...(hint.ariaKeyshortcuts === "" ? {} : { "aria-keyshortcuts": hint.ariaKeyshortcuts }),
    className: typeof className === "function" ? className(itemState) : className,
    ...rest,
    onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
      if (ctx !== null && !disabled && ctx.highlighted !== id) ctx.highlight(id, "item-hover");
      onPointerMove?.(event);
    },
    onClick: (event: React.MouseEvent<HTMLDivElement>) => {
      ctx?.run(id, event.nativeEvent);
      onClick?.(event);
    },
  };

  let rendered: ReactNode;
  if (render !== undefined) {
    if (typeof render === "function") {
      rendered = render(elementProps, itemState);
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
    { value: itemScopeValue },
    rendered,
  );
}

export function CommandItemText({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: { readonly segments: readonly CommandTextSegment[] }) => ReactNode);
}): ReactNode {
  const ctx = useContext(CommandInlineContext);
  const itemCtx = useContext(CommandItemScopeContext);
  const label = itemCtx?.label ?? "";
  const query = ctx?.query ?? "";
  const marked = itemTextToMark(children, label);
  const segments = commandTextSegments(marked ?? label, query);
  const content =
    typeof children === "function"
      ? children({ segments })
      : marked !== undefined && query.trim() !== ""
        ? markSegments(segments)
        : children ?? label;
  return createElement("span", { "data-part": "option-label", ...rest }, content);
}

export const CommandShortcut = /* @__PURE__ */ asDecoration(
  function CommandShortcut({
    children,
    ...rest
  }: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly children?: ReactNode | ((state: { readonly text: string }) => ReactNode);
  }): ReactNode {
    const itemCtx = useContext(CommandItemScopeContext);
    const keys = itemCtx?.shortcut ?? "";
    const hint = useShortcutHint(chordOf(keys));
    // A chord shows its platform's keys; anything else is shown as it was given.
    const text = hint.text === "" ? keys : hint.text;
    const content =
      typeof children === "function" ? children({ text }) : children ?? text;
    return createElement(
      "span",
      { "data-part": "option-shortcut", "aria-hidden": "true", ...rest },
      content,
    );
  },
);

export function CommandSeparator(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const ctx = useContext(CommandInlineContext);
  // A line between groups the search has emptied would divide nothing.
  const hidden = ctx !== null && ctx.query !== "" && ctx.items.length === 0;
  return createElement("div", {
    role: "none",
    "aria-hidden": "true",
    "data-slot": "command-separator",
    ...(hidden ? { hidden: true } : {}),
    ...props,
  });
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
    return createElement(CommandParts.CommandStatusPart, { ...rest, children: content });
  }
  const content =
    typeof children === "function"
      ? children({
          loading: ctx.status === "loading",
          count: ctx.matchingCount,
          query: ctx.query,
          empty: ctx.empty,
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

/** Renders this list's data with its own parts, for custom layouts. */
export function CommandItems({ items }: { readonly items: readonly ListDataItem[] }) {
  return ListItems({
    items,
    parts: {
      Item: CommandItem,
      Group: CommandGroup,
      GroupLabel: CommandGroupLabel,
      Separator: CommandSeparator,
    } satisfies ListParts,
  });
}

// Compatibility names for this entry.
export * from "./compat/command";
