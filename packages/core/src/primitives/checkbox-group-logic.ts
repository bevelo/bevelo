// A checkbox group: a labelled set of independent choices with one tab stop.
//
// It is not a radio group wearing a different hat. A radio group holds exactly
// one value and "none" is not a state; a checkbox group holds a *set*, every box
// toggles on its own, and "none chosen" is the normal starting point. So the
// value is a list of item ids, normalised against the items on every read: the
// reported array is always in item order, never in click order, and always a
// fresh array, so a host that compares by identity sees a new value only when
// the set actually changed.
//
// Markup shape: one `span[role="checkbox"]` per item, not a native
// `input[type="checkbox"]`. Reasons:
//
//   - The tab stop is a property of the group, not of each box. The APG model
//     this component implements is a composite widget: arrows move between
//     boxes and exactly one box is in the tab order at any time. A group of
//     native inputs is a *set of independently tabbable controls*, so putting a
//     roving tabindex on them would take them out of the browser's own
//     sequential order and hand Space/click activation to a mix of native and
//     scripted paths.
//   - The kit already has this shape: the table's selection cell is a
//     `span[role="checkbox"]` with aria-checked and data-state, and the radio
//     group's items are the same "element is the control" model with a roving
//     tabindex. Reusing the shape keeps one DOM contract (and one stylesheet
//     story) for "a checkbox-shaped control".
//   - The visual mark stays the shared `span[data-indicator]` hook, so a
//     checkbox-group item and a standalone checkbox can share the draw rules.
//   - The keyboard path is then identical in a browser and in jsdom: Space is
//     handled here, so a test can prove it by dispatching a keydown.
//
// The cost is no native form participation (no name/value submission). The
// component reports ids through onChange; a host that needs a form field
// mirrors the set into a hidden input (or uses one checkbox component per row).
//
// Roving focus is the shared engine in engines/roving, not a second keydown
// handler: this component describes the boxes, the engine owns the tab stop,
// the arrow keys and Home/End. The view never renders `tabindex`; the engine
// writes it, and a second writer would undo the tab stop on the next render.
//
// Disabled: an item's `disabled` (or the group's) removes it from the arrows and
// from the tab order, and a press is refused. A fully disabled group has no tab
// stop at all, which is the honest answer rather than one that goes nowhere.
//
// Internal module: not a public subpath.

/** One box in the group. */
export interface CheckboxGroupItem {
  /** Identity of the box; it is the id the reported list carries. */
  readonly id: string;
  /** Visible text, and the box's accessible name. */
  readonly label: string;
  /** Secondary text under the label. Presentational: the name stays `label`. */
  readonly description?: string;
  /** A disabled box cannot be toggled or reached with the arrows. */
  readonly disabled?: boolean;
}

/** Which arrow pair moves between boxes. */
export type CheckboxGroupOrientation = "horizontal" | "vertical";

/** How a group's select-all box looks for the boxes it governs. */
export type CheckboxGroupParentState = "checked" | "indeterminate" | "unchecked";

/**
 * The select-all box's look: checked when every id in `all` is chosen,
 * indeterminate when some are, unchecked when none are or `all` is empty.
 */
export function checkboxGroupParentState(chosen: readonly string[], all: readonly string[]): CheckboxGroupParentState {
  if (all.length === 0) return "unchecked";
  const count = all.filter((id) => chosen.includes(id)).length;
  if (count === 0) return "unchecked";
  return count === all.length ? "checked" : "indeterminate";
}

/** The chosen ids after one box toggles: removed when chosen, appended when not. */
export function toggleCheckboxGroupId(chosen: readonly string[], id: string): string[] {
  return chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id];
}

/**
 * The chosen ids after the select-all box toggles: none when every id in `all`
 * was chosen, all of them otherwise. `undefined` when `all` is empty, because
 * a select-all box with nothing to govern does nothing.
 */
export function toggleCheckboxGroupAll(chosen: readonly string[], all: readonly string[]): string[] | undefined {
  if (all.length === 0) return undefined;
  return all.every((id) => chosen.includes(id)) ? [] : [...all];
}
