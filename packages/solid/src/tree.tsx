// The Solid adapter for the tree primitive.
//
// The primitive owns the visible run, the roving cursor and the WAI-ARIA
// treeview keyboard; Solid owns every element, the expanded, selected and
// checked lists the host leaves uncontrolled, and the async child loads. The
// adapter always hands the primitive an `expanded` list, its own copy while
// the host does not control it, so the controller (`expandAll`,
// `collapseAll`, `reveal`) can rewrite expansion without replaying presses.
//
// The rows are the primitive's visible run, not the host's roots: a tree renders
// the expanded part of the data, flat, with levels. `visibleIds` reads no signal
// itself, so the revision is read first; the row list is then rebuilt only when
// the ids (or the host's data) change, so a focus move updates attributes in
// place instead of rebuilding the nodes. Each row's element tree is built once at
// setup for the same reason: the adapter reads a part's props more than once per
// render, and re-creating JSX on each read would insert a second copy.
//
// The markup: `ul[role=tree][data-slot=tree]`, one
// `li[role=treeitem]` per visible row with aria-level/aria-expanded/aria-selected,
// the branch's `span[data-part=indicator]` (▸), the row's
// `input[data-part=checkbox]` when `checkboxes` is set, and the
// `span[data-part=label]`.
//
// What stays here is the DOM the kernel cannot have: after a key the
// wrapper focuses the row whose `data-id` is the new cursor, and a row press
// focuses its own element once the primitive has decided the press was the row's.
//
// @stable — follows semver.

import { For, createMemo, createSignal, onCleanup, splitProps } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import {
  toggleTreeId,
  treeAncestorIds,
  treeBranchIds,
  treeFromPaths,
  treeOpenedIds,
  treeSelectionIds,
  treeSelectStep,
} from "@bevelo/core";
import type { TreeItem, TreeSelectionMode } from "@bevelo/core";
import { initialTreeExpanded, treePrimitive } from "@bevelo/core/primitives/tree";
import type {
  PrimitiveTreeApi,
  PrimitiveTreeOptions,
  PrimitiveTreeState,
} from "@bevelo/core/primitives/tree";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** The root's part state, as a render function sees it. */
export interface TreePartState {
  readonly disabled: boolean;
  readonly label: string;
  readonly selected: string | undefined;
  readonly expanded: string[];
}

/** One row's state, as the `renderIndicator` and `renderLabel` functions see it. */
export interface TreeRowRenderState {
  readonly id: string;
  readonly label: string;
  readonly level: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly disabled: boolean;
  readonly selected: boolean;
  readonly checked: boolean;
  /** `loadChildren` is running for this branch. */
  readonly loading: boolean;
  /** The last `loadChildren` for this branch rejected. */
  readonly failed: boolean;
}

/** What `onAction` reports beside the row's id. */
export interface TreeActionDetails {
  readonly event?: Event | undefined;
}

/** The controller's api: the primitive's, plus whole-tree expansion, selection and reveal. */
export type TreeApi = PrimitiveTreeApi & {
  expandAll(): void;
  collapseAll(): void;
  setValue(value: string | readonly string[] | null): void;
  reveal(id: string): void;
};

type Handle = HeadlessHandle<PrimitiveTreeOptions, PrimitiveTreeState, PrimitiveTreeApi>;

export type TreeProps = {
  /** The data set. The component renders the visible part of it. */
  items?: readonly TreeItem[];
  /** Slash-separated paths turned into the tree when `items` is left out. */
  paths?: readonly string[];
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded?: readonly string[];
  /** What is expanded when the host does not control it. */
  defaultExpanded?: readonly string[];
  /** The host's selection: an id, or a list in `mode="multiple"`. */
  selected?: string | readonly string[];
  /** The selection while the host does not control `selected`. */
  defaultValue?: string | readonly string[];
  /** How a row press changes the selection. */
  mode?: TreeSelectionMode;
  /** Loads a branch's children each time it opens; a rejection marks it failed. */
  loadChildren?: (id: string, details: { readonly signal: AbortSignal }) => Promise<void> | void;
  /** Reports a row's action: every press in `single` and `none` modes. */
  onAction?: (id: string, details: TreeActionDetails) => void;
  /** Renders a checkbox in every row. */
  checkboxes?: boolean;
  /** The host's checked ids. */
  checked?: readonly string[];
  /** The checked ids while the host does not control `checked`. */
  defaultChecked?: readonly string[];
  /** Reports the checked ids after a checkbox toggles. */
  onCheckedChange?: (ids: string[]) => void;
  /** Disables the whole tree: no tab stop, no keys, no reports. */
  disabled?: boolean;
  /** Accessible name of the tree. */
  label?: string;
  /** Indentation per level, in pixels. */
  indent?: number;
  /** Reports the next expanded ids; the host owns what follows. */
  onChange?: (ids: string[]) => void;
  /** Reports a chosen row. */
  onSelect?: (id: string) => void;
  /** Replaces a branch's ▸ glyph; receives the row's state. */
  renderIndicator?: (state: TreeRowRenderState) => JSX.Element;
  /** Replaces a row's label text; receives the row's state. */
  renderLabel?: (state: TreeRowRenderState) => JSX.Element;
  /** Receives the api once mounted: `createTreeController()`. */
  controller?: Controller<TreeApi>;
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<TreePartState>;
  /** The list element. */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OWNED = [
  "items",
  "paths",
  "expanded",
  "defaultExpanded",
  "selected",
  "defaultValue",
  "mode",
  "loadChildren",
  "onAction",
  "checkboxes",
  "checked",
  "defaultChecked",
  "onCheckedChange",
  "disabled",
  "label",
  "indent",
  "onChange",
  "onSelect",
  "renderIndicator",
  "renderLabel",
  "controller",
  "render",
  "ref",
] as const;

// One identity per empty list: a fresh `[]` on every read would look like a
// changed option to the kernel's `update` and renotify without end.
const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_IDS: readonly string[] = [];

const INDICATOR = "▸";

interface RowScope {
  readonly selected: Accessor<readonly string[]>;
  readonly checked: Accessor<readonly string[]>;
  readonly loading: Accessor<readonly string[]>;
  readonly failed: Accessor<readonly string[]>;
  readonly checkboxes: Accessor<boolean>;
  readonly toggleChecked: (id: string) => void;
  readonly renderIndicator: Accessor<((state: TreeRowRenderState) => JSX.Element) | undefined>;
  readonly renderLabel: Accessor<((state: TreeRowRenderState) => JSX.Element) | undefined>;
}

/** One visible row: the twisty (a branch only), the checkbox and the label span. */
function TreeRowView(props: {
  readonly handle: Handle;
  readonly index: Accessor<number>;
  readonly id: string;
  readonly scope: RowScope;
}): JSX.Element {
  // A getter, not a number: a row keeps its view while rows open above it,
  // so its address has to follow its current position in the run.
  const address = {
    get index(): number {
      return props.index();
    },
  };
  const scope = props.scope;
  const id = props.id;
  const rowState = (): TreeRowRenderState => {
    props.handle.revision();
    const state = (props.handle.part("row", address)?.state ?? {}) as Partial<TreeRowRenderState>;
    return {
      id,
      label: state.label ?? "",
      level: state.level ?? 1,
      hasChildren: state.hasChildren === true,
      expanded: state.expanded === true,
      disabled: state.disabled === true,
      selected: scope.selected().includes(id),
      checked: scope.checked().includes(id),
      loading: scope.loading().includes(id),
      failed: scope.failed().includes(id),
    };
  };
  // Memos, so every read of a part's props between changes gets the same nodes
  // and a change re-reads the props that carry them.
  const indicatorContent = createMemo((): JSX.Element => {
    const render = scope.renderIndicator();
    return render === undefined ? INDICATOR : render(rowState());
  });
  const indicator = usePart(
    props.handle as never,
    "indicator",
    () => ({
      "data-loading": scope.loading().includes(id) ? "" : undefined,
      "data-failed": scope.failed().includes(id) ? "" : undefined,
      children: indicatorContent(),
    }),
    undefined,
    address,
  );
  const labelContent = createMemo((): JSX.Element => {
    const render = scope.renderLabel();
    return render === undefined ? rowState().label : render(rowState());
  });
  const label = usePart(
    props.handle as never,
    "label",
    () => ({ children: labelContent() }),
    undefined,
    address,
  );
  const checkbox = (
    <>{scope.checkboxes() ? (
      <input
        type="checkbox"
        data-slot="tree-checkbox"
        data-part="checkbox"
        data-checked={rowState().checked ? "" : undefined}
        data-disabled={rowState().disabled ? "" : undefined}
        disabled={rowState().disabled}
        checked={rowState().checked}
        style={{ appearance: "none", margin: 0 }}
        on:click={(event) => event.stopPropagation()}
        on:change={(event) => {
          if (!rowState().disabled) scope.toggleChecked(id);
          // A controlled host that refuses the change keeps the box as it was.
          event.currentTarget.checked = rowState().checked;
        }}
      />
    ) : null}</>
  );
  const content = (
    <>
      {indicator}
      {checkbox}
      {label}
    </>
  );
  return usePart(
    props.handle as never,
    "row",
    () => {
      const selected = scope.selected().includes(id);
      return {
        "aria-selected": selected ? "true" : "false",
        "data-selected": selected ? "" : undefined,
        "aria-busy": scope.loading().includes(id) ? "true" : undefined,
        children: content,
      };
    },
    undefined,
    address,
  );
}

export function Tree(props: TreeProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const items = createMemo<readonly TreeItem[]>(() =>
    local.items ?? (local.paths === undefined ? EMPTY_ITEMS : treeFromPaths(local.paths)),
  );

  const [ownExpanded, setOwnExpanded] = createSignal<readonly string[]>(
    initialTreeExpanded(items(), local.defaultExpanded ?? EMPTY_IDS),
  );
  const expanded = (): readonly string[] => local.expanded ?? ownExpanded();
  const [ownSelected, setOwnSelected] = createSignal<readonly string[]>(treeSelectionIds(local.defaultValue));
  const selected = createMemo<readonly string[]>(() =>
    local.selected === undefined ? ownSelected() : treeSelectionIds(local.selected),
  );
  const [ownChecked, setOwnChecked] = createSignal<readonly string[]>(local.defaultChecked ?? EMPTY_IDS);
  const checked = (): readonly string[] => local.checked ?? ownChecked();
  const [loading, setLoading] = createSignal<readonly string[]>(EMPTY_IDS);
  const [failed, setFailed] = createSignal<readonly string[]>(EMPTY_IDS);

  const loads = new Set<AbortController>();
  onCleanup(() => {
    for (const controller of loads) controller.abort();
  });

  const load = (id: string): void => {
    const loader = local.loadChildren;
    if (loader === undefined) return;
    setLoading((list) => (list.includes(id) ? list : [...list, id]));
    setFailed((list) => list.filter((entry) => entry !== id));
    const controller = new AbortController();
    loads.add(controller);
    const settle = (ok: boolean): void => {
      loads.delete(controller);
      setLoading((list) => list.filter((entry) => entry !== id));
      if (!ok) setFailed((list) => (list.includes(id) ? list : [...list, id]));
    };
    new Promise<void>((resolve) => resolve(loader(id, { signal: controller.signal }))).then(
      () => settle(true),
      () => settle(false),
    );
  };

  const commitExpanded = (next: string[], loadOpened: boolean): void => {
    const previous = expanded();
    if (local.expanded === undefined) setOwnExpanded(next);
    local.onChange?.(next);
    if (loadOpened) for (const id of treeOpenedIds(previous, next)) load(id);
  };

  const commitSelected = (next: readonly string[]): void => {
    if (local.selected === undefined) setOwnSelected(next);
  };

  const press = (id: string): void => {
    const step = treeSelectStep(local.mode, selected(), id);
    if (step.selected !== undefined) commitSelected(step.selected);
    if (step.select) local.onSelect?.(id);
    if (step.action) local.onAction?.(id, { event: undefined });
  };

  const toggleChecked = (id: string): void => {
    const next = toggleTreeId(checked(), id);
    if (local.checked === undefined) setOwnChecked(next);
    local.onCheckedChange?.(next);
  };

  const options = () => ({
    items: items(),
    expanded: expanded(),
    ...(selected()[0] === undefined ? {} : { selected: selected()[0] }),
    disabled: local.disabled === true,
    label: local.label ?? "",
    indent: local.indent ?? 16,
    onChange: (next: string[]) => commitExpanded(next, true),
    onSelect: press,
  });

  const handle = usePrimitive(treePrimitive, options);

  const api: TreeApi = {
    ...(handle.api as PrimitiveTreeApi),
    expandAll: () => commitExpanded(treeBranchIds(items()), false),
    collapseAll: () => commitExpanded([], false),
    setValue: (next) => {
      commitSelected(treeSelectionIds(next));
      if (typeof next === "string") local.onSelect?.(next);
    },
    reveal: (id) => {
      const ancestors = treeAncestorIds(items(), id);
      if (ancestors.length > 0) commitExpanded([...new Set([...expanded(), ...ancestors])], false);
      handle.api.focus(id);
    },
  };
  useControllerAttach(local.controller, api);

  const scope: RowScope = {
    selected,
    checked,
    loading,
    failed,
    checkboxes: () => local.checkboxes === true,
    toggleChecked,
    renderIndicator: () => local.renderIndicator,
    renderLabel: () => local.renderLabel,
  };

  const rowIds = createMemo(() => {
    handle.revision();
    return handle.api.visibleIds();
  });

  const rows = (): JSX.Element => (
    <For each={rowIds()}>
      {(id, index) => (
        <TreeRowView handle={handle as unknown as Handle} index={index} id={id} scope={scope} />
      )}
    </For>
  );

  return usePart<TreePartState>(
    handle,
    "root",
    () => {
      const hostRef = local.ref as
        | ((node: HTMLUListElement | null) => void)
        | { current: HTMLUListElement | null }
        | null
        | undefined;
      return {
        ...element,
        ref: (node: HTMLUListElement | null) => {
          if (typeof hostRef === "function") {
            hostRef(node);
          } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
            hostRef.current = node;
          }
        },
        children: rows(),
      };
    },
    local.render,
  );
}

/** A controller for a `Tree`: its api, once the tree is mounted. */
export function createTreeController(): Controller<TreeApi> {
  return createController<TreeApi>();
}

export { TreeIndicatorPart, TreeLabelPart } from "./tree-parts";
export type { TreeRootPartProps } from "./tree-parts";
