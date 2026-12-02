// A menubar: a horizontal row of menu buttons, one tab stop, arrows move.
//
// The bar itself only manages focus and reports intent. Opening a menu needs the
// overlay layer (positioning, dismissal, focus trap, a portal), which belongs to
// the menu, so this component never renders a popup: a click or Enter on
// an item reports onMenuOpen(value) and the host renders the menu, then feeds the
// open item back through `expanded` so aria-expanded and data-state are true.
// Escape reports onMenuClose() for the host to close whatever it opened.
//
// ARIA follows the WAI-ARIA menubar pattern: role=menubar on the row,
// role=menuitem with aria-haspopup=menu and aria-expanded on each button, and a
// roving tabindex from the shared engine.
//
// Internal module: not a public subpath.

/** One menu in the bar. */
export interface MenubarItem {
  /** Reported through onMenuOpen; also the stable key. */
  readonly value: string;
  /** Visible text of the menu button. */
  readonly label: string;
  readonly disabled?: boolean;
}

