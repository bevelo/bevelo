// The pure logic of the `menubar` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// A menubar: a horizontal row of menu buttons, one tab stop, arrows move.
//
// The bar itself only manages focus and reports intent. Opening a menu needs the
// overlay layer (positioning, dismissal, focus trap, a portal), which is a
// separate batch, so this component never renders a popup: a click or Enter on
// an item reports onMenuOpen(value) and the host renders the menu, then feeds the
// open item back through `expanded` so aria-expanded and data-state are true.
// Escape reports onMenuClose() for the host to close whatever it opened.
//
// ARIA follows the WAI-ARIA menubar pattern: role=menubar on the row,
// role=menuitem with aria-haspopup=menu and aria-expanded on each button, and a
// roving tabindex from the shared engine.


/** One menu in the bar. */
export interface MenubarItem {
  /** Reported through onMenuOpen; also the stable key. */
  readonly value: string;
  /** Visible text of the menu button. */
  readonly label: string;
  readonly disabled?: boolean;
}

