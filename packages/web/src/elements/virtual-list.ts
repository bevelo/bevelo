// <bevelo-virtual-list> — strict custom element: renders only the rows in view
// out of `count`, inside a spacer sized for all of them. Set `renderRow` to a
// function from a row index to a description or a node; without one a row
// shows its index.
//
// @experimental — the distribution's shape may change in any minor release.

import { virtualListPrimitive } from "@bevelo/core/primitives/virtual-list";
import type { Child } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";

/** Builds one row's content from its index. */
export type VirtualListRowRenderer = (index: number) => Child | Node | readonly (Child | Node)[];

export const UiVirtualListElement = defineStrictElement(virtualListPrimitive, {
  tag: "bevelo-virtual-list",
  events: {},
  properties: ["renderRow"],
  compose: ({ part, instance, host }) => {
    const state = instance.get() as { start?: number; end?: number };
    const renderRow = (host as { renderRow?: VirtualListRowRenderer } | undefined)?.renderRow;
    const rows: Child[] = [];
    for (let index = state.start ?? 0; index < (state.end ?? 0); index += 1) {
      rows.push(part("row", renderRow === undefined ? [String(index)] : asChildren(renderRow(index)), { key: `row:${index}` }, { index }));
    }
    return [part("root", [...rows, part("spacer"), part("empty")])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-virtual-list": InstanceType<typeof UiVirtualListElement> & { renderRow: VirtualListRowRenderer | undefined };
  }
}
