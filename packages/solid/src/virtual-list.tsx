// The virtual list on Solid's headless path.
//
// `virtualListPrimitive` owns which slice of the data exists: it reads the count,
// row height, overscan and plain viewport facts, and publishes one `row` part per
// data index. Solid owns every element and every DOM effect.
//
// Two seams stay here because they need a live node: `observeViewport` turns
// scroll and resize into plain measurements, and an effect reports them after
// every state change — a prop change has to land before the next scroll. Solid
// does not call a ref with null on dispose, so the cleanup releases the binding
// explicitly.
//
// `renderRow` is the host's content channel: core has no children in a slot
// (W1-14), so the row part is a placeholder and this wrapper fills it.
//
// The markup is the view-based component's, element for element: rows first as
// the list's own children, then the spacer, then the empty slot.
//
// @stable — follows semver.

import { For, createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { Child } from "@ui-kit/core";
import { virtualListPrimitive } from "@ui-kit/core/primitives/virtual-list";
import type { VirtualListAlign, VirtualListVisibleRange } from "@ui-kit/core/primitives/virtual-list";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes } from "./headless-props";
import { createVirtualListBinding } from "./virtual-list-binding";

/**
 * Props for `VirtualList`.
 *
 * `renderRow` returns Solid content, or a `Child[]` description list (the form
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
  renderRow?: (index: number) => JSX.Element | readonly Child[];
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the scroller's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The scroller element. */
  ref?: HTMLElement | ((element: HTMLElement) => void);
  /** Receives the component's api (`scrollToIndex`, `visibleRange`) while mounted. */
  controller?: Controller<VirtualListApi>;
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

const OPTION_KEYS = [
  "count",
  "itemSize",
  "overscan",
  "height",
  "label",
  "renderRow",
  "render",
  "ref",
  "controller",
] as const;

/** One callback ref for several: functions are called, boxes are written. */
function chainRefs(refs: readonly unknown[]): (value: unknown) => void {
  return (value) => {
    for (const ref of refs) {
      if (ref === null || ref === undefined) {
        continue;
      }
      if (typeof ref === "function") {
        (ref as (node: unknown) => void)(value);
        continue;
      }
      if (typeof ref === "object") {
        (ref as { current?: unknown }).current = value;
      }
    }
  };
}

/** A row's content: a description list converted, anything else as it is. */
function rowContent(
  renderRow: ((index: number) => JSX.Element | readonly Child[]) | undefined,
  index: number,
): JSX.Element {
  if (renderRow === undefined) {
    return undefined;
  }
  const content = renderRow(index);
  return Array.isArray(content)
    ? descriptionNodes(content as readonly Child[])
    : (content as JSX.Element);
}

/**
 * One row.
 *
 * A component, not a loop of usePart calls: Solid creates the row's JSX once, so
 * the row has to be a component the `<For>` can create and dispose as the window
 * moves.
 */
function VirtualListRow(props: {
  readonly handle: VirtualListHandle;
  readonly index: number;
  readonly renderRow: ((index: number) => JSX.Element | readonly Child[]) | undefined;
}): JSX.Element {
  return usePart(
    props.handle,
    "row",
    () => ({ children: rowContent(props.renderRow, props.index) }),
    undefined,
    { index: props.index },
  );
}

export function VirtualList(props: VirtualListProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const handle = usePrimitive(virtualListPrimitive, () => ({
    count: local.count ?? 0,
    itemSize: local.itemSize ?? 32,
    overscan: local.overscan ?? 3,
    height: local.height ?? 300,
    label: local.label ?? "",
  }));
  const api = handle.api;
  const binding = createVirtualListBinding(handle);

  const componentApi: VirtualListApi = {
    scrollToIndex: binding.scrollToIndex,
    visibleRange: () => api.visibleRange(),
  };
  useControllerAttach(local.controller, componentApi);

  const rootRef = chainRefs([binding.ref, local.ref]);

  const indexes = createMemo(() => {
    handle.revision();
    const state = handle.state();
    const start = Number(state["start"] ?? 0);
    const end = Number(state["end"] ?? 0);
    const count = Math.max(0, end - start);
    return Array.from({ length: count }, (_unused, offset) => start + offset);
  });

  const spacer = usePart(handle, "spacer");
  const empty = usePart(handle, "empty");

  // Built once: each row follows the primitive through its own part, so the
  // element tree does not need rebuilding on every notify.
  const content = [
    <For each={indexes()}>
      {(index) => (
        <VirtualListRow
          handle={handle as VirtualListHandle}
          index={index}
          renderRow={local.renderRow}
        />
      )}
    </For>,
    spacer,
    empty,
  ];

  return usePart(
    handle,
    "root",
    () => ({ ...element, ref: rootRef, children: content }),
    local.render,
  );
}

/** A controller for a `VirtualList`: its api, once the list is mounted. */
export function createVirtualListController(): Controller<VirtualListApi> {
  return createController<VirtualListApi>();
}

export { VirtualListRoot, VirtualListRows, VirtualListSpacer } from "./virtual-list-parts";
export type { VirtualListRootProps, VirtualListRowsProps } from "./virtual-list-parts";
