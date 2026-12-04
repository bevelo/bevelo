// The menu's shared types: the item shape, the open states, and the open and
// close events with their reasons.
//
// Internal module: not a public subpath.

import type {} from "../engines/roving";
import type { Child } from "../description";

/** What an entry in the menu is. */
export type MenuItemKind = "item" | "separator" | "group" | "submenu" | "checkbox" | "radio";

/** One entry of a menu. */
export interface MenuItem {
  /** Reported through onSelect and used to build the item's path key. */
  readonly id: string;
  /** Visible text; also the submenu panel's accessible name. */
  readonly label: string;
  /** Defaults to "item". */
  readonly kind?: MenuItemKind;
  /** A disabled item is visible and announced but cannot be activated. */
  readonly disabled?: boolean;
  /** Whether choosing this item closes the menu. A command follows the menu's
   * `closeOnSelect`; a checkbox or radio item keeps the menu open. */
  readonly closeOnSelect?: boolean;
  /** For a submenu: whether its arrows wrap at the ends. Defaults to true. */
  readonly loop?: boolean;
  /** Shortcut hint rendered after the label; keyboard handling is the host's. */
  readonly shortcut?: string;
  /** The state of a checkbox or radio item. Omitted means unchecked. */
  readonly checked?: boolean;
  /** Content rendered before the label; composition by description. */
  readonly icon?: readonly Child[];
  /** Children of a group (more items) or a submenu (the submenu's items). */
  readonly children?: readonly MenuItem[];
}

export type MenuStates = "closed" | "open";

/** The one surface besides the host's own call that can ask for an open. Kept
 * unexported because it is a literal the prop signature spells out: adapters
 * widen the second argument only when they report one. */
type MenuOpenReason = "context-menu";

/** Why the panel closed; the machine does not act on it, the host can. */
export type MenuCloseReason =
  | "select"
  | "escape-key"
  | "outside-press"
  | "programmatic"
  /** Focus left the menu with Tab. */
  | "tab";

export interface MenuEvents {
  /** `reason` names the surface that asked, when it was not the host. */
  open: { reason?: MenuOpenReason } | undefined;
  close: { reason: MenuCloseReason };
  toggle: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { open: boolean };
}

