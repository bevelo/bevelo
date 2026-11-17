/**
 * @stable
 */
import { virtualList } from "@ui-kit/core";
import type { Child } from "@ui-kit/core";
import type { ReactNode } from "react";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { toChildren } from "./children";

/**
 * The virtual list, with JSX rows.
 *
 * `renderRow` is a component prop (a function of the data index), so the adapter
 * cannot infer that it returns content; the conversion is declared here. Rows are
 * still keyed by index in the described tree, so a window that moves by one keeps
 * the nodes it still shows.
 */
export const VirtualList = createReactComponent(virtualList, {
  renderProps: {
    renderRow: (render) =>
      typeof render === "function"
        ? (index: number) =>
            toChildren((render as (index: number) => ReactNode | readonly Child[])(index))
        : undefined,
  },
});

/** Props for `VirtualList`, with `renderRow` returning React content. */
export type VirtualListProps = PropsOfComponent<typeof VirtualList>;

export { VirtualListRoot, VirtualListSpacer } from "./virtual-list-parts";
export type { VirtualListRootProps } from "./virtual-list-parts";
