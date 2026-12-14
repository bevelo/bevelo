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
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, KeyboardEvent, ReactElement, ReactNode, Ref } from "react";
import { createDetails, foldSearchText, treeChecked, treeCollection, treeToggleChecked } from "@bevelo/core";
import { shallowEqualArray } from "@bevelo/runtime/equal";
import type { ChangeDetails, TreeCheck, TreeItem as TreeItemCore } from "@bevelo/core";
import { announce } from "@bevelo/dom";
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
  /** Whether a branch is expanded. */
  isExpanded(value: string): boolean;
};

/** Creates an imperative controller for a `Tree`. */
export function createTreeController(): Controller<TreeApi> {
  return createController<TreeApi>();
}

/** Why the expansion, the selection or the checked rows changed. */
export type TreeChangeReason = "item-press" | "trigger-press" | "list-navigation" | "imperative";

/** What `onChange`, `onValueChange` and `onCheckedChange` receive after the new value. */
export type TreeChangeDetails = ChangeDetails<TreeChangeReason>;

/** The selected value: one row's value or `null`, or a list with `mode="multiple"`. */
export type TreeValue = string | string[] | null;

// Two paths share one component.
//
// The data path (`items` or `paths`, no children) renders the primitive's flat
// rows: the primitive owns the expansion set, the roving cursor and the
// WAI-ARIA treeview keyboard, and this wrapper focuses the row whose `data-id`
// is the new cursor.
//
// The compound path (children) renders the host's TreeItem, TreeGroup and
// label parts. Its rows register with the root, which learns the tree's shape
// from them (or from `items` when the host passes both), and owns the
// expansion, the selection, the checked rows and the tab stop. Keys and
// presses land on the row they belong to: a nested row's key never reaches
// its parent's.

/** The root's part state, as a render function sees it. */
export interface TreePartState {
  readonly disabled: boolean;
  readonly label: string;
  readonly selected: string | undefined;
  readonly expanded: string[];
}

type Handle = HeadlessHandle<PrimitiveTreeOptions, PrimitiveTreeState, PrimitiveTreeApi>;

export type TreeProps = {
  /** The data set. Without children the component renders the visible part of it; with children it is the tree's shape. */
  items?: readonly (TreeItemData | TreeItemCore)[];
  /** Path strings converted into a tree when items are not passed directly. */
  paths?: readonly string[];
  children?: ReactNode;
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded?: readonly string[];
  /** What is expanded when the host does not control it. The ancestors of `current` are added. */
  defaultExpanded?: readonly string[];
  /** The host's selected id(s). A present value makes the selection controlled. */
  selected?: string | readonly string[];
  /** Starting selected id(s) for uncontrolled trees. */
  defaultValue?: string | readonly string[] | null;
  /** Selection mode (`"single"`, `"multiple"`, or `"none"`). */
  mode?: "single" | "multiple" | "none" | string;
  /**
   * Whether moving focus with the keyboard selects, with one row selectable:
   * `"automatic"` selects the focused row, `"manual"` waits for Enter, Space or a press.
   */
  activation?: "automatic" | "manual";
  /** Whether pressing a branch's row expands or collapses it. Its indicator always does. */
  expandOnPress?: boolean;
  /** Async child loader invoked when a branch expands. */
  loadChildren?: (value: string, details: { readonly signal: AbortSignal }) => Promise<void> | void;
  /** Invoked when a row is pressed or Enter is pressed on it, apart from selecting it. */
  onAction?: (value: string, details: { readonly event?: Event | undefined }) => void;
  /** Renders a checkbox in every data row, and gives composed rows a checked state Space toggles. */
  checkboxes?: boolean;
  /** Checked ids when checkboxes are used. A branch stands for every leaf in it. */
  checked?: readonly string[];
  defaultChecked?: readonly string[];
  /** Reports the next checked leaves. `details.cancel()` keeps the current ones. */
  onCheckedChange?: (ids: string[], details: TreeChangeDetails) => void;
  /** The value of the row for the current page: `aria-current="page"`, the first tab stop, and its ancestors expand. */
  current?: string | null;
  /** Whether collapsed branches keep their groups in the page, hidden. */
  keepMounted?: boolean;
  /** Disables the whole tree: no tab stop, no keys, no reports. */
  disabled?: boolean;
  /** Accessible name of the tree. */
  label?: string;
  /** Indentation per level, in pixels. */
  indent?: number;
  /** Reports the next expanded ids. `details.cancel()` keeps the current ones. */
  onChange?: (ids: string[], details: TreeChangeDetails) => void;
  /** Reports the next selected value. `details.cancel()` keeps the current one. */
  onValueChange?: (value: TreeValue, details: TreeChangeDetails) => void;
  /** Reports a chosen row. */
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

const INDICATOR = "▸";

// One identity per empty list: a fresh `[]` on every render would look like a
// changed option to the kernel's `update` and renotify without end.
const EMPTY_ITEMS: readonly TreeItemCore[] = [];
const EMPTY_IDS: readonly string[] = [];
const NO_WALK: ReturnType<typeof extractTreeItems> = { tree: [], entries: [] };
const COUNT_EVERY_LEAF = (): boolean => true;

/** A row as the collection registry sees it: flat, with its parent's id. */
interface TreeEntry {
  readonly value: string;
  readonly label: string;
  readonly parent?: string;
  readonly branch?: true;
  readonly disabled?: true;
}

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

/** A row's label: its TreeItemLabel's text, else all of its text. */
function treeLabel(children: ReactNode): string {
  const labelEl = Array.isArray(children)
    ? children.find((c) => isValidElement(c) && c.type === TreeItemLabel)
    : isValidElement(children) && children.type === TreeItemLabel
      ? children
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

/** The rows of `items` data, in document order, as composed rows would register them. */
function dataEntries(list: readonly TreeItemData[], parent?: string, out: TreeEntry[] = []): TreeEntry[] {
  for (const item of list) {
    const value = item.value ?? item.id ?? item.label;
    out.push({
      value,
      label: item.label,
      ...(parent === undefined ? {} : { parent }),
      ...(item.children === undefined ? {} : { branch: true }),
      ...(item.disabled ? { disabled: true } : {}),
    });
    if (item.children) dataEntries(item.children, value, out);
  }
  return out;
}

/** A node of the tree's shape, as the tri-state checkbox helpers take it. */
interface ShapeNode {
  readonly id: string;
  readonly disabled?: boolean;
  readonly children?: readonly ShapeNode[];
}

/** What the compound tree knows about its rows: their order, nesting and flags. */
interface TreeShape {
  /** Every known row, parents before children, siblings in order. */
  readonly order: readonly string[];
  readonly entry: ReadonlyMap<string, TreeEntry>;
  readonly parent: ReadonlyMap<string, string | null>;
  readonly children: ReadonlyMap<string | null, readonly string[]>;
  readonly nodes: readonly ShapeNode[];
}

/**
 * The shape from the registered rows, with the walk's rows grafted under a
 * branch none of whose rows registered (a collapsed branch).
 */
function shapeOf(registered: readonly TreeEntry[], walked: readonly TreeEntry[]): TreeShape {
  const entry = new Map<string, TreeEntry>();
  const children = new Map<string | null, string[]>();
  const add = (row: TreeEntry): void => {
    if (entry.has(row.value)) return;
    entry.set(row.value, row);
    const key = row.parent ?? null;
    const siblings = children.get(key);
    if (siblings) siblings.push(row.value);
    else children.set(key, [row.value]);
  };
  for (const row of registered) add(row);
  const registeredParents = new Set(registered.map((row) => row.parent ?? null));
  for (const row of walked) {
    if (!registeredParents.has(row.parent ?? null)) add(row);
  }
  const order: string[] = [];
  const parent = new Map<string, string | null>();
  const visit = (key: string | null): ShapeNode[] =>
    (children.get(key) ?? []).map((id) => {
      order.push(id);
      parent.set(id, key);
      const row = entry.get(id) as TreeEntry;
      const below = visit(id);
      return {
        id,
        ...(row.disabled ? { disabled: true } : {}),
        ...(below.length > 0 || row.branch ? { children: below } : {}),
      };
    });
  const nodes = visit(null);
  return { order, entry, parent, children, nodes };
}

function ancestorsIn(shape: TreeShape, id: string): string[] {
  const out: string[] = [];
  const seen = new Set([id]);
  for (let up = shape.parent.get(id) ?? null; up !== null && !seen.has(up); up = shape.parent.get(up) ?? null) {
    seen.add(up);
    out.unshift(up);
  }
  return out;
}

function descendantsIn(shape: TreeShape, id: string, out: string[] = []): string[] {
  for (const child of shape.children.get(id) ?? []) {
    out.push(child);
    descendantsIn(shape, child, out);
  }
  return out;
}

function isBranchIn(shape: TreeShape, id: string): boolean {
  return shape.entry.get(id)?.branch === true || (shape.children.get(id)?.length ?? 0) > 0;
}

function toKeys(value: TreeValue | undefined): string[] {
  if (value === null || value === undefined) return [];
  return typeof value === "string" ? [value] : value;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key) => b.includes(key));
}

function isApple(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

function idPart(value: string): string {
  return value.replace(/[^\w-]/g, (char) => `_${char.charCodeAt(0).toString(16)}`);
}

/**
 * Typeahead as the WAI-ARIA practices describe it for trees: typed characters
 * build a query that clears after half a second, and the next row whose label
 * starts with it takes focus. The same character again steps through the rows
 * that start with it.
 */
function createTypeahead(timeout = 500) {
  let query = "";
  let lastKey = "";
  let stepping = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reset = (): void => {
    query = "";
    lastKey = "";
    stepping = false;
    clearTimeout(timer);
  };
  const scan = (labels: readonly string[], prefix: string, start: number): number => {
    for (let step = 0; step < labels.length; step += 1) {
      const index = (((start + step) % labels.length) + labels.length) % labels.length;
      if (foldSearchText(labels[index] ?? "").startsWith(prefix)) return index;
    }
    return -1;
  };
  const search = (key: string, labels: readonly string[], current: number): number => {
    if ([...key].length !== 1 || (key === " " && query === "")) return -1;
    clearTimeout(timer);
    timer = setTimeout(reset, timeout);
    const char = foldSearchText(key) || key;
    stepping = char === lastKey && (stepping || query.length === 1);
    lastKey = char;
    query += char;
    if (stepping) {
      const whole = scan(labels, query, Math.max(current, 0));
      return whole !== -1 ? whole : scan(labels, char, current + 1);
    }
    return scan(labels, query, query.length === 1 ? current + 1 : Math.max(current, 0));
  };
  return { search, reset, active: () => query !== "" };
}

/** One visible row: the twisty (a branch only) and the label span. */
function TreeRowView(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly id: string;
  readonly extras: {
    readonly selected: boolean;
    readonly checkbox: boolean;
    readonly checked: boolean;
    readonly loading: boolean;
    readonly failed: boolean;
    readonly toggleChecked: (id: string) => void;
  };
}): ReactNode {
  const { extras } = props;
  const address = { index: props.index };
  const disabled =
    (props.handle.part("row", address)?.state as { readonly disabled?: boolean } | undefined)?.disabled ===
    true;
  const indicator = usePart(
    props.handle,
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
    props.handle,
    "label",
    { children: (partState: { readonly label: string }) => partState.label },
    undefined,
    address,
  );
  return usePart(
    props.handle,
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

function branchIds(list: readonly TreeItemCore[], out: string[] = []): string[] {
  for (const item of list) {
    if (item.children && item.children.length > 0) out.push(item.id);
    if (item.children) branchIds(item.children, out);
  }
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

type LoadChildrenFn = ((id: string, options: { readonly signal: AbortSignal }) => Promise<void> | void) | undefined;

function useTreeLoader(loadChildren: LoadChildrenFn) {
  const [loadingIds, setLoadingIds] = useState<readonly string[]>(EMPTY_IDS);
  const [failedIds, setFailedIds] = useState<readonly string[]>(EMPTY_IDS);
  const loads = useRef(new Set<AbortController>());
  useEffect(() => {
    const running = loads.current;
    return () => {
      for (const ac of running) ac.abort();
    };
  }, []);
  const loadBranch = useCallback(
    (id: string, fn: LoadChildrenFn = loadChildren): void => {
      if (!fn) return;
      setLoadingIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setFailedIds((prev) => prev.filter((x) => x !== id));
      const ac = new AbortController();
      loads.current.add(ac);
      const settle = (ok: boolean): void => {
        loads.current.delete(ac);
        setLoadingIds((prev) => prev.filter((x) => x !== id));
        if (!ok) setFailedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      };
      new Promise<void>((resolve) => resolve(fn(id, { signal: ac.signal }))).then(
        () => settle(true),
        () => settle(false),
      );
    },
    [loadChildren],
  );
  return { loadingIds, failedIds, loadBranch };
}

export function Tree(props: TreeProps): ReactElement {
  return props.children !== undefined ? createElement(CompoundTree, props) : createElement(DataTree, props);
}

Tree.displayName = "tree";

/** The data path: the primitive renders the visible rows of `items` or `paths`. */
function DataTree(props: TreeProps): ReactElement {
  const {
    items: itemsProp,
    paths,
    children: _children,
    expanded,
    defaultExpanded = EMPTY_IDS,
    selected,
    defaultValue,
    mode = "single",
    activation: _activation,
    expandOnPress: _expandOnPress,
    loadChildren,
    onAction,
    checkboxes = false,
    checked: checkedProp,
    defaultChecked = EMPTY_IDS,
    onCheckedChange,
    current: _current,
    keepMounted: _keepMounted,
    disabled = false,
    label = "",
    indent = 16,
    onChange,
    onValueChange,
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
  const [uncontrolledSelected, setUncontrolledSelected] = useState<string | readonly string[] | undefined>(
    defaultValue ?? undefined,
  );
  const [uncontrolledChecked, setUncontrolledChecked] = useState<readonly string[]>(defaultChecked);
  const { loadingIds, failedIds, loadBranch } = useTreeLoader(loadChildren);

  const currentExpanded = expanded ?? uncontrolledExpanded;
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

  const currentChecked = checkedProp ?? uncontrolledChecked;
  const toggleChecked = (id: string): void => {
    const next = currentChecked.includes(id)
      ? currentChecked.filter((x) => x !== id)
      : [...currentChecked, id];
    const details = createDetails<TreeChangeReason>({ reason: "item-press" });
    onCheckedChange?.(next, details);
    if (details.canceled) return;
    if (checkedProp === undefined) setUncontrolledChecked(next);
  };

  const selectItem = (id: string): void => {
    if (disabled) return;
    if (mode === "none") {
      onAction?.(id, {});
      return;
    }
    const next: TreeValue =
      mode === "multiple"
        ? selectedSet.has(id)
          ? [...selectedSet].filter((x) => x !== id)
          : [...selectedSet, id]
        : id;
    const details = createDetails<TreeChangeReason>({ reason: "item-press" });
    onValueChange?.(next, details);
    if (details.canceled) return;
    if (selected === undefined) setUncontrolledSelected(next);
    onSelect?.(id);
    if (mode !== "multiple") onAction?.(id, {});
  };

  const treeRef = useRef<HTMLUListElement | null>(null);
  const mergedTreeRef = useMemo(() => (hostRef ? mergeRefs(treeRef, hostRef) : treeRef), [hostRef]);

  const items = useMemo((): TreeItemCore[] => {
    const src = dataSource(itemsProp, paths);
    return src === undefined ? (EMPTY_ITEMS as TreeItemCore[]) : toCoreItems(src);
  }, [itemsProp, paths]);

  const commitExpanded = (next: readonly string[], reason: TreeChangeReason): void => {
    const details = createDetails<TreeChangeReason>({ reason });
    onChange?.([...next], details);
    if (details.canceled) return;
    if (expanded === undefined) setUncontrolledExpanded(next);
    for (const id of next) if (!currentExpanded.includes(id)) loadBranch(id);
  };
  // The adapter owns expansion and selection the host leaves uncontrolled, so
  // the primitive always gets a list: that is what lets the controller rewrite
  // expansion, a branch load when it opens, and the selection modes apply to a press.
  const latest = useRef({ commitExpanded, selectItem });
  latest.current = { commitExpanded, selectItem };
  const onDataChange = useCallback((next: string[]): void => {
    latest.current.commitExpanded(next, "item-press");
  }, []);
  const onDataSelect = useCallback((id: string): void => {
    latest.current.selectItem(id);
  }, []);
  const handle = usePrimitive(treePrimitive, {
    items,
    expanded: currentExpanded,
    ...(firstSelected === undefined ? {} : { selected: firstSelected }),
    disabled,
    label,
    indent,
    onChange: onDataChange,
    onSelect: onDataSelect,
  });
  // A revealed row may only mount on the render its ancestors open in.
  const pendingFocus = useRef<string | null>(null);
  useIsomorphicLayoutEffect(() => {
    const id = pendingFocus.current;
    if (id === null) return;
    const rowEl = [...(treeRef.current?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].find(
      (el) => el.dataset["id"] === id,
    );
    if (rowEl) {
      pendingFocus.current = null;
      rowEl.focus();
    }
  });

  const controllerApi: TreeApi = {
    ...handle.api,
    expandAll: () => latest.current.commitExpanded(branchIds(items), "imperative"),
    collapseAll: () => latest.current.commitExpanded([], "imperative"),
    setValue: (next) => {
      if (selected === undefined) setUncontrolledSelected(next === null ? undefined : next);
      if (typeof next === "string") onSelect?.(next);
    },
    reveal: (targetId: string) => {
      const ancestors = ancestorsOf(items, targetId);
      if (ancestors !== null && ancestors.length > 0) {
        latest.current.commitExpanded(Array.from(new Set([...currentExpanded, ...ancestors])), "imperative");
      }
      handle.api.focus(targetId);
      pendingFocus.current = targetId;
    },
    isExpanded: (value) => currentExpanded.includes(value),
  };
  const apiRef = useRef(controllerApi);
  apiRef.current = controllerApi;
  const stableApi = useMemo<TreeApi>(
    () => ({
      expandedIds: () => apiRef.current.expandedIds(),
      visibleIds: () => apiRef.current.visibleIds(),
      toggle: (id) => apiRef.current.toggle(id),
      focus: (id) => apiRef.current.focus(id),
      rovingId: () => apiRef.current.rovingId(),
      expandAll: () => apiRef.current.expandAll(),
      collapseAll: () => apiRef.current.collapseAll(),
      setValue: (next) => apiRef.current.setValue(next),
      reveal: (id) => apiRef.current.reveal(id),
      isExpanded: (value) => apiRef.current.isExpanded(value),
    }),
    [],
  );
  useControllerAttach(controller, stableApi);

  const checkedSet = new Set(currentChecked);
  const rows = handle.api.visibleIds().map((id, index) =>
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

  return usePart(
    handle,
    "root",
    { ...element, className, style, ref: mergedTreeRef, children: rows },
    render,
  ) as ReactElement;
}

/** What every composed part reads from its tree. */
interface TreeScope {
  readonly id: string;
  readonly mode: "single" | "multiple" | "none";
  readonly checkable: boolean;
  readonly disabled: boolean;
  readonly keepMounted: boolean;
  readonly shown: ReadonlySet<string>;
  readonly selected: ReadonlySet<string>;
  readonly checks: (value: string) => TreeCheck;
  readonly current: string | null;
  readonly tabStop: string | undefined;
  readonly loading: ReadonlySet<string>;
  readonly failed: ReadonlySet<string>;
  readonly position: (value: string) => { readonly index: number; readonly size: number } | undefined;
  readonly register: RegisterEntry<TreeEntry>;
  readonly actions: TreeActions;
}

/** What the parts' events ask of their tree. Stable for the tree's lifetime. */
interface TreeActions {
  readonly press: (value: string, el: HTMLElement, event: Event) => void;
  readonly pressIndicator: (value: string, el: HTMLElement | null, event: MouseEvent) => void;
  readonly pressCheckbox: (value: string, el: HTMLElement | null, event: Event) => void;
  readonly focused: (value: string) => void;
}

const TreeCompoundContext = createContext<TreeScope | null>(null);
const TreeLevelContext = createContext<number>(1);

/** Events a part already acted on, which the row's own press then leaves alone. */
const partPresses = new WeakSet<Event>();

/**
 * A controller request that may need rows the tree has not mounted yet. While
 * it runs, every known branch is opened internally (never reported) so rows
 * inside host components mount and register; it ends once no new branch shows
 * up, or, for `reveal`, once the target is known.
 */
type Probe =
  | { readonly kind: "expandAll" }
  | { readonly kind: "reveal"; readonly target: string; readonly base: readonly string[] };

/** The compound path: the host composes TreeItem, TreeGroup and the item parts. */
function CompoundTree(props: TreeProps): ReactElement {
  const {
    items: itemsProp,
    paths,
    children,
    expanded,
    defaultExpanded = EMPTY_IDS,
    selected,
    defaultValue,
    mode: modeProp = "single",
    activation: _activation = "manual",
    expandOnPress: _expandOnPress = true,
    loadChildren: _loadChildren,
    onAction: _onAction,
    checkboxes = false,
    checked: checkedProp,
    defaultChecked = EMPTY_IDS,
    onCheckedChange: _onCheckedChange,
    current = null,
    keepMounted = false,
    disabled = false,
    label = "",
    indent: _indent,
    onChange: _onChange,
    onValueChange: _onValueChange,
    onSelect: _onSelect,
    controller,
    className,
    style,
    render: _render,
    ref: hostRef,
    ...element
  } = props;
  const mode: TreeScope["mode"] = modeProp === "multiple" || modeProp === "none" ? modeProp : "single";
  const id = useId();

  const dataShape = useMemo(() => {
    const source = dataSource(itemsProp, paths);
    return source === undefined ? undefined : shapeOf(dataEntries(source), []);
  }, [itemsProp, paths]);
  const walk = useMemo(
    () => (dataShape === undefined ? extractTreeItems(children) : NO_WALK),
    [dataShape, children],
  );

  const [ownExpanded, setOwnExpanded] = useState<readonly string[]>(() => {
    const shape = dataShape ?? shapeOf(walk.entries, []);
    const seeded = new Set(defaultExpanded);
    if (current !== null) for (const ancestor of ancestorsIn(shape, current)) seeded.add(ancestor);
    return [...seeded];
  });
  const [ownValue, setOwnValue] = useState<TreeValue>(() => {
    const keys = toKeys(defaultValue as TreeValue | undefined);
    return mode === "multiple" ? keys : (keys[0] ?? null);
  });
  const [ownChecked, setOwnChecked] = useState<readonly string[]>(defaultChecked);
  const { loadingIds, failedIds, loadBranch: loadBranchWith } = useTreeLoader(props.loadChildren);
  const [focusedId, setFocusedId] = useState<string | undefined>(undefined);
  // Branches a running probe opens on top of the expansion; never reported.
  const [probeOpen, setProbeOpen] = useState<readonly string[] | null>(null);
  const probe = useRef<Probe | null>(null);

  const currentExpanded = expanded ?? ownExpanded;
  const value: TreeValue =
    selected === undefined
      ? ownValue
      : mode === "multiple"
        ? toKeys(selected as TreeValue)
        : (toKeys(selected as TreeValue)[0] ?? null);
  const selectedKeys = useMemo(() => toKeys(value), [value]);
  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const shown = useMemo(
    () => new Set(probeOpen === null ? currentExpanded : [...currentExpanded, ...probeOpen]),
    [probeOpen, currentExpanded],
  );
  const checkedValue = checkedProp ?? ownChecked;

  const mountedWalk = useMemo(
    () => (keepMounted ? walk.entries : visibleEntries(walk.entries, shown)),
    [keepMounted, walk, shown],
  );
  const collection = useCollection(mountedWalk);
  const shape = useMemo(
    () => dataShape ?? shapeOf(collection.items, walk.entries),
    [dataShape, collection.items, walk],
  );

  const shows = (key: string): boolean => ancestorsIn(shape, key).every((ancestor) => shown.has(ancestor));
  const isDisabled = (key: string): boolean => disabled || shape.entry.get(key)?.disabled === true;

  const checkStates = useMemo(() => {
    const tree = treeCollection<ShapeNode>(shape.nodes);
    return treeChecked(tree, checkedValue, { counted: COUNT_EVERY_LEAF });
  }, [shape, checkedValue]);
  const checks = useCallback(
    (key: string): TreeCheck => checkStates.get(key) ?? checkedValue.includes(key),
    [checkStates, checkedValue],
  );

  // The row with the tab stop: the one focus last landed on (or its nearest
  // shown ancestor once a collapse hid it), else the current page's, else the
  // first selected, else the first enabled row that shows.
  let tabStop: string | undefined;
  if (!disabled) {
    for (let key = focusedId; key !== undefined && tabStop === undefined; key = shape.parent.get(key) ?? undefined) {
      if (shape.entry.has(key) && shows(key)) tabStop = key;
    }
    tabStop ??=
      [current, ...selectedKeys].find(
        (key): key is string => key !== null && shape.entry.has(key) && shows(key) && !isDisabled(key),
      ) ?? shape.order.find((key) => shows(key) && !isDisabled(key));
  }

  const treeRef = useRef<HTMLUListElement | null>(null);
  const mergedTreeRef = useMemo(() => (hostRef ? mergeRefs(treeRef, hostRef) : treeRef), [hostRef]);

  // Branches expanded with Alt: branches that render inside them later expand too.
  const deep = useRef(new Set<string>());
  const anchor = useRef<string | null>(null);
  const typeahead = useRef<ReturnType<typeof createTypeahead> | null>(null);
  typeahead.current ??= createTypeahead();
  useEffect(() => () => typeahead.current?.reset(), []);
  const pendingFocus = useRef<string | null>(null);

  // Everything the stable event handlers read, as of the last render; a change
  // they commit updates it at once, so two in one event see each other.
  const latest = useRef({
    shape,
    expanded: currentExpanded,
    value,
    checked: checkedValue,
    focusedId,
    props,
    mode,
  });
  latest.current = {
    shape,
    expanded: currentExpanded,
    value,
    checked: checkedValue,
    focusedId,
    props,
    mode,
  };

  const actions = useMemo(() => {
    const s = () => latest.current;
    const disabledKey = (key: string): boolean =>
      s().props.disabled === true || s().shape.entry.get(key)?.disabled === true;
    const itemElement = (key: string): HTMLElement | undefined =>
      [...(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])].find(
        (el) => el.dataset["value"] === key,
      );
    const visibleItems = (): HTMLElement[] =>
      [...(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])].filter(
        (el) => el.closest('[role="group"][hidden]') === null,
      );
    const keyOf = (el: HTMLElement | undefined): string | undefined => el?.dataset["value"];
    const details = (reason: TreeChangeReason, event?: Event): TreeChangeDetails =>
      createDetails<TreeChangeReason>({ reason, event });

    const loadBranch = (key: string): void => loadBranchWith(key, s().props.loadChildren);

    const setExpanded = (next: readonly string[], why: TreeChangeDetails): boolean => {
      const before = s().expanded;
      const unique = [...new Set(next)];
      if (sameSet(unique, before)) return false;
      s().props.onChange?.(unique, why);
      if (why.canceled) return false;
      if (s().props.expanded === undefined) setOwnExpanded(unique);
      latest.current = { ...latest.current, expanded: unique };
      for (const key of unique) if (!before.includes(key)) loadBranch(key);
      return true;
    };

    const setOpen = (key: string, opening: boolean, why: TreeChangeDetails): boolean => {
      if (!opening) deep.current.delete(key);
      const before = s().expanded;
      if (before.includes(key) === opening) return false;
      if (opening && s().shape.entry.has(key) && !isBranchIn(s().shape, key)) return false;
      const changed = setExpanded(opening ? [...before, key] : before.filter((other) => other !== key), why);
      if (!changed || typeof document === "undefined") return changed;
      const el = itemElement(key);
      const active = document.activeElement;
      // VoiceOver on Apple platforms reads nothing when the focused row expands.
      if (el !== undefined && el === active && isApple()) announce(opening ? "Expanded" : "Collapsed");
      // Focus inside a branch that collapses moves to the branch.
      if (!opening && el !== undefined && active !== el && el.contains(active)) el.focus();
      return changed;
    };

    const expandDeep = (key: string, why: TreeChangeDetails): void => {
      deep.current.add(key);
      const below = descendantsIn(s().shape, key).filter((child) => isBranchIn(s().shape, child));
      setExpanded([...s().expanded, key, ...below], why);
    };

    const collapseDeep = (key: string, why: TreeChangeDetails): void => {
      const below = new Set([key, ...descendantsIn(s().shape, key)]);
      for (const branch of below) deep.current.delete(branch);
      setExpanded(
        s().expanded.filter((other) => !below.has(other)),
        why,
      );
    };

    const setValue = (next: TreeValue, why: TreeChangeDetails): boolean => {
      if (shallowEqualArray(toKeys(next), toKeys(s().value))) return false;
      s().props.onValueChange?.(next, why);
      if (why.canceled) return false;
      if (s().props.selected === undefined) setOwnValue(next);
      latest.current = { ...latest.current, value: next };
      return true;
    };
    const selectable = (key: string): boolean => s().mode !== "none" && !disabledKey(key);
    const choose = (key: string, why: TreeChangeDetails): void => {
      if (!selectable(key)) return;
      anchor.current = key;
      if (setValue(s().mode === "multiple" ? [key] : key, why)) s().props.onSelect?.(key);
    };
    const toggle = (key: string, why: TreeChangeDetails): void => {
      if (!selectable(key)) return;
      anchor.current = key;
      const keys = toKeys(s().value);
      const has = keys.includes(key);
      const next: TreeValue =
        s().mode === "multiple" ? (has ? keys.filter((other) => other !== key) : [...keys, key]) : has ? null : key;
      if (setValue(next, why)) s().props.onSelect?.(key);
    };
    const extend = (target: string, from: string, why: TreeChangeDetails): void => {
      const keys = visibleItems().map((el) => keyOf(el) ?? "");
      const start = keys.indexOf(anchor.current ?? from);
      const end = keys.indexOf(target);
      if (start === -1 || end === -1) return;
      const range = keys.slice(Math.min(start, end), Math.max(start, end) + 1).filter(selectable);
      setValue(range, why);
    };
    const toggleAll = (why: TreeChangeDetails): void => {
      const keys = visibleItems()
        .map((el) => keyOf(el) ?? "")
        .filter(selectable);
      const selectedNow = toKeys(s().value);
      setValue(keys.every((key) => selectedNow.includes(key)) ? [] : keys, why);
    };
    // With one row selectable, automatic activation selects wherever a key moves focus.
    const follow = (key: string, event: Event): void => {
      if (s().mode === "single" && s().props.activation === "automatic") {
        choose(key, details("list-navigation", event));
      }
    };

    const toggleChecked = (key: string, why: TreeChangeDetails): boolean => {
      if (disabledKey(key) || !s().shape.entry.has(key)) return false;
      const tree = treeCollection<ShapeNode>(s().shape.nodes);
      const before = s().checked;
      const next = [...treeToggleChecked(tree, before, key, { counted: COUNT_EVERY_LEAF })];
      if (shallowEqualArray(next, before)) return false;
      s().props.onCheckedChange?.(next, why);
      if (why.canceled) return false;
      if (s().props.checked === undefined) setOwnChecked(next);
      latest.current = { ...latest.current, checked: next };
      return true;
    };

    const focusRow = (el: HTMLElement | undefined): void => {
      if (el === undefined) return;
      const key = keyOf(el);
      if (key !== undefined) setFocusedId(key);
      el.focus();
    };

    const press = (key: string, el: HTMLElement, event: Event): void => {
      if (s().props.disabled === true) return;
      const active = typeof document === "undefined" ? null : document.activeElement;
      // A text field inside the row, like a rename, keeps focus.
      const editing =
        active instanceof HTMLElement &&
        active !== el &&
        (active.isContentEditable || active.matches("input, textarea, select"));
      const from = s().focusedId ?? key;
      if (active !== el && !editing) el.focus({ preventScroll: true });
      setFocusedId(key);
      if (disabledKey(key)) return;
      const mouse = event as MouseEvent;
      if (s().mode === "multiple" && mouse.shiftKey) extend(key, from, details("item-press", event));
      else if (s().mode === "multiple" || mouse.ctrlKey || mouse.metaKey) toggle(key, details("item-press", event));
      else choose(key, details("item-press", event));
      if (isBranchIn(s().shape, key) && s().props.expandOnPress !== false) {
        setOpen(key, !s().expanded.includes(key), details("item-press", event));
      }
      s().props.onAction?.(key, { event });
    };

    const pressIndicator = (key: string, el: HTMLElement | null, event: MouseEvent): void => {
      partPresses.add(event);
      if (s().props.disabled === true) return;
      if (el) focusRow(el);
      if (disabledKey(key)) return;
      const why = details("trigger-press", event);
      if (event.altKey) {
        if (s().expanded.includes(key)) collapseDeep(key, why);
        else expandDeep(key, why);
      } else {
        setOpen(key, !s().expanded.includes(key), why);
      }
    };

    const pressCheckbox = (key: string, el: HTMLElement | null, event: Event): void => {
      partPresses.add(event);
      if (s().props.disabled === true) return;
      if (el) focusRow(el);
      toggleChecked(key, details("item-press", event));
    };

    const keydown = (event: KeyboardEvent<HTMLUListElement>): void => {
      if (event.defaultPrevented || s().props.disabled === true) return;
      const target = event.target as HTMLElement;
      // A key sent to the tree itself acts on the focused row.
      const el =
        target.closest<HTMLElement>('[role="treeitem"]') ??
        (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[role="treeitem"]') ??
        null;
      if (el === null || !treeRef.current?.contains(el)) return;
      if (target !== el && target.matches("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) {
        return;
      }
      const key = keyOf(el);
      if (key === undefined) return;
      const native = event.nativeEvent;
      const shape = s().shape;
      const mod = event.ctrlKey || event.metaKey;
      const visible = visibleItems();
      const index = visible.indexOf(el);
      const nav = (): TreeChangeDetails => details("list-navigation", native);
      const parentItem = (): HTMLElement | undefined =>
        el.parentElement?.closest<HTMLElement>('[role="treeitem"]') ?? undefined;
      const moves: Record<string, HTMLElement | undefined> = {
        ArrowDown: visible[index + 1],
        ArrowUp: index > 0 ? visible[index - 1] : undefined,
        Home: visible[0],
        End: visible[visible.length - 1],
      };
      if (event.key in moves && !event.altKey) {
        event.preventDefault();
        const to = moves[event.key];
        const toKey = keyOf(to);
        if (to === undefined || toKey === undefined || to === el) return;
        focusRow(to);
        const homeOrEnd = event.key === "Home" || event.key === "End";
        if (s().mode === "multiple" && event.shiftKey && (!homeOrEnd || mod)) {
          extend(toKey, key, nav());
        } else if (!event.shiftKey) {
          follow(toKey, native);
        }
        return;
      }
      const rtl = getComputedStyle(el).direction === "rtl";
      const forward = rtl ? "ArrowLeft" : "ArrowRight";
      const backward = rtl ? "ArrowRight" : "ArrowLeft";
      const branch = isBranchIn(shape, key);
      const open = branch && s().expanded.includes(key);
      const off = disabledKey(key);
      if (event.key === forward && !mod) {
        if (!branch) return;
        if (event.altKey) {
          if (!off) expandDeep(key, nav());
        } else if (!open) {
          if (off) return;
          setOpen(key, true, nav());
        } else {
          const next = visible[index + 1];
          if (next !== undefined && next.parentElement?.closest('[role="treeitem"]') === el) {
            focusRow(next);
            const nextKey = keyOf(next);
            if (nextKey !== undefined) follow(nextKey, native);
          }
        }
      } else if (event.key === backward && !mod) {
        if (branch && event.altKey && !off) {
          collapseDeep(key, nav());
        } else if (open && !off) {
          setOpen(key, false, nav());
        } else {
          const up = parentItem();
          if (up === undefined || !treeRef.current?.contains(up)) return;
          focusRow(up);
          const upKey = keyOf(up);
          if (upKey !== undefined) follow(upKey, native);
        }
      } else if (event.key === "*") {
        const siblings = (shape.children.get(shape.parent.get(key) ?? null) ?? []).filter(
          (sibling) => isBranchIn(shape, sibling) && !disabledKey(sibling),
        );
        setExpanded([...s().expanded, ...siblings], nav());
      } else if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "a") {
        if (s().mode !== "multiple") return;
        toggleAll(nav());
      } else if (event.key === "Enter" && !mod && !event.altKey) {
        // A link label navigates, and its click presses the row.
        const link = [...el.querySelectorAll<HTMLElement>('[data-slot="tree-label"]')].find(
          (labelEl) => labelEl.closest('[role="treeitem"]') === el,
        );
        if (link?.matches("a[href]")) link.click();
        else press(key, el, native);
      } else if (event.key === " " && !typeahead.current?.active()) {
        const why = details("item-press", native);
        if (s().props.checkboxes === true) toggleChecked(key, why);
        else if (s().mode === "multiple" && event.shiftKey) extend(key, key, why);
        else if (s().mode !== "none") toggle(key, why);
        else return;
      } else if ([...event.key].length === 1 && !mod && !event.altKey) {
        const labels = visible.map((item) => {
          const itemKey = keyOf(item) ?? "";
          return shape.entry.get(itemKey)?.label ?? item.textContent ?? "";
        });
        const found = typeahead.current?.search(event.key, labels, index) ?? -1;
        if (found === -1) return;
        const to = visible[found];
        focusRow(to);
        const toKey = keyOf(to);
        if (toKey !== undefined) follow(toKey, native);
      } else {
        return;
      }
      event.preventDefault();
    };

    // Probing runs after the collection's flush, so `collection.current()`
    // holds every row the last commit mounted.
    const startProbe = (next: Probe): void => {
      probe.current = next;
      setProbeOpen((running) => running ?? []);
    };
    const api: Omit<TreeApi, never> = {
      expandedIds: () => [...s().expanded],
      visibleIds: () =>
        s().shape.order.filter((key) => ancestorsIn(s().shape, key).every((up) => s().expanded.includes(up))),
      toggle: (key) => {
        setOpen(key, !s().expanded.includes(key), details("imperative"));
      },
      focus: (key) => {
        setFocusedId(key);
        pendingFocus.current = key;
      },
      rovingId: () => s().focusedId,
      expandAll: () => {
        if (s().props.items !== undefined || s().props.paths !== undefined) {
          setExpanded(
            s().shape.order.filter((key) => isBranchIn(s().shape, key)),
            details("imperative"),
          );
          return;
        }
        startProbe({ kind: "expandAll" });
      },
      collapseAll: () => {
        probe.current = null;
        setProbeOpen(null);
        deep.current.clear();
        setExpanded([], details("imperative"));
      },
      setValue: (next) => {
        const normalized: TreeValue = next === null ? null : typeof next === "string" ? next : [...next];
        if (setValue(normalized, details("imperative")) && typeof next === "string") s().props.onSelect?.(next);
      },
      reveal: (target) => {
        const shape = s().shape;
        if (!shape.entry.has(target)) {
          startProbe({ kind: "reveal", target, base: s().expanded });
          return;
        }
        const hidden = ancestorsIn(shape, target).filter((up) => !s().expanded.includes(up));
        if (hidden.length > 0 && !setExpanded([...s().expanded, ...hidden], details("imperative"))) return;
        setFocusedId(target);
        pendingFocus.current = target;
      },
      isExpanded: (key) => s().expanded.includes(key),
    };
    return { press, pressIndicator, pressCheckbox, focused: setFocusedId, keydown, setExpanded, api };
  }, []);

  useControllerAttach(controller, actions.api);

  // Branches that render inside one expanded with Alt expand too.
  useIsomorphicLayoutEffect(() => {
    if (deep.current.size === 0) return;
    const add = shape.order.filter(
      (key) =>
        isBranchIn(shape, key) &&
        !currentExpanded.includes(key) &&
        !isDisabled(key) &&
        ancestorsIn(shape, key).some((up) => deep.current.has(up)),
    );
    if (add.length > 0) {
      actions.setExpanded([...currentExpanded, ...add], createDetails<TreeChangeReason>({ reason: "list-navigation" }));
    }
  });

  // A new current page reveals its row.
  const seenCurrent = useRef(current);
  useEffect(() => {
    if (current === seenCurrent.current) return;
    seenCurrent.current = current;
    if (current === null) return;
    const hidden = ancestorsIn(latest.current.shape, current).filter((up) => !latest.current.expanded.includes(up));
    if (hidden.length > 0) {
      actions.setExpanded([...latest.current.expanded, ...hidden], createDetails<TreeChangeReason>({ reason: "imperative" }));
    }
  }, [current, actions]);

  // A focus request may only land once its row mounts and shows.
  useIsomorphicLayoutEffect(() => {
    const key = pendingFocus.current;
    if (key === null) return;
    const rowEl = [...(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])].find(
      (el) => el.dataset["value"] === key && el.closest('[role="group"][hidden]') === null,
    );
    if (rowEl) {
      pendingFocus.current = null;
      rowEl.focus();
    }
  });

  // Runs after the collection's flush (declared after it), so `collection.current()`
  // holds every row this commit mounted.
  useIsomorphicLayoutEffect(() => {
    const running = probe.current;
    if (running === null) return;
    const known = dataShape ?? shapeOf(collection.current(), walk.entries);
    if (running.kind === "reveal" && known.entry.has(running.target)) {
      probe.current = null;
      setProbeOpen(null);
      const ancestors = ancestorsIn(known, running.target);
      if (ancestors.length > 0) {
        actions.setExpanded([...new Set([...running.base, ...ancestors])], createDetails<TreeChangeReason>({ reason: "imperative" }));
      }
      setFocusedId(running.target);
      pendingFocus.current = running.target;
      return;
    }
    const branches = known.order.filter((key) => isBranchIn(known, key));
    const opened = new Set(probeOpen ?? []);
    if (branches.some((key) => !opened.has(key))) {
      setProbeOpen(branches);
      return;
    }
    probe.current = null;
    setProbeOpen(null);
    if (running.kind === "expandAll") {
      actions.setExpanded(branches, createDetails<TreeChangeReason>({ reason: "imperative" }));
    }
  });

  const position = useCallback(
    (key: string) => {
      const siblings = shape.children.get(shape.parent.get(key) ?? null) ?? [];
      const index = siblings.indexOf(key);
      return index === -1 ? undefined : { index: index + 1, size: siblings.length };
    },
    [shape],
  );

  const loadingSet = useMemo(() => new Set(loadingIds), [loadingIds]);
  const failedSet = useMemo(() => new Set(failedIds), [failedIds]);

  const scope = useMemo<TreeScope>(
    () => ({
      id,
      mode,
      checkable: checkboxes,
      disabled,
      keepMounted,
      shown,
      selected: selectedSet,
      checks,
      current,
      tabStop,
      loading: loadingSet,
      failed: failedSet,
      position,
      register: collection.register,
      actions,
    }),
    [
      id,
      mode,
      checkboxes,
      disabled,
      keepMounted,
      shown,
      selectedSet,
      checks,
      current,
      tabStop,
      loadingSet,
      failedSet,
      position,
      collection.register,
      actions,
    ],
  );

  return createElement(
    TreeCompoundContext.Provider,
    { value: scope },
    createElement(
      "ul",
      {
        role: "tree",
        "data-slot": "tree",
        ...(label ? { "aria-label": label } : {}),
        "aria-multiselectable": mode === "multiple" ? "true" : undefined,
        "aria-disabled": disabled ? "true" : undefined,
        "data-disabled": disabled ? "" : undefined,
        className,
        style: { listStyle: "none", margin: 0, ...style },
        ref: mergedTreeRef,
        onKeyDown: actions.keydown,
        ...element,
      },
      children,
    ),
  );
}

/** What the parts inside one row read from it. */
interface TreeRowScope {
  readonly id: string;
  readonly level: number;
  readonly branch: boolean;
  readonly expanded: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly checked: TreeCheck;
  readonly labelId: string;
  readonly row: () => HTMLElement | null;
  readonly setLabelled: (labelled: boolean) => void;
}

const TreeRowItemContext = createContext<TreeRowScope | null>(null);

export interface TreeGroupProps extends ComponentPropsWithoutRef<"ul"> {
  /** Whether the group stays in the page, hidden, while collapsed. Overrides the tree's. */
  readonly keepMounted?: boolean | undefined;
  /** The group's list element. */
  readonly ref?: Ref<HTMLUListElement> | undefined;
}

export function TreeGroup({
  style,
  keepMounted,
  ref,
  ...props
}: TreeGroupProps): ReactNode {
  const item = useContext(TreeRowItemContext);
  const tree = useContext(TreeCompoundContext);
  const groupRef = useRef<HTMLUListElement | null>(null);
  const collapsed = item !== null && item.branch && !item.expanded;
  if (collapsed && !(keepMounted ?? tree?.keepMounted ?? false)) {
    return null;
  }
  const nextLevel = (item?.level ?? 1) + 1;
  const groupRefCallback: Ref<HTMLUListElement> = mergeRefs<HTMLUListElement>(groupRef, ref);
  return createElement(
    TreeLevelContext.Provider,
    { value: nextLevel },
    createElement("ul", {
      role: "group",
      "data-part": "group",
      "data-slot": "tree-group",
      ...(item?.expanded ? { "data-expanded": "" } : {}),
      ...(collapsed ? { hidden: true } : {}),
      ...props,
      ref: groupRefCallback,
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
  onClick,
  onFocus,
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
  const [labelled, setLabelled] = useState(() =>
    (Array.isArray(children) ? children : [children]).some((c) => isValidElement(c) && c.type === TreeItemLabel),
  );
  const isExpanded = hasChildren && Boolean(itemId && ctx?.shown.has(itemId));
  const mode = ctx?.mode ?? "single";
  const isSelected = Boolean(itemId && ctx?.selected.has(itemId));
  const isDisabled = Boolean(ctx?.disabled || itemDisabled);
  const isTabStop = Boolean(itemId && ctx?.tabStop === itemId);
  const isCurrent = Boolean(itemId && ctx?.current === itemId);
  const checked = itemId && ctx ? ctx.checks(itemId) : false;
  const position = itemId && ctx ? ctx.position(itemId) : undefined;
  const loading = Boolean(itemId && ctx?.loading.has(itemId));
  const labelId = `${ctx?.id ?? ""}-label-${idPart(itemId)}`;

  const row = useMemo<TreeRowScope>(
    () => ({
      id: itemId,
      level,
      branch: hasChildren,
      expanded: isExpanded,
      selected: isSelected,
      disabled: isDisabled,
      checked,
      labelId,
      row: () => rowRef.current,
      setLabelled,
    }),
    [itemId, level, hasChildren, isExpanded, isSelected, isDisabled, checked, labelId, rowRef],
  );

  return createElement(
    TreeRowItemContext.Provider,
    { value: row },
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
        ...(labelled ? { "aria-labelledby": labelId } : {}),
        ...(position ? { "aria-posinset": position.index, "aria-setsize": position.size } : {}),
        ...(hasChildren ? { "data-branch": "", "aria-expanded": isExpanded ? "true" : "false" } : {}),
        ...(mode === "none" ? {} : { "aria-selected": isSelected ? "true" : "false" }),
        ...(ctx?.checkable ? { "aria-checked": checked === "mixed" ? "mixed" : checked ? "true" : "false" } : {}),
        ...(isDisabled ? { "aria-disabled": "true", "data-disabled": "" } : {}),
        ...(isCurrent ? { "aria-current": "page" } : {}),
        ...(loading ? { "aria-busy": "true", "data-loading": "" } : {}),
        ...(hasChildren ? { "data-expanded": isExpanded ? "true" : "false" } : {}),
        ...(isSelected ? { "data-selected": "" } : {}),
        ...(isTabStop ? { "data-current": "" } : {}),
        ...(checked === true ? { "data-checked": "" } : checked === "mixed" ? { "data-indeterminate": "" } : {}),
        tabIndex: isTabStop ? 0 : -1,
        ...rest,
        onClick: (event: React.MouseEvent<HTMLLIElement>) => {
          onClick?.(event);
          const el = event.currentTarget;
          const own = (event.target as Element).closest('[role="treeitem"]') === el;
          if (!own || event.defaultPrevented || partPresses.has(event.nativeEvent) || !ctx || itemId === "") return;
          ctx.actions.press(itemId, el, event.nativeEvent);
        },
        onFocus: (event: React.FocusEvent<HTMLLIElement>) => {
          onFocus?.(event);
          if (event.target === event.currentTarget && itemId !== "") ctx?.actions.focused(itemId);
        },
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
  onClick,
  ...props
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?: ReactNode | ((state: TreeIndicatorState) => ReactNode);
}): ReactNode {
  const item = useContext(TreeRowItemContext);
  const tree = useContext(TreeCompoundContext);
  const state: TreeIndicatorState = {
    expanded: Boolean(item?.branch && item.expanded),
    disabled: Boolean(item?.disabled),
    loading: Boolean(item?.id && tree?.loading.has(item.id)),
    failed: Boolean(item?.id && tree?.failed.has(item.id)),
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
      ...(state.loading ? { "data-loading": "" } : {}),
      ...(state.failed ? { "data-failed": "" } : {}),
      ...props,
      onClick: (event: React.MouseEvent<HTMLSpanElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || !item?.branch || !tree || !item.id) return;
        tree.actions.pressIndicator(item.id, item.row(), event.nativeEvent);
      },
    },
    content,
  );
}

/** The row's checkbox. Hidden from screen readers, which hear the row's `aria-checked`. */
export function TreeItemCheckbox({ onClick, ...props }: ComponentPropsWithoutRef<"span">): ReactNode {
  const tree = useContext(TreeCompoundContext);
  const item = useContext(TreeRowItemContext);
  const checked = item?.checked ?? false;
  return createElement("span", {
    "data-slot": "tree-checkbox",
    "data-part": "checkbox",
    "aria-hidden": "true",
    ...(checked === true ? { "data-checked": "" } : checked === "mixed" ? { "data-indeterminate": "" } : {}),
    ...(item?.disabled ? { "data-disabled": "" } : {}),
    ...props,
    onClick: (event: React.MouseEvent<HTMLSpanElement>) => {
      onClick?.(event);
      if (event.defaultPrevented || !tree || !item?.id) return;
      tree.actions.pressCheckbox(item.id, item.row(), event.nativeEvent);
    },
  });
}

/** The row's text, which names it. Render it as a link to make the row one. */
export function TreeItemLabel({
  children,
  render,
  ref,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly ref?: Ref<HTMLElement> | undefined;
  readonly render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>> | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly pending: boolean; readonly selected: boolean; readonly expanded: boolean }) => ReactNode);
}): ReactNode {
  const ctx = useContext(TreeCompoundContext);
  const item = useContext(TreeRowItemContext);
  const selected = item?.selected ?? false;
  const expanded = item?.expanded ?? false;
  const branch = item?.branch ?? false;
  const disabled = item?.disabled ?? false;
  const current = Boolean(item && ctx?.tabStop === item.id);
  const pending = Boolean(item?.id && ctx?.loading.has(item.id));
  const state = { pending, selected, expanded };
  const setLabelled = item?.setLabelled;
  useIsomorphicLayoutEffect(() => {
    setLabelled?.(true);
    return () => setLabelled?.(false);
  }, [setLabelled]);
  // A link inside a row leaves the tab order to the row.
  const own = useRef<HTMLElement | null>(null);
  useIsomorphicLayoutEffect(() => {
    const el = own.current;
    if (el?.matches("a[href]") && !el.hasAttribute("tabindex")) el.tabIndex = -1;
  });
  const mergedRef = useMemo(() => (ref ? mergeRefs(own, ref) : own), [ref]);
  const resolvedChildren = typeof children === "function" ? children(state) : children;
  return renderElement(
    "span",
    {
      "data-slot": "tree-label",
      "data-part": "label",
      ...(item ? { id: item.labelId } : {}),
      ...(branch ? { "data-branch": "" } : {}),
      ...(selected ? { "data-selected": "" } : {}),
      ...(branch && expanded ? { "data-expanded": "" } : {}),
      ...(current ? { "data-current": "" } : {}),
      ...(disabled ? { "data-disabled": "" } : {}),
      ...rest,
      ref: mergedRef,
      children: resolvedChildren,
    },
    render,
    state,
  );
}

/**
 * Renders tree data with the compound parts. A data tree renders the visible
 * rows itself; this is for a host that wants a custom layout over the same
 * `TreeItemData`.
 */
export function TreeItems({ items }: { readonly items: readonly TreeItemData[] }): ReactNode {
  const ctx = useContext(TreeCompoundContext);
  return createElement(
    Fragment,
    null,
    items.map((item) => {
      const value = item.value ?? item.id ?? item.label;
      return createElement(
        TreeItem,
        {
          key: value,
          value,
          ...(item.children === undefined ? {} : { branch: true }),
          ...(item.disabled === undefined ? {} : { disabled: item.disabled }),
        },
        ctx?.checkable === true ? createElement(TreeItemCheckbox) : null,
        createElement(
          TreeItemLabel,
          item.href === undefined
            ? {}
            : { render: createElement("a", { href: item.href }), children: item.label },
          item.href === undefined ? item.label : undefined,
        ),
        item.children === undefined
          ? null
          : createElement(
              TreeGroup,
              null,
              createElement(TreeItems, { items: item.children }),
            ),
      );
    }),
  );
}

export { toggleTreeChecked, treeCheckedStates } from "./tree-helpers";

// The compatibility names for this entry.
export * from "./compat/tree";
