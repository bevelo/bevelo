// The Solid adapter for the tree primitive.
//
// The primitive owns the expansion set (the controlled value and the uncontrolled
// copy, the `defaultExpanded`/item-flag seed), the roving cursor and the WAI-ARIA
// treeview keyboard; Solid owns every element. This is the same split React's
// ../react/src/tree.tsx documents in full.
//
// The rows are the primitive's visible run, not the host's roots: a tree renders
// the expanded part of the data, flat, with levels. `visibleIds` reads no signal
// itself, so the revision is read first; the row list is then rebuilt only when
// the ids (or the host's data) change, so a focus move updates attributes in
// place instead of rebuilding the nodes. Each row's element tree is built once at
// setup for the same reason: the adapter reads a part's props more than once per
// render, and re-creating JSX on each read would insert a second copy.
//
// Markup is the view-based component's: `ul[role=tree][data-slot=tree]`, one
// `li[role=treeitem]` per visible row with aria-level/aria-expanded/aria-selected,
// the branch's `span[data-part=indicator]` (▸) and the `span[data-part=label]`.
//
// What stays here is the DOM the kernel cannot have (plan W1-11): after a key the
// wrapper focuses the row whose `data-id` is the new cursor, and a row press
// focuses its own element once the primitive has decided the press was the row's.
//
// @stable — follows semver.

import { For, createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { TreeItem } from "@ui-kit/core";
import { treePrimitive } from "@ui-kit/core/primitives/tree";
import type {
  PrimitiveTreeApi,
  PrimitiveTreeOptions,
  PrimitiveTreeState,
} from "@ui-kit/core/primitives/tree";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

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
  "expanded",
  "defaultExpanded",
  "selected",
  "disabled",
  "label",
  "indent",
  "onChange",
  "onExpandedChange",
  "onSelect",
  "render",
  "ref",
] as const;

// One identity per empty list: a fresh `[]` on every read would look like a
// changed option to the kernel's `update` and renotify without end.
const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_IDS: readonly string[] = [];

const INDICATOR = "\u25B8";

/** One visible row: the twisty (a branch only) and the label span. */
function TreeRowView(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly id: string;
}): JSX.Element {
  const address = { index: props.index };
  const indicator = usePart(
    props.handle as never,
    "indicator",
    () => ({ children: INDICATOR }),
    undefined,
    address,
  );
  // The label is data, not state: the primitive's row part carries it, and the
  // row list is rebuilt when the host's items change.
  const rowState = props.handle.part("row", address)?.state as
    | { readonly label?: string }
    | undefined;
  const label = usePart(
    props.handle as never,
    "label",
    () => ({ children: rowState?.label ?? "" }),
    undefined,
    address,
  );
  const content = (
    <>
      {indicator}
      {label}
    </>
  );
  return usePart(
    props.handle as never,
    "row",
    () => ({
      children: content,
      // Runs after the primitive's own click: it has moved the cursor when the
      // press belonged to an enabled row, and this focuses the element the
      // event came from.
      onClick: (event: MouseEvent) => {
        if (props.handle.instance.get().focused !== props.id) return;
        (event.currentTarget as HTMLElement | null)?.focus();
      },
    }),
    undefined,
    address,
  );
}

export function Tree(props: TreeProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const options = () => ({
    items: local.items ?? EMPTY_ITEMS,
    ...(local.expanded === undefined ? {} : { expanded: local.expanded }),
    defaultExpanded: local.defaultExpanded ?? EMPTY_IDS,
    ...(local.selected === undefined ? {} : { selected: local.selected }),
    disabled: local.disabled === true,
    label: local.label ?? "",
    indent: local.indent ?? 16,
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onExpandedChange === undefined
      ? {}
      : { onExpandedChange: local.onExpandedChange }),
    ...(local.onSelect === undefined ? {} : { onSelect: local.onSelect }),
  });

  const handle = usePrimitive(treePrimitive, options);

  let root: HTMLUListElement | undefined;

  // The primitive moved the cursor; focus its row. Found by data attribute
  // because Solid has not necessarily re-rendered the row's tabindex yet.
  const focusMovingRow = (event: KeyboardEvent): void => {
    if (!event.defaultPrevented) return;
    const id = handle.instance.get().focused;
    if (id === undefined || root === undefined) return;
    for (const candidate of root.querySelectorAll<HTMLElement>("[data-id]")) {
      if (candidate.getAttribute("data-id") === id) {
        candidate.focus();
        return;
      }
    }
  };

  const rowIds = createMemo(() => {
    handle.revision();
    return handle.api.visibleIds();
  });

  const rows = (): JSX.Element => (
    <For each={rowIds()}>
      {(id, index) => (
        <TreeRowView handle={handle as unknown as Handle} index={index()} id={id} />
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
          root = node ?? undefined;
          if (typeof hostRef === "function") {
            hostRef(node);
          } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
            hostRef.current = node;
          }
        },
        onKeyDown: focusMovingRow,
        children: rows(),
      };
    },
    local.render,
  );
}

export { TreeIndicator, TreeLabel } from "./tree-parts";
export type { TreeRootProps } from "./tree-parts";
