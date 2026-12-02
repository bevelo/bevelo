import { createContext, createElement, type ReactNode } from "react";

export const MenuCustomIconContext = createContext<ReadonlyMap<string, ReactNode> | null>(null);

export function MenuCustomIconProvider(props: {
  readonly icons: ReadonlyMap<string, ReactNode>;
  readonly children: ReactNode;
}): ReactNode {
  return createElement(MenuCustomIconContext.Provider, { value: props.icons }, props.children);
}
