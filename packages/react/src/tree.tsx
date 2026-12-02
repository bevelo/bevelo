/**
 * @stable
 */
import { createContext, createElement, Fragment, isValidElement, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, KeyboardEvent, ReactElement, ReactNode, Ref } from "react";
import type { TreeItem as TreeItemCore } from "@bevelo/core";
import { treePrimitive } from "@bevelo/core/primitives/tree";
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
import { nodeText } from "./compound/_helpers";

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
// What stays here is the DOM the kernel cannot have (plan W1-11): after a key the
// primitive has moved the cursor, and this wrapper focuses the row whose
// `data-id` is the new cursor. A row press focuses the row element once the
// primitive has decided the press was the row's.
//
// Markup is the view-based component's own: `ul[role=tree][data-slot=tree]`, one
// `li[role=treeitem]` per visible row with aria-level/aria-expanded/aria-selected,
// the branch's `span[data-part=indicator]` (▸) and the `span[data-part=label]`.
// `onChange` and the older `onExpandedChange` are folded by the kernel.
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
  /** Alias for `selected`. */
  value?: string | readonly string[];
  /** Starting selected id(s) for uncontrolled compound trees. */
  defaultValue?: string | readonly string[];
  /** Selection mode (`"single"`, `"multiple"`, or `"none"`). */
  mode?: "single" | "multiple" | "none" | string;
  /** Whether items show checkboxes. */
  checkable?: boolean;
  /** Checkbox propagation strategy. */
  checkStrategy?: string;
  /** Active/current item identifier (for link trees). */
  current?: string;
  /** Keep disabled rows in the focus order. */
  focusableWhenDisabled?: boolean;
  /** Reveal collapsed items during find-in-page. */
  hiddenUntilFound?: boolean;
  /** Whether pressing a branch label toggles expansion. */
  expandOnPress?: boolean;
  /** Selection activation strategy. */
  activation?: string;
  /** Async child loader invoked when a branch expands. */
  loadChildren?: (value: string, details: { readonly signal: AbortSignal }) => Promise<void> | void;
  /** Accessible announcement formatter. */
  announcement?: (details: {
    readonly type: "expanded" | "collapsed" | "loading" | "load-failed";
    readonly label: string;
  }) => string;
  /** Invoked when an item action runs. */
  onAction?: (value: string, details: { readonly event?: Event | undefined }) => void;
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
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onExpandedChange?: (ids: string[]) => void;
  /** Reports a chosen row. The host owns the selection that follows. */
  onSelect?: (id: string) => void;
  /** Alias for `onSelect`. */
  onValueChange?: { bivarianceHack(value: any): void }["bivarianceHack"];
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

/** One visible row: the twisty (a branch only) and the label span. */
function TreeRowView(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly id: string;
}): ReactNode {
  const address = { index: props.index };
  const indicator = usePart(
    props.handle as never,
    "indicator",
    { children: INDICATOR },
    undefined,
    address,
  );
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
    { children: createElement(Fragment, null, indicator, label) },
    undefined,
    address,
  );
}

function extractTreeItems(node: ReactNode): TreeItemCore[] {
  const out: TreeItemCore[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) {
      for (const c of n) walk(c as ReactNode);
      return;
    }
    if (!isValidElement(n)) return;
    const el = n as ReactElement<Record<string, unknown>>;
    if (el.type === Fragment) {
      walk(el.props["children"] as ReactNode);
      return;
    }
    if (el.type === TreeItem) {
      const id =
        typeof el.props["id"] === "string"
          ? el.props["id"]
          : typeof el.props["value"] === "string"
            ? el.props["value"]
            : `node-${out.length}`;
      const labelEl = Array.isArray(el.props["children"])
        ? el.props["children"].find((c) => isValidElement(c) && c.type === TreeItemLabel)
        : undefined;
      const groupEl = Array.isArray(el.props["children"])
        ? el.props["children"].find((c) => isValidElement(c) && c.type === TreeGroup)
        : undefined;
      const label = isValidElement(labelEl)
        ? nodeText((labelEl.props as { children?: ReactNode }).children)
        : nodeText(el.props["children"] as ReactNode);
      const nested = isValidElement(groupEl)
        ? extractTreeItems((groupEl.props as { children?: ReactNode }).children)
        : [];
      out.push({
        id,
        label: label || id,
        ...(el.props["disabled"] === true ? { disabled: true } : {}),
        ...(nested.length > 0 ? { children: nested } : {}),
      });
    }
  };
  walk(node);
  return out;
}

export function Tree(props: TreeProps): ReactElement {
  const {
    items: itemsProp,
    paths,
    children,
    expanded,
    defaultExpanded = EMPTY_IDS,
    selected,
    value,
    defaultValue,
    mode = "single",
    checkable: _checkable,
    checkStrategy: _checkStrategy,
    current: _current,
    focusableWhenDisabled: _focusableWhenDisabled,
    hiddenUntilFound: _hiddenUntilFound,
    expandOnPress: _expandOnPress,
    activation: _activation,
    loadChildren,
    announcement: _announcement,
    onAction,
    checked: checkedProp,
    defaultChecked = EMPTY_IDS,
    onCheckedChange,
    disabled = false,
    label = "",
    indent = 16,
    onChange,
    onExpandedChange,
    onSelect,
    onValueChange,
    controller,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const [uncontrolledExpanded, setUncontrolledExpanded] = useState<readonly string[]>(defaultExpanded);
  const [uncontrolledSelected, setUncontrolledSelected] = useState<string | readonly string[] | undefined>(defaultValue);
  const [uncontrolledChecked, setUncontrolledChecked] = useState<readonly string[]>(defaultChecked);
  const [loadingIds, setLoadingIds] = useState<readonly string[]>(EMPTY_IDS);
  const [failedIds, setFailedIds] = useState<readonly string[]>(EMPTY_IDS);

  const currentExpanded = expanded ?? uncontrolledExpanded;
  const expandedSet = useMemo(() => new Set(currentExpanded), [currentExpanded]);
  const currentSelected = selected ?? value ?? uncontrolledSelected;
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

  const toggleExpanded = useCallback(
    (id: string): void => {
      if (disabled) return;
      const opening = !expandedSet.has(id);
      if (opening && loadChildren) {
        setLoadingIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        setFailedIds((prev) => prev.filter((x) => x !== id));
        const ac = new AbortController();
        void Promise.resolve(loadChildren(id, { signal: ac.signal }))
          .then(() => {
            setLoadingIds((prev) => prev.filter((x) => x !== id));
          })
          .catch(() => {
            setLoadingIds((prev) => prev.filter((x) => x !== id));
            setFailedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
          });
      }
      const next = expandedSet.has(id)
        ? currentExpanded.filter((entry) => entry !== id)
        : [...currentExpanded, id];
      if (expanded === undefined) setUncontrolledExpanded(next);
      onChange?.(next);
      onExpandedChange?.(next);
    },
    [disabled, expandedSet, currentExpanded, expanded, loadChildren, onChange, onExpandedChange],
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
        if (selected === undefined && value === undefined) {
          setUncontrolledSelected(next);
        }
        onValueChange?.(next);
        return;
      }
      if (selected === undefined && value === undefined) {
        setUncontrolledSelected(id);
      }
      onSelect?.(id);
      onValueChange?.(id);
      onAction?.(id, { event });
    },
    [disabled, mode, selectedSet, selected, value, onSelect, onValueChange, onAction],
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

  const items = useMemo((): TreeItemCore[] => {
    const src =
      itemsProp !== undefined
        ? (itemsProp as readonly TreeItemData[])
        : paths !== undefined
          ? treeFromPaths(paths)
          : undefined;
    if (src !== undefined) {
      const convert = (list: readonly TreeItemData[]): TreeItemCore[] =>
        list.map((it) => ({
          ...(it as unknown as Record<string, unknown>),
          id: it.id ?? it.value ?? it.label,
          label: it.label,
          ...(it.disabled ? { disabled: true } : {}),
          ...(it.expanded !== undefined ? { expanded: it.expanded } : {}),
          ...(it.children ? { children: convert(it.children) } : {}),
        })) as TreeItemCore[];
      return convert(src);
    }
    return children !== undefined ? extractTreeItems(children) : (EMPTY_ITEMS as TreeItemCore[]);
  }, [itemsProp, paths, children]);

  const rawControlledSelected = selected ?? value;
  const controlledSelected = Array.isArray(rawControlledSelected)
    ? rawControlledSelected[0]
    : (rawControlledSelected as string | undefined);
  const handle = usePrimitive(treePrimitive, {
    items,
    ...(expanded === undefined ? {} : { expanded }),
    defaultExpanded,
    ...(controlledSelected === undefined ? {} : { selected: controlledSelected }),
    disabled,
    label,
    indent,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onExpandedChange === undefined ? {} : { onExpandedChange }),
    ...(onSelect === undefined ? {} : { onSelect }),
  });

  const treeControllerApi = useMemo<TreeApi>(() => {
    const collectBranches = (list: readonly TreeItemCore[], out: string[] = []): string[] => {
      for (const item of list) {
        if (item.children && item.children.length > 0) {
          out.push(item.id);
          collectBranches(item.children, out);
        }
      }
      return out;
    };
    const findAncestors = (list: readonly TreeItemCore[], target: string, trail: string[] = []): string[] | null => {
      for (const item of list) {
        if (item.id === target) return trail;
        if (item.children) {
          const found = findAncestors(item.children, target, [...trail, item.id]);
          if (found) return found;
        }
      }
      return null;
    };
    return {
      ...handle.api,
      expandAll: () => {
        const all = collectBranches(items);
        if (expanded === undefined) setUncontrolledExpanded(all);
        onChange?.(all);
        onExpandedChange?.(all);
      },
      collapseAll: () => {
        const next: string[] = [];
        if (expanded === undefined) setUncontrolledExpanded(next);
        onChange?.(next);
        onExpandedChange?.(next);
      },
      setValue: (next) => {
        if (selected === undefined && value === undefined) {
          setUncontrolledSelected(next === null ? undefined : next);
        }
        onValueChange?.(next);
        if (typeof next === "string") onSelect?.(next);
      },
      reveal: (targetId: string) => {
        const ancestors = findAncestors(items, targetId) ?? [];
        if (ancestors.length > 0) {
          const next = Array.from(new Set([...currentExpanded, ...ancestors]));
          if (expanded === undefined) setUncontrolledExpanded(next);
          onChange?.(next);
          onExpandedChange?.(next);
        }
        setFocusedId(targetId);
      },
    };
  }, [handle.api, items, expanded, selected, value, currentExpanded, onChange, onExpandedChange, onSelect, onValueChange]);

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
      expandedSet,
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
  const rows = rowIds.map((id, index) =>
    createElement(TreeRowView, {
      key: id,
      handle: handle as unknown as Handle,
      index,
      id,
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
        ref: hostRef,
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
  const itemId = id ?? value ?? "";
  const hasChildren = branch ?? hasTreeGroupChild(children);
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

export { TreeIndicator, TreeLabel } from "./tree-parts";
export type { TreeRootProps } from "./tree-parts";
