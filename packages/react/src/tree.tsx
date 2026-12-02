/**
 * @stable
 */
import {
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, KeyboardEvent, ReactElement, ReactNode, Ref } from "react";
import type { TreeItem as TreeItemCore } from "@bevelo/core";
import { initialTreeExpanded, treePrimitive } from "@bevelo/core/primitives/tree";
import type {
  PrimitiveTreeApi,
  PrimitiveTreeOptions,
  PrimitiveTreeState,
} from "@bevelo/core/primitives/tree";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, renderElement, useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import { nodeText } from "./compound-helpers";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";

export interface TreeItemData {
  readonly id?: string | undefined;
  readonly value?: string | undefined;
  readonly label: string;
  readonly href?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly expanded?: boolean | undefined;
  readonly children?: TreeItemData[] | undefined;
}

export interface VisibleTreeNode {
  readonly id?: string | undefined;
  readonly value?: string | undefined;
  readonly children?: readonly VisibleTreeNode[] | undefined;
}

/** Builds a hierarchical tree of `TreeItemData` from file/folder path strings. */
export function treeFromPaths(paths: readonly string[]): TreeItemData[] {
  interface Draft {
    value: string;
    label: string;
    children: Draft[];
    map: Map<string, Draft>;
  }
  const roots: Draft[] = [];
  const rootMap = new Map<string, Draft>();
  for (const raw of paths) {
    const clean = raw.replace(/\/+$/, "");
    if (!clean) continue;
    const parts = clean.split("/");
    let curMap = rootMap;
    let curList = roots;
    let acc = "";
    for (let i = 0; i < parts.length; i += 1) {
      const seg = parts[i] ?? "";
      acc = acc ? `${acc}/${seg}` : seg;
      let node = curMap.get(seg);
      if (!node) {
        node = { value: acc, label: seg, children: [], map: new Map() };
        curMap.set(seg, node);
        curList.push(node);
      }
      curMap = node.map;
      curList = node.children;
    }
  }
  const finalize = (d: Draft): TreeItemData => ({
    id: d.value,
    value: d.value,
    label: d.label,
    ...(d.children.length > 0 ? { children: d.children.map(finalize) } : {}),
  });
  return roots.map(finalize);
}

/** Flattens visible tree nodes according to the expanded id list/set. */
export function visibleTreeRows<T extends VisibleTreeNode>(
  items: readonly T[],
  expanded: readonly string[] | ReadonlySet<string> = [],
): readonly T[] {
  const exp = expanded instanceof Set ? expanded : new Set(expanded);
  const out: T[] = [];
  const walk = (list: readonly VisibleTreeNode[]): void => {
    for (const item of list) {
      out.push(item as T);
      const id = item.id ?? item.value ?? "";
      if (item.children && item.children.length > 0 && exp.has(id)) {
        walk(item.children);
      }
    }
  };
  walk(items);
  return out;
}

export type TreeApi = PrimitiveTreeApi & {
  expandAll(): void;
  collapseAll(): void;
  setValue(value: string | readonly string[] | null): void;
  reveal(value: string): void;
};

/** Creates an imperative controller for a `Tree`. */
export function createTreeController(): Controller<TreeApi> {
  return createController<TreeApi>();
}

// The headless path for the tree.
//
// The primitive owns the expansion set (the controlled value and the
// uncontrolled copy, the `defaultExpanded`/item-flag seed), the roving cursor
// and the WAI-ARIA treeview keyboard: arrows, Home/End, ArrowRight/ArrowLeft
// (open, move into the first child, close, move to the parent), Enter/Space to
// select, and the non-destructive type-ahead. Selection is the host's —
// `selected` in, `onSelect` out — so a tree can never disagree with the host
// that cleared it.
//
// What stays here is the DOM the kernel cannot have: after a key the
// primitive has moved the cursor, and this wrapper focuses the row whose
// `data-id` is the new cursor. A row press focuses the row element once the
// primitive has decided the press was the row's.
//
// Markup: `ul[role=tree][data-slot=tree]`, one
// `li[role=treeitem]` per visible row with aria-level/aria-expanded/aria-selected,
// the branch's `span[data-part=indicator]` (▸) and the `span[data-part=label]`.
//
// `ref` receives the list element; `render` replaces the root's element.

/** The root's part state, as a render function sees it. */
export interface TreePartState {
  readonly disabled: boolean;
  readonly label: string;
  readonly selected: string | undefined;
  readonly expanded: string[];
}

type Handle = HeadlessHandle<PrimitiveTreeOptions, PrimitiveTreeState, PrimitiveTreeApi>;

export type TreeProps = {
  /** The data set. The component renders the visible part of it. */
  items?: readonly (TreeItemData | TreeItemCore)[];
  /** Path strings converted into a tree when items are not passed directly. */
  paths?: readonly string[];
  children?: ReactNode;
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded?: readonly string[];
  /** What is expanded when the host does not control it. */
  defaultExpanded?: readonly string[];
  /** The host's selected id(s); reported on, never changed here. */
  selected?: string | readonly string[];
  /** Starting selected id(s) for uncontrolled compound trees. */
  defaultValue?: string | readonly string[];
  /** Selection mode (`"single"`, `"multiple"`, or `"none"`). */
  mode?: "single" | "multiple" | "none" | string;
  /** Async child loader invoked when a branch expands. */
  loadChildren?: (value: string, details: { readonly signal: AbortSignal }) => Promise<void> | void;
  /** Invoked when an item action runs. */
  onAction?: (value: string, details: { readonly event?: Event | undefined }) => void;
  /** Renders a checkbox in every row of the data path (`items` or `paths`). */
  checkboxes?: boolean;
  /** Checked ids when checkboxes are used. */
  checked?: readonly string[];
  defaultChecked?: readonly string[];
  onCheckedChange?: (ids: string[]) => void;
  /** Disables the whole tree: no tab stop, no keys, no reports. */
  disabled?: boolean;
  /** Accessible name of the tree. */
  label?: string;
  /** Indentation per level, in pixels. */
  indent?: number;
  /** Reports the next expanded ids; the host owns what follows. */
  onChange?: (ids: string[]) => void;
  /** Reports a chosen row. The host owns the selection that follows. */
  onSelect?: (id: string) => void;
  controller?: Controller<TreeApi> | undefined;
  className?: string;
  style?: CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<TreePartState>, TreePartState>;
  /** The list element. */
  ref?: Ref<HTMLUListElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const INDICATOR = "\u25B8";

// One identity per empty list: a fresh `[]` on every render would look like a
// changed option to the kernel's `update` and renotify without end.
const EMPTY_ITEMS: readonly TreeItemCore[] = [];
const EMPTY_IDS: readonly string[] = [];
const NO_WALK: ReturnType<typeof extractTreeItems> = { tree: [], entries: [] };

interface TreeCompoundScope {
  readonly handle: Handle;
  readonly checked?: ReadonlySet<string>;
  readonly toggleChecked?: (id: string) => void;
  readonly expandedSet: ReadonlySet<string>;
  readonly loadingSet?: ReadonlySet<string>;
  readonly failedSet?: ReadonlySet<string>;
  readonly toggleExpanded: (id: string) => void;
  readonly setBranchExpanded: (id: string, open: boolean) => void;
  readonly selectedId: string | undefined;
  readonly selectedSet?: ReadonlySet<string>;
  readonly selectItem: (id: string, event?: Event) => void;
  readonly focusedId: string | undefined;
  readonly setFocusedId: (id: string) => void;
  readonly treeDisabled: boolean;
  readonly register?: RegisterEntry<TreeEntry>;
}

/** A row as the collection registry sees it: flat, with its parent's id. */
interface TreeEntry {
  readonly value: string;
  readonly label: string;
  readonly parent?: string;
  readonly branch?: true;
  readonly disabled?: true;
}

const TreeCompoundContext = createContext<TreeCompoundScope | null>(null);
const TreeLevelContext = createContext<number>(1);

function hasTreeGroupChild(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some((c) => hasTreeGroupChild(c as ReactNode));
  }
  if (!isValidElement(node)) return false;
  if (node.type === TreeGroup) return true;
  if (node.type === Fragment) {
    return hasTreeGroupChild((node.props as { children?: ReactNode }).children);
  }
  return false;
}

/** The host's item shape, as the primitive takes it. */
function toCoreItems(list: readonly TreeItemData[]): TreeItemCore[] {
  return list.map((it) => ({
    ...(it as unknown as Record<string, unknown>),
    id: it.id ?? it.value ?? it.label,
    label: it.label,
    ...(it.disabled ? { disabled: true } : {}),
    ...(it.expanded !== undefined ? { expanded: it.expanded } : {}),
    ...(it.children ? { children: toCoreItems(it.children) } : {}),
  })) as TreeItemCore[];
}

/** The data path's items, or undefined when the tree is composed from parts. */
function dataSource(
  items: TreeProps["items"],
  paths: TreeProps["paths"],
): readonly TreeItemData[] | undefined {
  if (items !== undefined) return items as readonly TreeItemData[];
  return paths === undefined ? undefined : treeFromPaths(paths);
}

/** What a data-path row shows beyond the primitive's own row state. */
interface TreeRowExtras {
  readonly selected: boolean;
  readonly checkbox: boolean;
  readonly checked: boolean;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly toggleChecked: (id: string) => void;
}

/** One visible row: the twisty (a branch only) and the label span. */
function TreeRowView(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly id: string;
  readonly extras: TreeRowExtras;
}): ReactNode {
  const { extras } = props;
  const address = { index: props.index };
  const disabled =
    (props.handle.part("row", address)?.state as { readonly disabled?: boolean } | undefined)?.disabled ===
    true;
  const indicator = usePart(
    props.handle as never,
    "indicator",
    {
      children: INDICATOR,
      "data-loading": extras.loading ? "" : undefined,
      "data-failed": extras.failed ? "" : undefined,
    },
    undefined,
    address,
  );
  const checkbox = extras.checkbox
    ? createElement("input", {
        type: "checkbox",
        "data-slot": "tree-checkbox",
        "data-part": "checkbox",
        ...(extras.checked ? { "data-checked": "" } : {}),
        ...(disabled ? { "data-disabled": "", disabled: true } : {}),
        checked: extras.checked,
        style: { appearance: "none", margin: 0 },
        onClick: (e: React.MouseEvent<HTMLInputElement>) => e.stopPropagation(),
        onChange: () => {
          if (!disabled) extras.toggleChecked(props.id);
        },
      })
    : null;
  const label = usePart<{ label: string }>(
    props.handle as never,
    "label",
    { children: (partState: { readonly label: string }) => partState.label },
    undefined,
    address,
  );
  return usePart(
    props.handle as never,
    "row",
    {
      "aria-selected": extras.selected ? "true" : "false",
      "data-selected": extras.selected ? "" : undefined,
      "aria-busy": extras.loading ? "true" : undefined,
      children: createElement(Fragment, null, indicator, checkbox, label),
    },
    undefined,
    address,
  );
}

/** A row's label: its TreeItemLabel's text, else all of its text. */
function treeLabel(children: ReactNode): string {
  const labelEl = Array.isArray(children)
    ? children.find((c) => isValidElement(c) && c.type === TreeItemLabel)
    : undefined;
  return isValidElement(labelEl)
    ? nodeText((labelEl.props as { children?: ReactNode }).children)
    : nodeText(children);
}

function treeEntry(
  id: string,
  props: { readonly children?: ReactNode; readonly branch?: unknown; readonly disabled?: unknown },
  parent: string | undefined,
): TreeEntry {
  const branch = typeof props.branch === "boolean" ? props.branch : hasTreeGroupChild(props.children);
  return {
    value: id,
    label: treeLabel(props.children) || id,
    ...(parent === undefined ? {} : { parent }),
    ...(branch ? { branch: true } : {}),
    ...(props.disabled === true ? { disabled: true } : {}),
  };
}

/** The rows a tree's own children name, nested, with each row's entry in document order. */
function extractTreeItems(node: ReactNode): { readonly tree: TreeItemCore[]; readonly entries: TreeEntry[] } {
  const entries: TreeEntry[] = [];
  const walkLevel = (n: ReactNode, parent: string | undefined, out: TreeItemCore[]): void => {
    if (Array.isArray(n)) {
      for (const c of n) walkLevel(c as ReactNode, parent, out);
      return;
    }
    if (!isValidElement(n)) return;
    const el = n as ReactElement<Record<string, unknown>>;
    if (el.type === Fragment) {
      walkLevel(el.props["children"] as ReactNode, parent, out);
      return;
    }
    if (el.type === TreeItem) {
      const id =
        typeof el.props["id"] === "string"
          ? el.props["id"]
          : typeof el.props["value"] === "string"
            ? el.props["value"]
            : `node-${entries.length}`;
      const entry = treeEntry(id, el.props, parent);
      entries.push(entry);
      const groupEl = Array.isArray(el.props["children"])
        ? el.props["children"].find((c) => isValidElement(c) && c.type === TreeGroup)
        : undefined;
      const nested: TreeItemCore[] = [];
      if (isValidElement(groupEl)) {
        walkLevel((groupEl.props as { children?: ReactNode }).children, id, nested);
      }
      out.push({
        id,
        label: entry.label,
        ...(entry.disabled ? { disabled: true } : {}),
        ...(nested.length > 0 ? { children: nested } : {}),
      });
    }
  };
  const tree: TreeItemCore[] = [];
  walkLevel(node, undefined, tree);
  return { tree, entries };
}

/** The walked rows that are mounted: a row under a collapsed branch is not. */
function visibleEntries(entries: readonly TreeEntry[], expanded: ReadonlySet<string>): TreeEntry[] {
  const shown = new Set<string>();
  const out: TreeEntry[] = [];
  for (const entry of entries) {
    if (entry.parent !== undefined && !(shown.has(entry.parent) && expanded.has(entry.parent))) continue;
    shown.add(entry.value);
    out.push(entry);
  }
  return out;
}

/**
 * The rows the tree knows: the mounted rows' registrations, nested by parent,
 * with the walk's rows grafted under a registered branch whose rows are not
 * mounted (a collapsed branch).
 */
function knownTree(registered: readonly TreeEntry[], walked: readonly TreeItemCore[]): TreeItemCore[] {
  const walkedById = new Map<string, TreeItemCore>();
  const index = (list: readonly TreeItemCore[]): void => {
    for (const item of list) {
      walkedById.set(item.id, item);
      if (item.children) index(item.children);
    }
  };
  index(walked);
  const byParent = new Map<string | undefined, TreeEntry[]>();
  for (const entry of registered) {
    const siblings = byParent.get(entry.parent) ?? [];
    siblings.push(entry);
    byParent.set(entry.parent, siblings);
  }
  const build = (parent: string | undefined): TreeItemCore[] =>
    (byParent.get(parent) ?? []).map((entry) => {
      const nested = byParent.has(entry.value) ? build(entry.value) : (walkedById.get(entry.value)?.children ?? []);
      return {
        id: entry.value,
        label: entry.label,
        ...(entry.disabled ? { disabled: true } : {}),
        ...(nested.length > 0 ? { children: nested } : {}),
      };
    });
  return build(undefined);
}

function branchIds(list: readonly TreeItemCore[], registered: readonly TreeEntry[], out: string[] = []): string[] {
  const flagged = new Set(registered.filter((entry) => entry.branch).map((entry) => entry.value));
  const visit = (items: readonly TreeItemCore[]): void => {
    for (const item of items) {
      if ((item.children && item.children.length > 0) || flagged.has(item.id)) out.push(item.id);
      if (item.children) visit(item.children);
    }
  };
  visit(list);
  return out;
}

function ancestorsOf(list: readonly TreeItemCore[], target: string, trail: string[] = []): string[] | null {
  for (const item of list) {
    if (item.id === target) return trail;
    if (item.children) {
      const found = ancestorsOf(item.children, target, [...trail, item.id]);
      if (found) return found;
    }
  }
  return null;
}

/**
 * A controller request that may need rows the tree has not mounted yet. While
 * it runs, every known branch is opened internally (never reported) so rows
 * inside host components mount and register; it ends once no new branch shows
 * up, or, for `reveal`, once the target is known.
 */
type Probe =
  | { readonly kind: "expandAll" }
  | { readonly kind: "reveal"; readonly target: string; readonly base: readonly string[] };

export function Tree(props: TreeProps): ReactElement {
  const {
    items: itemsProp,
    paths,
    children,
    expanded,
    defaultExpanded = EMPTY_IDS,
    selected,
    defaultValue,
    mode = "single",
    loadChildren,
    onAction,
    checkboxes = false,
    checked: checkedProp,
    defaultChecked = EMPTY_IDS,
    onCheckedChange,
    disabled = false,
    label = "",
    indent = 16,
    onChange,
    onSelect,
    controller,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const [uncontrolledExpanded, setUncontrolledExpanded] = useState<readonly string[]>(() => {
    const source = dataSource(itemsProp, paths);
    return source === undefined ? defaultExpanded : initialTreeExpanded(toCoreItems(source), defaultExpanded);
  });
  const [uncontrolledSelected, setUncontrolledSelected] = useState<string | readonly string[] | undefined>(defaultValue);
  const [uncontrolledChecked, setUncontrolledChecked] = useState<readonly string[]>(defaultChecked);
  const [loadingIds, setLoadingIds] = useState<readonly string[]>(EMPTY_IDS);
  const [failedIds, setFailedIds] = useState<readonly string[]>(EMPTY_IDS);

  const currentExpanded = expanded ?? uncontrolledExpanded;
  const expandedSet = useMemo(() => new Set(currentExpanded), [currentExpanded]);
  // Branches a running probe opens on top of the expansion; never reported.
  const [probeOpen, setProbeOpen] = useState<readonly string[] | null>(null);
  const probe = useRef<Probe | null>(null);
  const shownSet = useMemo(
    () => (probeOpen === null ? expandedSet : new Set([...currentExpanded, ...probeOpen])),
    [probeOpen, expandedSet, currentExpanded],
  );
  const currentSelected = selected ?? uncontrolledSelected;
  const selectedSet = useMemo(
    () =>
      new Set(
        Array.isArray(currentSelected)
          ? currentSelected
          : currentSelected !== undefined
            ? [currentSelected]
            : [],
      ),
    [currentSelected],
  );
  const firstSelected = Array.isArray(currentSelected) ? currentSelected[0] : (currentSelected as string | undefined);
  const [focusedId, setFocusedId] = useState<string | undefined>(() => firstSelected);

  const currentChecked = checkedProp ?? uncontrolledChecked;
  const toggleChecked = (id: string): void => {
    const next = currentChecked.includes(id)
      ? currentChecked.filter((x) => x !== id)
      : [...currentChecked, id];
    if (checkedProp === undefined) setUncontrolledChecked(next);
    onCheckedChange?.(next);
  };

  // A branch's children load each time it opens; unmounting aborts what runs.
  const loads = useRef(new Set<AbortController>());
  useEffect(() => {
    const running = loads.current;
    return () => {
      for (const ac of running) ac.abort();
    };
  }, []);
  const loadBranch = useCallback(
    (id: string): void => {
      if (!loadChildren) return;
      setLoadingIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setFailedIds((prev) => prev.filter((x) => x !== id));
      const ac = new AbortController();
      loads.current.add(ac);
      const settle = (ok: boolean): void => {
        loads.current.delete(ac);
        setLoadingIds((prev) => prev.filter((x) => x !== id));
        if (!ok) setFailedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      };
      new Promise<void>((resolve) => resolve(loadChildren(id, { signal: ac.signal }))).then(
        () => settle(true),
        () => settle(false),
      );
    },
    [loadChildren],
  );

  const toggleExpanded = useCallback(
    (id: string): void => {
      if (disabled) return;
      if (!expandedSet.has(id)) loadBranch(id);
      const next = expandedSet.has(id)
        ? currentExpanded.filter((entry) => entry !== id)
        : [...currentExpanded, id];
      if (expanded === undefined) setUncontrolledExpanded(next);
      onChange?.(next);
    },
    [disabled, expandedSet, currentExpanded, expanded, loadBranch, onChange],
  );

  const setBranchExpanded = useCallback(
    (id: string, open: boolean): void => {
      if (expandedSet.has(id) === open) return;
      toggleExpanded(id);
    },
    [expandedSet, toggleExpanded],
  );

  const selectItem = useCallback(
    (id: string, event?: Event): void => {
      if (disabled) return;
      if (mode === "none") {
        onAction?.(id, { event });
        return;
      }
      if (mode === "multiple") {
        const next = selectedSet.has(id)
          ? [...selectedSet].filter((x) => x !== id)
          : [...selectedSet, id];
        if (selected === undefined) {
          setUncontrolledSelected(next);
        }
        onSelect?.(id);
        return;
      }
      if (selected === undefined) {
        setUncontrolledSelected(id);
      }
      onSelect?.(id);
      onAction?.(id, { event });
    },
    [disabled, mode, selectedSet, selected, onSelect, onAction],
  );

  const treeRef = useRef<HTMLUListElement | null>(null);
  const mergedTreeRef = useMemo(
    () => (hostRef ? mergeRefs(treeRef, hostRef) : treeRef),
    [hostRef],
  );

  useIsomorphicLayoutEffect(() => {
    if (children === undefined || disabled) return;
    const rootEl = treeRef.current;
    if (!rootEl) return;
    const visible = [...rootEl.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    if (visible.length === 0) return;
    if (!focusedId || !visible.some((el) => el.dataset["value"] === focusedId)) {
      const preferred =
        (firstSelected && visible.find((el) => el.dataset["value"] === firstSelected)) ||
        visible.find((el) => el.getAttribute("aria-disabled") !== "true") ||
        visible[0];
      const nextId = preferred?.dataset["value"];
      if (nextId && nextId !== focusedId) {
        setFocusedId(nextId);
      }
    }
  }, [children, disabled, currentExpanded, firstSelected, focusedId]);

  const dataItems = useMemo((): TreeItemCore[] | undefined => {
    const src = dataSource(itemsProp, paths);
    return src === undefined ? undefined : toCoreItems(src);
  }, [itemsProp, paths]);
  const walk = useMemo(
    () => (dataItems === undefined && children !== undefined ? extractTreeItems(children) : NO_WALK),
    [dataItems, children],
  );
  const shownWalk = useMemo(() => visibleEntries(walk.entries, shownSet), [walk, shownSet]);
  const collection = useCollection(shownWalk);
  const registered = collection.items;
  const compoundItems = useMemo(
    () => (registered === shownWalk ? walk.tree : knownTree(registered, walk.tree)),
    [registered, shownWalk, walk],
  );
  const items = dataItems ?? (children !== undefined ? compoundItems : (EMPTY_ITEMS as TreeItemCore[]));
  const known = (): { readonly tree: readonly TreeItemCore[]; readonly entries: readonly TreeEntry[] } => {
    if (dataItems !== undefined) return { tree: dataItems, entries: [] };
    const entries = collection.current();
    return { tree: knownTree(entries, walk.tree), entries };
  };
  const knownRef = useRef(known);
  knownRef.current = known;

  const controlledSelected = Array.isArray(selected)
    ? selected[0]
    : (selected as string | undefined);
  // On the data path the adapter owns expansion and selection the host leaves
  // uncontrolled, so the primitive always gets a list: that is what lets the
  // controller rewrite expansion, a branch load when it opens, and the
  // selection modes apply to a press.
  const dataLatest = useRef({ currentExpanded, expanded, onChange, loadBranch, selectItem });
  dataLatest.current = { currentExpanded, expanded, onChange, loadBranch, selectItem };
  const onDataChange = useCallback((next: string[]): void => {
    const { currentExpanded: previous, expanded: controlled, onChange: report, loadBranch: load } =
      dataLatest.current;
    if (controlled === undefined) setUncontrolledExpanded(next);
    report?.(next);
    for (const id of next) if (!previous.includes(id)) load(id);
  }, []);
  const onDataSelect = useCallback((id: string): void => {
    dataLatest.current.selectItem(id);
  }, []);
  const handle = usePrimitive(
    treePrimitive,
    dataItems !== undefined
      ? {
          items,
          expanded: currentExpanded,
          ...(firstSelected === undefined ? {} : { selected: firstSelected }),
          disabled,
          label,
          indent,
          onChange: onDataChange,
          onSelect: onDataSelect,
        }
      : {
          items,
          ...(expanded === undefined ? {} : { expanded }),
          defaultExpanded,
          ...(controlledSelected === undefined ? {} : { selected: controlledSelected }),
          disabled,
          label,
          indent,
          ...(onChange === undefined ? {} : { onChange }),
          ...(onSelect === undefined ? {} : { onSelect }),
        },
  );
  // A revealed row may only mount on the render its ancestors open in.
  const pendingFocus = useRef<string | null>(null);
  useIsomorphicLayoutEffect(() => {
    const id = pendingFocus.current;
    if (id === null || dataItems === undefined) return;
    const rowEl = [...(treeRef.current?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].find(
      (element) => element.dataset["id"] === id,
    );
    if (rowEl) {
      pendingFocus.current = null;
      rowEl.focus();
    }
  });

  const commitExpanded = useCallback(
    (next: readonly string[]): void => {
      if (expanded === undefined) setUncontrolledExpanded(next);
      onChange?.([...next]);
    },
    [expanded, onChange],
  );
  const commitRef = useRef(commitExpanded);
  commitRef.current = commitExpanded;

  // Runs after the collection's flush (declared after it), so `known()` holds
  // every row this commit mounted.
  useIsomorphicLayoutEffect(() => {
    const running = probe.current;
    if (running === null) return;
    const { tree, entries } = knownRef.current();
    if (running.kind === "reveal") {
      const ancestors = ancestorsOf(tree, running.target);
      if (ancestors !== null) {
        probe.current = null;
        setProbeOpen(null);
        if (ancestors.length > 0) commitRef.current(Array.from(new Set([...running.base, ...ancestors])));
        setFocusedId(running.target);
        return;
      }
    }
    const branches = branchIds(tree, entries);
    const opened = new Set(probeOpen ?? []);
    if (branches.some((id) => !opened.has(id))) {
      setProbeOpen(branches);
      return;
    }
    probe.current = null;
    setProbeOpen(null);
    if (running.kind === "expandAll") commitRef.current(branches);
  });

  const treeControllerApi = useMemo<TreeApi>(() => {
    // A request the known rows answer settles now; otherwise a probe opens
    // branches until the rows it needs have mounted.
    const startProbe = (next: Probe): void => {
      probe.current = next;
      setProbeOpen((current) => current ?? []);
    };
    return {
      ...handle.api,
      expandAll: () => {
        const { tree, entries } = knownRef.current();
        if (dataItems !== undefined) {
          commitRef.current(branchIds(tree, entries));
          return;
        }
        startProbe({ kind: "expandAll" });
      },
      collapseAll: () => {
        probe.current = null;
        setProbeOpen(null);
        commitRef.current([]);
      },
      setValue: (next) => {
        if (selected === undefined) {
          setUncontrolledSelected(next === null ? undefined : next);
        }
        if (typeof next === "string") onSelect?.(next);
      },
      reveal: (targetId: string) => {
        const ancestors = ancestorsOf(knownRef.current().tree, targetId);
        if (ancestors !== null || dataItems !== undefined) {
          if (ancestors !== null && ancestors.length > 0) {
            commitRef.current(Array.from(new Set([...currentExpanded, ...ancestors])));
          }
          setFocusedId(targetId);
          if (dataItems !== undefined) {
            handle.api.focus(targetId);
            pendingFocus.current = targetId;
          }
          return;
        }
        startProbe({ kind: "reveal", target: targetId, base: currentExpanded });
      },
    };
  }, [handle.api, dataItems, selected, currentExpanded, onSelect]);

  useControllerAttach(controller, treeControllerApi);

  const onCompoundKeyDown = useCallback(
    (e: KeyboardEvent<HTMLUListElement>) => {
      if (disabled) return;
      const rootEl = treeRef.current;
      if (!rootEl) return;
      const visible = [...rootEl.querySelectorAll<HTMLElement>('[role="treeitem"]')];
      const enabled = visible.filter((el) => el.getAttribute("aria-disabled") !== "true");
      if (enabled.length === 0) return;

      const activeEl =
        (typeof document !== "undefined" &&
          (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[role="treeitem"]')) ||
        enabled.find((el) => el.dataset["value"] === focusedId) ||
        enabled[0];
      if (!activeEl) return;

      const curId = activeEl.dataset["value"] ?? "";
      const curIdx = enabled.indexOf(activeEl);
      const focusEl = (target: HTMLElement | undefined): void => {
        if (!target) return;
        const id = target.dataset["value"];
        if (id) setFocusedId(id);
        target.focus();
      };

      if (e.key === "ArrowDown") {
        e.preventDefault();
        focusEl(enabled[Math.min(enabled.length - 1, (curIdx >= 0 ? curIdx : 0) + 1)]);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        focusEl(enabled[Math.max(0, (curIdx >= 0 ? curIdx : 0) - 1)]);
      } else if (e.key === "Home") {
        e.preventDefault();
        focusEl(enabled[0]);
      } else if (e.key === "End") {
        e.preventDefault();
        focusEl(enabled[enabled.length - 1]);
      } else if (e.key === "ArrowRight") {
        const expAttr = activeEl.getAttribute("aria-expanded");
        if (expAttr === "false") {
          e.preventDefault();
          if (curId) setBranchExpanded(curId, true);
        } else if (expAttr === "true") {
          const firstChild = activeEl.querySelector<HTMLElement>('[role="group"] [role="treeitem"]:not([aria-disabled="true"])');
          if (firstChild) {
            e.preventDefault();
            focusEl(firstChild);
          }
        }
      } else if (e.key === "ArrowLeft") {
        const expAttr = activeEl.getAttribute("aria-expanded");
        if (expAttr === "true") {
          e.preventDefault();
          if (curId) setBranchExpanded(curId, false);
        } else {
          const parentItem = activeEl.parentElement?.closest<HTMLElement>('[role="treeitem"]:not([aria-disabled="true"])');
          if (parentItem && rootEl.contains(parentItem)) {
            e.preventDefault();
            focusEl(parentItem);
          }
        }
      } else if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        if (curId) {
          selectItem(curId);
          if (activeEl.hasAttribute("aria-expanded")) {
            toggleExpanded(curId);
          }
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const needle = e.key.toLowerCase();
        const start = curIdx >= 0 ? curIdx : 0;
        for (let step = 1; step <= enabled.length; step += 1) {
          const candidate = enabled[(start + step) % enabled.length];
          const text = candidate?.textContent?.trim().toLowerCase() ?? "";
          if (candidate && text.startsWith(needle)) {
            e.preventDefault();
            focusEl(candidate);
            break;
          }
        }
      }
    },
    [disabled, focusedId, setBranchExpanded, selectItem, toggleExpanded],
  );

  if (children !== undefined) {
    const scopeValue: TreeCompoundScope = {
      handle: handle as unknown as Handle,
      checked: new Set(currentChecked),
      toggleChecked,
      expandedSet: shownSet,
      loadingSet: new Set(loadingIds),
      failedSet: new Set(failedIds),
      toggleExpanded,
      setBranchExpanded,
      selectedId: firstSelected,
      selectedSet,
      selectItem,
      focusedId: focusedId ?? firstSelected,
      setFocusedId,
      treeDisabled: disabled,
      register: collection.register,
    };
    return createElement(
      TreeCompoundContext.Provider,
      { value: scopeValue },
      createElement(
        "ul",
        {
          role: "tree",
          "data-slot": "tree",
          ...(label ? { "aria-label": label } : {}),
          "aria-disabled": disabled ? "true" : undefined,
          "data-disabled": disabled ? "" : undefined,
          className,
          style: { listStyle: "none", margin: 0, ...style },
          ref: mergedTreeRef,
          onKeyDown: onCompoundKeyDown,
          ...element,
        },
        children,
      ),
    );
  }

  const rowIds = handle.api.visibleIds();
  const checkedSet = new Set(currentChecked);
  const rows = rowIds.map((id, index) =>
    createElement(TreeRowView, {
      key: id,
      handle: handle as unknown as Handle,
      index,
      id,
      extras: {
        selected: selectedSet.has(id),
        checkbox: checkboxes,
        checked: checkedSet.has(id),
        loading: loadingIds.includes(id),
        failed: failedIds.includes(id),
        toggleChecked,
      },
    }),
  );

  return createElement(
    TreeCompoundContext.Provider,
    {
      value: {
        handle: handle as unknown as Handle,
        expandedSet,
        toggleExpanded,
        setBranchExpanded,
        selectedId: firstSelected,
        selectedSet,
        selectItem,
        focusedId: focusedId ?? firstSelected,
        setFocusedId,
        treeDisabled: disabled,
      },
    },
    usePart(
      handle as never,
      "root",
      {
        ...element,
        className,
        style,
        ref: mergedTreeRef,
        children: rows,
      },
      render as never,
    ) as ReactElement,
  );
}

Tree.displayName = "tree";

const TreeRowItemContext = createContext<{
  readonly id: string;
  readonly level: number;
  readonly hasChildren: boolean;
  readonly isExpanded: boolean;
  readonly isSelected: boolean;
  readonly disabled: boolean;
} | null>(null);

export function TreeGroup({ style, ...props }: ComponentPropsWithoutRef<"ul">): ReactNode {
  const item = useContext(TreeRowItemContext);
  if (item && item.hasChildren && !item.isExpanded) {
    return null;
  }
  const nextLevel = (item?.level ?? 1) + 1;
  return createElement(
    TreeLevelContext.Provider,
    { value: nextLevel },
    createElement("ul", {
      role: "group",
      "data-part": "group",
      "data-slot": "tree-group",
      ...(item?.isExpanded ? { "data-expanded": "" } : {}),
      ...props,
      style: { listStyle: "none", margin: 0, padding: 0, ...style },
    }),
  );
}

export function TreeItem({
  children,
  id,
  value,
  branch,
  disabled: itemDisabled = false,
  style,
  ...rest
}: ComponentPropsWithoutRef<"li"> & {
  readonly id?: string | undefined;
  readonly value?: string | undefined;
  readonly branch?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}): ReactNode {
  const ctx = useContext(TreeCompoundContext);
  const level = useContext(TreeLevelContext);
  const parentRow = useContext(TreeRowItemContext);
  const itemId = id ?? value ?? "";
  const hasChildren = branch ?? hasTreeGroupChild(children);
  // A row without an id is known to the walk only.
  const rowRef = useCollectionItem<TreeEntry, HTMLLIElement>(
    itemId === "" ? undefined : ctx?.register,
    treeEntry(itemId, { children, branch, disabled: itemDisabled }, parentRow?.id),
  );
  const isExpanded = hasChildren && Boolean(itemId && ctx?.expandedSet.has(itemId));
  const isSelected = Boolean(itemId && (ctx?.selectedSet ? ctx.selectedSet.has(itemId) : ctx?.selectedId === itemId));
  const isDisabled = Boolean(ctx?.treeDisabled || itemDisabled);
  const isCurrent = Boolean(itemId && ctx?.focusedId === itemId);
  const isTabStop = !isDisabled && isCurrent;

  return createElement(
    TreeRowItemContext.Provider,
    {
      value: {
        id: itemId,
        level,
        hasChildren,
        isExpanded,
        isSelected,
        disabled: isDisabled,
      },
    },
    createElement(
      "li",
      {
        role: "treeitem",
        "data-slot": "tree-item",
        "data-part": "row",
        "data-id": itemId,
        "data-value": itemId,
        "data-level": level,
        "aria-level": level,
        ...(hasChildren ? { "data-branch": "", "aria-expanded": isExpanded ? "true" : "false" } : {}),
        "aria-selected": isSelected ? "true" : "false",
        ...(isDisabled ? { "aria-disabled": "true", "data-disabled": "" } : {}),
        ...(hasChildren ? { "data-expanded": isExpanded ? "true" : "false" } : {}),
        ...(isSelected ? { "data-selected": "" } : {}),
        ...(isCurrent ? { "data-current": "" } : {}),
        tabIndex: isDisabled ? undefined : isTabStop ? 0 : -1,
        ...rest,
        ref: rowRef,
        style: {
          "--tree-level": level,
          ...style,
        } as CSSProperties,
      },
      children,
    ),
  );
}

export interface TreeIndicatorState {
  readonly expanded: boolean;
  readonly disabled: boolean;
  readonly loading: boolean;
  readonly failed: boolean;
}

export function TreeItemIndicator({
  children,
  ...props
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?: ReactNode | ((state: TreeIndicatorState) => ReactNode);
}): ReactNode {
  const ctx = useContext(TreeRowItemContext);
  const treeCtx = useContext(TreeCompoundContext);
  const state: TreeIndicatorState = {
    expanded: Boolean(ctx?.hasChildren && ctx.isExpanded),
    disabled: Boolean(ctx?.disabled),
    loading: Boolean(ctx?.id && treeCtx?.loadingSet?.has(ctx.id)),
    failed: Boolean(ctx?.id && treeCtx?.failedSet?.has(ctx.id)),
  };
  const content = typeof children === "function" ? children(state) : children;
  return createElement(
    "span",
    {
      "data-slot": "tree-indicator",
      "data-part": "indicator",
      "aria-hidden": "true",
      ...(state.expanded ? { "data-expanded": "" } : {}),
      ...(state.disabled ? { "data-disabled": "" } : {}),
      ...props,
    },
    content,
  );
}

export function TreeItemCheckbox({
  style,
  onClick,
  ...props
}: ComponentPropsWithoutRef<"input">): ReactNode {
  const ctx = useContext(TreeCompoundContext);
  const item = useContext(TreeRowItemContext);
  const id = item?.id ?? "";
  const isChecked = id ? Boolean(ctx?.checked?.has(id)) : false;
  const isDisabled = Boolean(item?.disabled);
  return createElement("input", {
    type: "checkbox",
    "data-slot": "tree-checkbox",
    "data-part": "checkbox",
    ...(isChecked ? { "data-checked": "" } : {}),
    ...(isDisabled ? { "data-disabled": "", disabled: true } : {}),
    checked: isChecked,
    onClick: (e: React.MouseEvent<HTMLInputElement>) => {
      e.stopPropagation();
      onClick?.(e);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      props.onChange?.(e);
      if (id && !isDisabled) ctx?.toggleChecked?.(id);
    },
    ...props,
    style: { appearance: "none", margin: 0, ...style },
  });
}

export function TreeItemLabel({
  children,
  render,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>> | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly pending: boolean; readonly selected: boolean; readonly expanded: boolean }) => ReactNode);
}): ReactNode {
  const ctx = useContext(TreeCompoundContext);
  const item = useContext(TreeRowItemContext);
  const selected = item?.isSelected ?? false;
  const expanded = item?.isExpanded ?? false;
  const branch = item?.hasChildren ?? false;
  const disabled = item?.disabled ?? false;
  const current = Boolean(item && ctx?.focusedId === item.id);
  const pending = Boolean(item?.id && ctx?.loadingSet?.has(item.id));
  const state = { pending, selected, expanded };
  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    onClick?.(e as React.MouseEvent<HTMLSpanElement>);
    e.stopPropagation();
    if (!item || item.disabled || !ctx || !item.id) return;
    ctx.setFocusedId(item.id);
    const rowEl = (e.currentTarget as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    rowEl?.focus();
    ctx.selectItem(item.id, e.nativeEvent);
    if (item.hasChildren) {
      ctx.toggleExpanded(item.id);
    }
  };
  const resolvedChildren = typeof children === "function" ? children(state) : children;
  return renderElement(
    "span",
    {
      "data-slot": "tree-label",
      "data-part": "label",
      ...(branch ? { "data-branch": "" } : {}),
      ...(selected ? { "data-selected": "" } : {}),
      ...(branch && expanded ? { "data-expanded": "" } : {}),
      ...(current ? { "data-current": "" } : {}),
      ...(disabled ? { "data-disabled": "" } : {}),
      ...rest,
      onClick: handleClick,
      children: resolvedChildren,
    },
    render,
    state,
  );
}

