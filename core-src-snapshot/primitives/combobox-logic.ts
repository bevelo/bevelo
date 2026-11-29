// The pure logic of the `combobox` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { matchesQuery } from "../foundation/lists";
import type { IndexedOption, ListboxOption } from "./listbox";

// A combobox: a text input that filters a listbox in a positioned, portalled
// panel.
//
// Focus never leaves the input. Typing filters, opens the panel and names the
// first match with aria-activedescendant; the arrows move that pointer without
// moving focus; Enter takes the active option and keeps focus where it was. The
// input owns the panel's lifetime, so a mouse press on an option selects without
// stealing the caret.
//
// The query and the visible text are deliberately different things. After a
// selection the input shows the option's label, but the panel must reopen
// showing every option rather than only the one whose label is in the field.
// The filter therefore treats "the text equals the selected label" as an empty
// query, and a cancelled edit (Escape, outside press) puts the selected label
// back. A host that controls `inputValue` keeps that decision: the component
// only reports what the user typed and never overwrites a controlled value.
//
// Selection is single-value here. Multi-value entry needs chips and a different
// keyboard contract, and pretending this component has it would hide that.
//
// The filtering and the keyboard model are foundation/lists': filter.ts folds
// the query once and answers "which rows survive", keyboard.ts answers which key
// moves the highlight and how far. What is left here is the combobox's own
// policy — that the displayed label is not a query, when the panel opens, and
// what a choice fills the field with.
//
// @stable — follows semver.


type ComboboxState = "closed" | "open";

interface ComboboxEvents {
  open: undefined;
  close: undefined;
  set: { open: boolean };
}

/** The default filter: the folded substring match filter.ts defines, so "cafe"
 * reaches "Café" and a reader never has to type the accent. */
export function defaultOptionFilter(option: ListboxOption, query: string): boolean {
  return matchesQuery(option.label, query);
}
