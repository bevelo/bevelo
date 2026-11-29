// The pure logic of the `toolbar` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Child } from "../description";

// A toolbar: one labelled row of actions with a single tab stop.
//
// A toolbar is a roving group, not a list of tabs: nothing is selected, so the
// component owns no state at all. The keyboard contract (one tab stop, arrows
// move, Home/End jump) lives in the shared roving engine, and the component's
// job is to describe the buttons and turn Enter/Space/click into onClick. A
// toolbar that re-implemented its own keydown handler would be the first copy of
// the engine, and menubar and pagination would be the second and third.
//
// The reference's toolbar is more than buttons: a divider between groups, a
// group that can be disabled as one, a text field and a link. They are entries
// of the same list here rather than six components, because they all share the
// one thing that makes a toolbar a toolbar — the single tab stop and the arrows
// that move it. Each entry is a discriminated union member so an entry that is
// an input cannot also be a link, and the renderer switches on `kind`.
//
// @stable — follows semver.


/** One action in the toolbar. */
export interface ToolbarButtonItem {
  /** Defaults to "button"; the other members carry their own literal kind. */
  readonly kind?: "button";
  /** Reported through onClick; also the stable key. */
  readonly value: string;
  /** Visible text and, when no icon is given, the accessible name. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Content rendered before the label; composition by description. */
  readonly icon?: readonly Child[];
}

/** A link in the toolbar: it navigates, and the arrows still move onto it. */
export interface ToolbarLinkItem {
  readonly kind: "link";
  readonly value: string;
  readonly label: string;
  readonly href: string;
  readonly disabled?: boolean;
  readonly icon?: readonly Child[];
}

/**
 * A text field in the toolbar.
 *
 * It is focusable with the arrows like every other entry, but its arrow keys
 * move the caret, not the tab stop: the keydown handler below leaves the input
 * alone, so a user typing a query never gets yanked to the next button.
 */
export interface ToolbarInputItem {
  readonly kind: "input";
  /** Stable key and data-value; never the text. */
  readonly value: string;
  /** Accessible name of the field. */
  readonly label: string;
  readonly text?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  /** Reports typing; a controlled host writes `text` back. */
  readonly onInput?: (value: string) => void;
}

/** A divider between groups of actions. */
export interface ToolbarSeparatorItem {
  readonly kind: "separator";
  /** Key only: a separator is not an action, so it has no value to report. */
  readonly value: string;
}

/** Related actions, laid out together and optionally disabled as one. */
export interface ToolbarGroupItem {
  readonly kind: "group";
  readonly value: string;
  /** Accessible name of the group, when it has one worth announcing. */
  readonly label?: string;
  /** Disables every entry in the group, without touching the others. */
  readonly disabled?: boolean;
  readonly items: readonly ToolbarItem[];
}

/** One entry in the toolbar. */
export type ToolbarItem =
  | ToolbarButtonItem
  | ToolbarLinkItem
  | ToolbarInputItem
  | ToolbarSeparatorItem
  | ToolbarGroupItem;

/** Every entry that can take focus, depth first: groups are flat to the engine. */
function toolbarEntries(items: readonly ToolbarItem[]): ToolbarItem[] {
  const entries: ToolbarItem[] = [];
  for (const item of items) {
    if (item.kind === "group") {
      entries.push(...toolbarEntries(item.items));
    } else {
      entries.push(item);
    }
  }
  return entries;
}

