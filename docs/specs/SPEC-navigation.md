# navigation batch — toolbar, menubar, pagination, segmented-control, roving engine

Read COMPONENT-GUIDE.md and packages/core/src/components/calendar.ts for roving
tabindex conventions. Build the engine first, then the components on it.

## Files (only these)
- packages/core/src/engines/roving.ts  (the shared engine)
- packages/core/src/components/{toolbar,menubar,pagination,segmented-control}.ts
- packages/core/test/{roving,toolbar,menubar,pagination,segmented-control}.test.ts

## engines/roving.ts
A framework-free roving-focus engine used by toolbar, menubar, tabs-style groups and
pagination:
  createRovingFocus(container, options: {
    itemSelector?: string, orientation?: "horizontal" | "vertical", loop?: boolean,
    onFocus?: (item: HTMLElement, event: KeyboardEvent) => void
  }): { stop(): HTMLElement | undefined, focus(index: number): void, refresh(): void, destroy(): void }
Rules: exactly one item has tabindex=0 (the last focused, else the first enabled, else
the item with aria-checked/aria-pressed/aria-selected true); arrows move (reading
direction aware for horizontal, via getComputedStyle(el).direction on the container),
Home/End jump, disabled items ([disabled] or [aria-disabled=true]) are skipped, loop
wraps or clamps, and a destroy removes the listener and clears tabindex.
Tests (>= 12): tab stop selection, arrow movement both orientations, RTL, Home/End,
loop vs clamp, disabled skipping, refresh after items change, destroy.

## toolbar
Props: orientation (horizontal|vertical), disabled, label, items (list of { value,
label, disabled?, icon?: Child[] }). Renders div[role=toolbar][aria-orientation]
[aria-label] with button[role=button] items on the roving engine; Enter/Space activate
and call onAction (fn (value: string) => void). Disabled group sets aria-disabled and
stops the engine.

## menubar
A horizontal menu bar: div[role=menubar], items button[role=menuitem] with
[aria-haspopup=menu][aria-expanded]. Menus themselves (popups) are NOT in this batch: a
click/Enter reports through onMenuOpen (fn (value: string) => void) and the host renders
the menu. Arrows move on the engine; Escape reports onMenuClose; disabled items skipped.
Document that the popup wiring arrives with the overlay layer.

## pagination
Props: page (number), pageCount, siblingCount (1), disabled, onPageChange (fn (page))
and label. Renders nav[aria-label] > ul with li > button/aria-current=page for the
current page, ellipsis items (span[aria-hidden]) when the range is truncated, previous/
next buttons with aria-label, and the first/last always visible. Arrows on the list use
the roving engine; disabled refuses; onPageChange gets a clamped integer.
Tests (>= 14): the range for many page counts (start, middle, end), ellipsis placement,
current page marking, previous/next disabled at the ends, keyboard, clamping, callback.

## segmented-control
Props: value, defaultValue, disabled, orientation, onValueChange, items (list of
{ value, label, disabled? }). Renders div[role=group] with button[role=radio]
[aria-checked] items (it IS a single-choice control, unlike toggle-group) on the roving
engine: arrows move and select, Space selects. data-state per item.