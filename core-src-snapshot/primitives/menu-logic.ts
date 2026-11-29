// The pure logic of the `menu` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Placement, PositionBinding } from "../engines/positioning";
import type { RovingFocus } from "../engines/roving";
import type { Child, Description } from "../description";

// A menu: a panel of commands anchored to a trigger the host owns.
//
// Three shapes share this file because they are one behaviour with a flag, not
// three components: the panel itself (role=menu, portalled, positioned by the
// engine), the submenus inside it (separate panels opened to the right, by
// hover intent or by keys) and the checkbox/radio items (menuitems whose
// aria-checked is the command's state). A host that only wants commands uses
// kind "item" and never sees the rest.
//
// Decisions worth naming:
//
// - The host owns the trigger, as it does for popover. The panel is the menu;
//   api.open()/close()/toggle() are what a click handler calls. "anchor" is
//   read again on every reposition, so a moving trigger stays correct.
// - The panel is a portal, and so is every submenu panel. A submenu positioned
//   inside the parent panel would inherit the parent's transform, and viewport
//   coordinates from the positioning engine would then mean the wrong thing:
//   the engine's fixed-coordinate contract only holds for a panel that is a
//   sibling of the panel root, which is exactly what a layer-root portal is.
//   The description still nests the panel under its trigger so removing the
//   trigger removes the panel; only the DOM is flat.
// - One roving engine per panel, from ../engines/roving. Exactly one item per
//   panel carries tabindex=0, arrows move, Home/End jump, disabled items are
//   skipped. What the engine cannot know — Right opens a submenu, Left closes
//   it, Enter/Space activate, multi-character typeahead, Escape closes the
//   current level — is one keydown handler per panel beside it.
// - Escape is not handled by that keydown handler. Every open panel is a layer
//   through bindDismissals, so Escape closes the topmost level and nothing
//   else: two open panels cannot both close from one press.
// - Submenu panels open on hover only through the injected "schedule" prop,
//   like tooltip and hover-card, so a host (or a test) owns the clock. Opening
//   by key or by click focuses the first enabled item; opening by hover does
//   not, because the pointer has not asked to be moved.
// - Typeahead accumulates a prefix, not a keystroke: "ab" jumps to "About"
//   instead of treating the "b" as a fresh search. A prefix that stops matching
//   restarts from the last character (the usual "type the same letter again to
//   cycle" fallback), the buffer expires on the same injected "schedule" prop
//   after 500ms, and any navigation key clears it. The buffer is also cleared
//   whenever the open panel changes, so a submenu search does not inherit the
//   parent's prefix.
// - Checkbox and radio items keep their checked state in this component only
//   while the host does not pass "checked" on them: a menu command that reported
//   onSelect but never changed aria-checked would be a lie to a screen reader. A
//   host-supplied "checked" is the controlled form and wins outright — activating
//   the item reports onSelect and writes nothing — so a controlled list is
//   untouched by the internal copy, radio siblings included.
// - Tab closes the panel and is not claimed: leaving a menu with Tab is the APG
//   behaviour, and an overlay that prevented it would trap focus. Shift+Tab takes
//   the same path.
// - A submenu panel leaves the open chain the moment it closes, but not the
//   document: it keeps its node, marked closed and ending, until its own
//   animations settle. That is the deferred-removal contract the root panel gets
//   from the platform's presence helper, done per panel because a submenu panel
//   is only mounted while it is open and so has no element to bind one to. The
//   wait is cancelled by a re-open, and closing an ancestor takes every panel
//   under it: a chain that leaves never leaves one panel fading on its own, and
//   the chain the view opens from is always the whole truth.
// - A context menu's trigger is an area, not a button, so the host has to compose
//   it: it passes the element as `contextTrigger` and this component writes the
//   reference's `menu-context-trigger` part hook and the open state onto it,
//   binds the three gestures (right-click, long press, Shift+F10) and anchors the
//   panel at the pointer. The element is the host's, so every attribute written to
//   it is remembered and restored.
// - Ids are joined with "/" to name panels and items, so an id must not contain
//   a slash. A pathological id would only make two paths collide in the key
//   map; it would not corrupt the tree.
//
// It composes with menubar rather than replacing it: a menubar is a bar of
// triggers (one tab stop, no popup), and this is the popup each trigger opens.
//
// @stable — follows semver.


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

type NoContext = Record<never, never>;

/** The items a panel's roving engine walks, in document order. */
const ITEM_SELECTOR = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';

/** Submenus open beside their trigger, never above or below it. */
const SUBMENU_PLACEMENT: Placement = "right-start";

/** How long a typed typeahead prefix stays current. */
const TYPEAHEAD_RESET_MS = 500;

/** The runtime key of the root panel; submenu keys are prefixed so an item
 * called "root" cannot collide with it. */
const ROOT_KEY = "root:";
const SUB_PREFIX = "sub:";

/** How long a finger must rest on a context area before that counts as asking
 * for the menu, in milliseconds. The reference's hold, so the same press feels
 * the same. */
const LONG_PRESS_DELAY = 500;

/** How far a finger may drift during that rest, in pixels. Past this the gesture
 * is a scroll, not a long press. */
const LONG_PRESS_SLOP = 8;

/** The attribute that marks the anchor element a pointer open synthesizes. */
const POINT_ANCHOR_ATTRIBUTE = "data-menu-point-anchor";

function kindOf(item: MenuItem): MenuItemKind {
  return item.kind ?? "item";
}

function pathKey(path: readonly string[]): string {
  return path.join("/");
}

function runtimeKeyFor(path: readonly string[]): string {
  return SUB_PREFIX + pathKey(path);
}

function isItemDisabled(element: Element): boolean {
  return element.getAttribute("aria-disabled") === "true";
}

/** Fixed positioning is the engine's contract; the caller's stylesheet owns
 * everything else. Written once per element, never by a patch. */
function prepareFloating(element: HTMLElement): void {
  element.style.position = "fixed";
  element.style.left = "0";
  element.style.top = "0";
}

/** One open panel and the resources it borrowed. */
interface PanelRuntime {
  readonly element: HTMLElement;
  readonly engine: RovingFocus;
  releaseDismissals: () => void;
  binding?: PositionBinding | undefined;
  bindingAnchor?: Element | undefined;
  bindingPlacement?: Placement | undefined;
}

/** What a panel should look like this flush. */
interface PanelTarget {
  readonly element: HTMLElement;
  readonly anchor: Element | undefined;
  readonly placement: Placement;
  readonly root: boolean;
}

