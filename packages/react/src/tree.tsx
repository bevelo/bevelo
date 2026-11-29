/**
 * @stable
 */
import { createElement, Fragment, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { TreeItem } from "@ui-kit/core";
import { treePrimitive } from "@ui-kit/core/primitives/tree";
import type {
  PrimitiveTreeApi,
  PrimitiveTreeOptions,
  PrimitiveTreeState,
} from "@ui-kit/core/primitives/tree";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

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
  items?: readonly TreeItem[];
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded?: readonly string[];
  /** What is expanded when the host does not control it. */
  defaultExpanded?: readonly string[];
  /** The host's selected id; reported on, never changed here. */
  selected?: string;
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
const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_IDS: readonly string[] = [];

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
    {
      children: createElement(Fragment, null, indicator, label),
      // Runs after the primitive's own click: the primitive has moved the cursor
      // when the press belonged to an enabled row, and this focuses the element
      // the event came from. A disabled row never receives the cursor, so it is
      // never focused by a press.
      onClick: (event: {
        readonly currentTarget: EventTarget & HTMLElement;
      }) => {
        if (props.handle.instance.get().focused !== props.id) return;
        event.currentTarget.focus();
      },
    },
    undefined,
    address,
  );
}

export function Tree(props: TreeProps): ReactElement {
  const {
    items = EMPTY_ITEMS,
    expanded,
    defaultExpanded = EMPTY_IDS,
    selected,
    disabled = false,
    label = "",
    indent = 16,
    onChange,
    onExpandedChange,
    onSelect,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(treePrimitive, {
    items,
    ...(expanded === undefined ? {} : { expanded }),
    defaultExpanded,
    ...(selected === undefined ? {} : { selected }),
    disabled,
    label,
    indent,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onExpandedChange === undefined ? {} : { onExpandedChange }),
    ...(onSelect === undefined ? {} : { onSelect }),
  });

  const root = useRef<HTMLUListElement | null>(null);
  const mergedRef = (node: HTMLUListElement | null): void => {
    root.current = node;
    if (typeof hostRef === "function") {
      hostRef(node);
    } else if (hostRef !== null && hostRef !== undefined) {
      (hostRef as { current: HTMLUListElement | null }).current = node;
    }
  };

  // The primitive moved the cursor; focus its row. Found by data attribute
  // because React may not have re-rendered the rows' tabindex yet.
  const focusMovingRow = (event: { readonly nativeEvent: Event }): void => {
    if (!event.nativeEvent.defaultPrevented) return;
    const id = handle.instance.get().focused;
    if (id === undefined) return;
    const node = root.current;
    if (node === null) return;
    for (const candidate of node.querySelectorAll<HTMLElement>("[data-id]")) {
      if (candidate.getAttribute("data-id") === id) {
        candidate.focus();
        return;
      }
    }
  };

  // The rows are the primitive's visible run, not the host's roots: a tree
  // renders the expanded part of the data, flat, with levels.
  const rowIds = handle.api.visibleIds();
  const rows = rowIds.map((id, index) =>
    createElement(TreeRowView, {
      key: id,
      handle: handle as unknown as Handle,
      index,
      id,
    }),
  );

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref: mergedRef,
      onKeyDown: focusMovingRow,
      children: rows,
    },
    render as never,
  ) as ReactElement;
}

Tree.displayName = "tree";

export { TreeIndicator, TreeLabel } from "./tree-parts";
export type { TreeRootProps } from "./tree-parts";
