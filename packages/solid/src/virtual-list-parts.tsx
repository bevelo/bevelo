// The composition surface for `VirtualList` on Solid, on the headless adapter.
//
// `VirtualListRoot` creates the instance and provides it; each part renders the
// primitive's own attributes onto the host's element through `createParts`. A host
// that wants the kit's whole element uses `VirtualList` from its wrapper.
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
import { For, createMemo } from "solid-js";
import type { JSX } from "solid-js";
import type { PrimitiveOptions } from "@ui-kit/core";
import { createParts, usePart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { createVirtualListBinding } from "./virtual-list-binding";

/** Props for the composition root: the whole component's props, plus children. */
export interface VirtualListRootProps {
  readonly [prop: string]: unknown;
  readonly children?: JSX.Element;
}

function useRootBinding(
  handle: HeadlessHandle<
    PrimitiveVirtualListOptions,
    PrimitiveVirtualListState,
    PrimitiveVirtualListApi
  >,
): unknown {
  return createVirtualListBinding(handle).ref;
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
export const VirtualListRoot = parts.Root;

type VirtualListHandle = HeadlessHandle<
  PrimitiveVirtualListOptions,
  PrimitiveVirtualListState,
  PrimitiveVirtualListApi
>;

function VirtualListRow(props: {
  readonly handle: VirtualListHandle;
  readonly index: number;
  readonly renderRow: (() => ((index: number) => JSX.Element) | undefined);
}): JSX.Element {
  return usePart(
    props.handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
    "row",
    () => ({ children: props.renderRow()?.(props.index) }),
    undefined,
    { index: props.index },
  );
}

export interface VirtualListRowsProps {
  /** Row content, by data index. */
  readonly renderRow?: (index: number) => JSX.Element;
}

/** The visible rows inside a composition root. */
export function VirtualListRows(props: VirtualListRowsProps): JSX.Element {
  const handle = parts.useHandle() as VirtualListHandle;
  const indexes = createMemo(() => {
    handle.revision();
    const state = handle.state();
    const start = Number(state["start"] ?? 0);
    const end = Number(state["end"] ?? 0);
    const count = Math.max(0, end - start);
    return Array.from({ length: count }, (_unused, offset) => start + offset);
  });
  return (
    <For each={indexes()}>
      {(index) => (
        <VirtualListRow
          handle={handle}
          index={index}
          renderRow={() => props.renderRow}
        />
      )}
    </For>
  );
}

/** The `spacer` part: the element that reserves the data set's height. */
export const VirtualListSpacer = parts.Spacer;
