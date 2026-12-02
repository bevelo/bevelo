// The pure logic of the `select` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// A select: a trigger button and a listbox in a positioned, portalled panel.
//
// The select-only combobox pattern is deliberate. Focus never leaves the
// trigger; the active option is named on the trigger with aria-activedescendant,
// and the listbox inside the panel is taken out of the tab order. That is why
// closing "returns" focus to the trigger without doing anything: it was there
// the whole time, and an outside press is the only gesture that can move it —
// which is the user's own focus change and not ours to undo.
//
// The trigger declines an outside press on itself (the panel's dismissal
// handler returns false for a press inside the trigger) so the trigger's own
// click owns the toggle. Without that, the press would close and the click would
// reopen in one gesture.
//
// The listbox markup is built here from the shared option helpers rather than by
// mounting a listbox component. A nested listbox would own keyboard navigation
// and its own active row, and the select would then have two components arguing
// over what the active row is while focus is on the trigger.
//
// Decisions worth naming:
//
// - Enter/Space selects and closes in single mode. In multiple mode the same
//   keys toggle the active row and leave the panel open, because a multi-select
//   that closes after every choice cannot express more than one choice.
// - `clearable` renders the clear button inside the trigger, as specified. A
//   button inside a button is not valid HTML, so the clear button stops click
//   propagation and the trigger never sees it; the DOM is created with
//   createElement, so no parser hoists it out in practice. Delete on the trigger
//   is the same command for a keyboard user, claimed only while `clearable` is
//   on so it cannot clear a select the host marked as not clearable.
// - "Controlled" is "the host passed `value`", and a controlled single select
//   writes the empty choice as `null`: `undefined` already means "the host does
//   not control me", so it cannot also mean "controlled and empty". A clear
//   therefore reports `null` (an empty array in multiple mode) and changes
//   nothing until the host writes that value back — which is what keeps a host's
//   state the only source of truth.
// - The trigger's aria-controls names the listbox only while the panel is open:
//   a combobox must not point at an id that is not in the document.
// - The keyboard model (which key moves where, how far PageUp goes, whether an
//   end wraps), the search filter and "select all" are foundation/lists'
//   decisions. This file decides only what a select does with them: opening,
//   closing, what a choice reports, and that a closed trigger keeps Home and End
//   for itself.


/** A value report. `null` is a controlled single select's cleared state;
 * `undefined` is an uncontrolled single select's. */
export type SelectValueChange = (value: string | string[] | null | undefined) => void;
