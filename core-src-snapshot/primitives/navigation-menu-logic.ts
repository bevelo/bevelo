// The pure logic of the `navigation-menu` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Placement, PositionBinding } from "../engines/positioning";
import type { Child, Description } from "../description";

// A navigation menu: a bar of section triggers, each opening a page-level panel.
//
// It is a menu bar with panels, not a mobile drawer. There is no hamburger, no
// full-screen overlay and no "everything collapses below 768px": a host that
// wants a drawer ships a drawer, because a disclosure turned into a modal sheet
// by a media query is where most broken navigation lives. What this owns is the
// APG menubar contract around a region panel:
//
//   nav[aria-label]
//     > ul[role=menubar] > li[data-part=item] > button[aria-expanded][aria-controls]
//     > div[data-part=viewport] > div[role=region][id]   (the open panel moves in)
//     > div[data-part=indicator]                         (the arrow under the open trigger)
//
// Decisions worth naming:
//
// - One panel may be open at a time, and it is a region, not a menu: its content
//   is page content (links, a grid of destinations), so it is labelled by the
//   trigger and read as a landmark rather than as a list of commands. That is
//   also why opening it does not trap focus: the bar still works and Tab leaves
//   the panel into the page.
// - The bar is one roving tab stop from the shared engine, so arrows move
//   between sections, Home/End jump and exactly one button is tabbable. The
//   panel is a layer through bindDismissals: Escape closes it wherever focus is
//   and returns focus to its trigger, and an outside press closes it.
// - All panels exist in the DOM, hidden while closed. aria-controls has to name
//   an element that exists, and a stable panel node means the position binding
//   and its aria-labelledby do not have to be rebuilt on every open. Content is
//   only rendered while open, so closed panels hold nothing focusable.
// - One shared viewport is the positioned box, not the panel. The reference
//   renders every panel into a single viewport element that owns the position,
//   the measured --viewport-width / --viewport-height and the cross-panel
//   animation; the panel is plain content inside it. So this component renders
//   one div per bar (not one per section), moves the open panel into it after
//   the patch, and measures that panel into the viewport's two custom
//   properties. A closed viewport is hidden and holds nothing.
// - The item wrapper and the indicator are named parts too: the li around each
//   trigger is navigation-menu-item, and the indicator under the open trigger is
//   a real element positioned from the trigger's measured box through
//   --active-item-* variables, aria-hidden because the open state is already on
//   the trigger. The link row and its icon are the host's own children here, so
//   they are not parts this component can name.
// - Hover opens a panel through the injected schedule prop, like tooltip and
//   hover-card, so a host (or a test) owns the clock. A pointer open does not
//   move focus; a keyboard open does, into the panel's first tabbable element.
// - Orientation: horizontal bars open on Down and move on Left/Right; vertical
//   ones move on Up/Down and open on Right. The open key follows the axis that
//   points into the panel.
//
// @stable — follows semver.


/** One section of the bar. */
export interface NavigationMenuItem {
  /** Reported through onOpenChange; also the stable key. */
  readonly id: string;
  /** Visible text of the trigger and accessible name of its panel. */
  readonly label: string;
  /** Content of the panel; rendered only while the panel is open. */
  readonly content?: readonly Child[];
}

/** Panels open below their trigger, never above it. */
const PANEL_PLACEMENT: Placement = "bottom-start";

const ITEM_SELECTOR = '[role="menuitem"]';

