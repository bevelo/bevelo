/**
 * @stable
 */
import { createElement, Fragment, useMemo } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { Child } from "@ui-kit/core";
import { virtualListPrimitive } from "@ui-kit/core/primitives/virtual-list";
import type { VirtualListAlign, VirtualListVisibleRange } from "@ui-kit/core/primitives/virtual-list";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { contentOf } from "./slot-content";
import { mergeRefs } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { useVirtualListBinding } from "./virtual-list-binding";

// The virtual list on the headless path.
//
// `virtualListPrimitive` owns which slice of the data exists: it reads the count,
// row height, overscan and plain viewport facts, and publishes one `row` part per
// data index. React owns every element and every DOM effect.
//
// Two seams stay in this file because they need a live node:
//
// - `observeViewport` turns scroll and resize into plain measurements, and the
//   layout effect below reports them after every commit, which is what makes a
//   prop change land before the next scroll;
// - `renderRow` is the host's content channel. Core has no children in a slot
//   (W1-14), so the row part is a placeholder and this wrapper fills it.
//
// The markup is the view-based component's, element for element: rows first as
// the list's own children, then the spacer, then the empty slot. A row that
// stays visible keeps its node — and therefore the host's content — across a
// scroll; a row that leaves the window is removed.

/**
 * Props for `VirtualList`.
 *
 * `renderRow` returns React content, or a `Child[]` description list (the form
 * the core component takes); both are accepted so a host can move the example
 * over without rewriting its rows.
 */
export type VirtualListProps = {
  /** Items in the data set, not items rendered: aria-setsize and the spacer use it. */
  count?: number;
  /** Height of one row, in pixels. */
  itemSize?: number;
  /** Extra rows rendered above and below the viewport. */
  overscan?: number;
  /** Height of the scroller, in pixels. */
  height?: number;
  /** Accessible name for the list. */
  label?: string;
  /** Row content, by data index. */
  renderRow?: (index: number) => ReactNode | readonly Child[];
  className?: string;
  style?: CSSProperties;
  /** Replace the scroller's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** The scroller element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`scrollToIndex`, `visibleRange`) while mounted. */
  controller?: Controller<VirtualListApi>;
  /** The root element's own channels. */
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The component API a controller exposes: DOM effects happen here, not in core. */
export type VirtualListApi = {
  /** Scrolls so `index` sits at the start, centre or end of the viewport. */
  scrollToIndex(index: number, align?: VirtualListAlign): void;
  /** The window on screen right now. */
  visibleRange(): VirtualListVisibleRange;
};

type VirtualListHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/**
 * One row.
 *
 * A component, not a loop of usePart calls: a hook cannot be called a variable
 * number of times from one component, and the window's size changes. The row's
 * key is its data index, so a window that moves by one keeps the nodes it still
 * shows.
 */
function VirtualListRow(props: {
  readonly handle: VirtualListHandle;
  readonly index: number;
  readonly renderRow: ((index: number) => ReactNode | readonly Child[]) | undefined;
}): ReactNode {
  const content =
    props.renderRow === undefined ? undefined : contentOf(props.renderRow(props.index));
  return usePart(
    props.handle,
    "row",
    { key: props.index, children: content },
    undefined,
    { index: props.index },
  );
}

export function VirtualList(props: VirtualListProps): ReactNode {
  const {
    count: _count,
    itemSize: _itemSize,
    overscan: _overscan,
    height: _height,
    label: _label,
    renderRow,
    render,
    ref: hostRef,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(virtualListPrimitive, {
    count: props.count ?? 0,
    itemSize: props.itemSize ?? 32,
    overscan: props.overscan ?? 3,
    height: props.height ?? 300,
    label: props.label ?? "",
  });
  const api = handle.api;
  const binding = useVirtualListBinding(handle);

  const componentApi = useMemo<VirtualListApi>(
    () => ({
      scrollToIndex: binding.scrollToIndex,
      visibleRange: () => api.visibleRange(),
    }),
    [api, binding.scrollToIndex],
  );
  useControllerAttach(controller, componentApi);

  const capture = hostRef;

  const state = handle.state;
  const start = Number(state["start"] ?? 0);
  const end = Number(state["end"] ?? 0);

  const rows: ReactNode[] = [];
  for (let index = start; index < end; index += 1) {
    rows.push(
      createElement(VirtualListRow, {
        key: "row:" + String(index),
        handle: handle as VirtualListHandle,
        index,
        renderRow,
      }),
    );
  }

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the window excludes renders null.
  const spacer = usePart(handle, "spacer");
  const empty = usePart(handle, "empty");

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref: mergeRefs(binding.ref, capture),
      children: createElement(Fragment, null, ...rows, spacer, empty),
    },
    render as never,
  ) as ReactNode;
}

VirtualList.displayName = "virtual-list";

/** A controller for a `VirtualList`: its api, once the list is mounted. */
export function createVirtualListController(): Controller<VirtualListApi> {
  return createController<VirtualListApi>();
}

export { VirtualListRoot, VirtualListRows, VirtualListSpacer } from "./virtual-list-parts";
export type { VirtualListRootProps, VirtualListRowsProps } from "./virtual-list-parts";
