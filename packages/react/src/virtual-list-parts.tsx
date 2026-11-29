// The composition surface for `VirtualList`, on the headless adapter.
//
// A root that creates the instance and publishes it, and the spacer part the
// component renders. A host that wants the kit's whole element uses `VirtualList`
// from its wrapper; this file is for the host that places the pieces itself.
//
// `VirtualListRows` is the collection half of composition: it reads the window
// from the instance and renders one row part per visible index. Row content is a
// prop of Rows, not a primitive option; the primitive only decides which rows
// exist and how they are positioned.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { virtualListPrimitive } from "@ui-kit/core/primitives/virtual-list";
import type {
  PrimitiveVirtualListApi,
  PrimitiveVirtualListOptions,
  PrimitiveVirtualListState,
} from "@ui-kit/core/primitives/virtual-list";
import type { ReactNode } from "react";
import type { PrimitiveOptions } from "@ui-kit/core";
import { createParts, usePart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { useVirtualListBinding } from "./virtual-list-binding";

/** Props for the composition root: the whole component's props, plus children. */
export interface VirtualListRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

function useRootBinding(
  handle: HeadlessHandle<
    PrimitiveVirtualListOptions,
    PrimitiveVirtualListState,
    PrimitiveVirtualListApi
  >,
): unknown {
  const binding = useVirtualListBinding(handle);
  return binding.ref;
}

const parts = createParts(virtualListPrimitive, {
  root: "div",
  spacer: "div",
}, {
  useRootBinding,
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const VirtualListRoot = Object.assign(parts.Root, {
  displayName: "VirtualListRoot",
}) as (props: VirtualListRootProps) => ReactNode;

type VirtualListHandle = HeadlessHandle<
  PrimitiveVirtualListOptions,
  PrimitiveVirtualListState,
  PrimitiveVirtualListApi
>;

function VirtualListRow(props: {
  readonly handle: VirtualListHandle;
  readonly index: number;
  readonly renderRow: ((index: number) => ReactNode) | undefined;
}): ReactNode {
  return usePart(
    props.handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
    "row",
    { children: props.renderRow?.(props.index) },
    undefined,
    { index: props.index },
  );
}

export interface VirtualListRowsProps {
  /** Row content, by data index. */
  readonly renderRow?: (index: number) => ReactNode;
}

/** The visible rows inside a composition root. */
export function VirtualListRows(props: VirtualListRowsProps): ReactNode {
  const handle = parts.useHandle() as VirtualListHandle;
  const state = handle.state;
  const start = Number(state["start"] ?? 0);
  const end = Number(state["end"] ?? 0);
  const rows: ReactNode[] = [];
  for (let index = start; index < end; index += 1) {
    rows.push(
      <VirtualListRow
        key={index}
        handle={handle}
        index={index}
        renderRow={props.renderRow}
      />,
    );
  }
  return rows;
}

/** The `spacer` part: the element that reserves the data set's height. */
export const VirtualListSpacer = parts.Spacer;
