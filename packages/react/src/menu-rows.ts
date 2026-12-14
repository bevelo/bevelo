// What a compound `Menu`'s parts give the rows and panels the menu surface
// renders, keyed by the id of the item each part became.
//
// Internal: not exported from any public subpath.

import { createContext } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { PartElementProps, RenderProp } from "./primitive";
import type { StateClassName } from "./state-class";

/** A menu item's state, as its `render` and `className` functions receive it. */
export interface MenuItemState {
  readonly kind: "item" | "checkbox" | "radio" | "submenu";
  readonly disabled: boolean;
  /** The checked state of a checkbox or radio item; undefined on the others. */
  readonly checked: boolean | undefined;
  /** Whether a submenu trigger's submenu is open. */
  readonly expanded: boolean;
  /** Whether the keyboard or the pointer is on the item. */
  readonly highlighted: boolean;
}

/** One part's contribution to the element rendered for it. */
export interface MenuRowHost {
  /** Attributes, listeners and the ref of the part. */
  readonly attrs?: Record<string, unknown> | undefined;
  readonly className?: StateClassName<MenuItemState>;
  readonly style?: CSSProperties | undefined;
  readonly render?: RenderProp<PartElementProps<MenuItemState>, MenuItemState> | undefined;
  /** The label, when it is more than text. */
  readonly content?: ReactNode;
  /** An icon that is a React component, which the item data cannot carry. */
  readonly icon?: ReactNode;
}

export interface MenuHosts {
  readonly rows: ReadonlyMap<string, MenuRowHost>;
  /** A submenu's panel, by the id of the row that opens it. */
  readonly panels: ReadonlyMap<string, MenuRowHost>;
}

export const MenuHostsContext = /* @__PURE__ */ createContext<MenuHosts | null>(null);
