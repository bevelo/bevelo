// What a composed `<Toolbar>` publishes to the controls inside it.
//
// A composed toolbar keeps its single tab stop in the DOM, not in a value or an
// index: the roving engine on the root reads the items in document order and
// writes their tabindex. So a control inside needs only three facts — which way
// the toolbar runs, whether it is off, and how to tell the engine the items
// changed — and a `ToolbarGroup` adds its own disabled flag on top.
//
// Two contexts rather than one object: the group's flag changes on its own
// lifetime, and a control outside every group must not re-render when a group
// is locked or unlocked.
//
// Internal: not exported from any public subpath.

import { createContext, useContext } from "react";

/** Which way a toolbar runs, which picks the arrow keys that move between items. */
export type ToolbarOrientation = "horizontal" | "vertical";

/** The facts the toolbar's root hands every control inside it. */
export interface ToolbarScope {
  readonly orientation: ToolbarOrientation;
  /** Whether the whole toolbar is off, so every item in it is disabled. */
  readonly disabled: boolean;
  /**
   * Re-reads the items and re-establishes the one tab stop. A control calls it
   * when it mounts, unmounts or changes whether the arrows may land on it.
   */
  readonly refresh: () => void;
}

export const ToolbarScopeContext = /* @__PURE__ */ createContext<ToolbarScope | null>(null);

/** Whether the `ToolbarGroup` a control sits in is disabled. Nested groups add up. */
export const ToolbarGroupDisabledContext = /* @__PURE__ */ createContext(false);

/** The attribute the toolbar's roving engine finds its items by. */
export const TOOLBAR_ITEM_ATTRIBUTE = "data-toolbar-item";

/** What a control inside a toolbar inherits, and nothing when it is not in one. */
export interface ToolbarMembership {
  readonly orientation: ToolbarOrientation;
  /** Whether the toolbar or the group around the control is off. */
  readonly disabled: boolean;
  readonly refresh: () => void;
}

/**
 * The toolbar a control sits in, or null outside one. A `Toggle` and a
 * `ToggleGroup` read it to hand their tab stop over to the toolbar and to
 * inherit a disabled group's flag.
 */
export function useToolbarMembership(): ToolbarMembership | null {
  const scope = useContext(ToolbarScopeContext);
  const groupDisabled = useContext(ToolbarGroupDisabledContext);
  if (scope === null) {
    return null;
  }
  return {
    orientation: scope.orientation,
    disabled: scope.disabled || groupDisabled,
    refresh: scope.refresh,
  };
}
