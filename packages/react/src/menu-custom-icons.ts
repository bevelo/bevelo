// The React icons a compound `Menu` collects from its items, keyed by item id
// and handed to the menu surface through context.
//
// Internal: not exported from any public subpath.

import { createContext, createElement, type ReactNode } from "react";

export const MenuCustomIconContext = createContext<ReadonlyMap<string, ReactNode> | null>(null);

export function MenuCustomIconProvider(props: {
  readonly icons: ReadonlyMap<string, ReactNode>;
  readonly children: ReactNode;
}): ReactNode {
  return createElement(MenuCustomIconContext.Provider, { value: props.icons }, props.children);
}
