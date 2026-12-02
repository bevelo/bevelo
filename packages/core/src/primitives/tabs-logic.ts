// The pure logic of the `tabs` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

import type { Child } from "../description";

// Tabs: one tablist, one panel per tab, and one roving tab stop.
//
// The selected value is a *value*, not an interaction mode: `value` (controlled)
// or `defaultValue` (uncontrolled) decides which tab is selected, and every
// gesture reports the next value through `onChange`. The selection is
// therefore derived from props on every render — a machine holding it would be a
// second copy of the host's state, and the host would have to keep the two in
// step. What the component does own is focus, because automatic activation makes
// focus and selection two different things that must agree.
//
// The WAI-ARIA tabs pattern is implemented as written: arrows move (and, in
// automatic mode, select), Home/End go to the ends, disabled tabs are skipped and
// cannot be selected, manual mode selects on Enter/Space, and a horizontal
// tablist follows the reading direction. Panels are unmounted unless the host
// asks to mount them all, in which case the inactive ones are marked `hidden`.


/** One tab and the panel it controls. */
export interface TabItem {
  /** Identity of the tab; it is the selected value. */
  readonly value: string;
  /** The tab's text. */
  readonly label: string;
  /** A disabled tab cannot be selected or reached with the arrows. */
  readonly disabled?: boolean;
  /** Decorative content before the label, in the reference's tab-icon slot. */
  readonly icon?: readonly Child[];
  /** The panel's content. */
  readonly content?: readonly Child[];
}

/** How a focused tab becomes the selected one. */
export type TabsActivationMode = "automatic" | "manual";

/** Which way the selected tab moved, the reference's activation direction. */
export type TabsDirection = "none" | "left" | "right" | "up" | "down";
