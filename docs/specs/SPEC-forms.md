# forms batch — input, textarea, checkbox, radio, switch, field, label

Read COMPONENT-GUIDE.md, then packages/core/src/components/{button,slider}.ts and their
tests. Build all seven in this batch; they are one family and share conventions.

## Files (only these)
packages/core/src/components/{input,textarea,checkbox,radio,switch,field,label}.ts
packages/core/test/{input,textarea,checkbox,radio,switch,field,label}.test.ts

Each component needs >= 12 tests (input/textarea >= 14, checkbox >= 15).

## input
Props: value (text), defaultValue, type (choice: text|email|password|search|tel|url),
placeholder, disabled, readOnly, required, invalid (boolean), name, label (string),
autocomplete, inputMode, onValueChange (fn (value: string) => void), onEnter (fn),
onClear (fn) + clearable (boolean, default false).
Renders an <input> (tag "input") with the attributes mirrored, aria-invalid when
invalid, aria-label when label is given and no external label part, data-state.
Behaviour: the input's own value is written on the input event (flush-safe: update the
DOM value from state only when it differs, so the caret does not jump); Enter fires
onEnter; Escape clears when clearable; the clear button (rendered as a child button
with aria-label "Clear" when clearable and value non-empty) clears and refocuses.
Controlled: when the value prop changes, the element value follows.

## textarea
Same as input plus rows, cols, resize (choice none|vertical|horizontal|both),
maxLength and a character counter when showCount is true (renders aria-live=polite
count). Auto-grow when autoResize is true: adjust style height to scrollHeight in
mount and on input.

## checkbox
Props: checked, indeterminate, disabled, required, name, value, label, onCheckedChange.
Renders a native <input type=checkbox> plus a visual box, or a button[role=checkbox]
when the host passes renderAsButton (boolean): implement the native input case fully
(indeterminate must be set as a *property* in mount, not an attribute, and cleared on
state change), and the button case with Space toggling, aria-checked="mixed" for
indeterminate. Space on the native input is the browser's; do not double-handle.

## radio (a radio group)
Props: value, defaultValue, disabled, orientation (horizontal|vertical), loop (true),
onValueChange, and items (list of { value, label, disabled? }). Renders
div[role=radiogroup] with div[role=radio] items, roving tabindex on the checked item
(else the first enabled), arrows move AND select (reading direction aware for
horizontal, using element dir), Home/End, Space selects the focused item, skipping
disabled items; disabled group refuses. data-orientation, data-state per item.

## switch
Props: checked, defaultChecked, disabled, label, onCheckedChange, name, value.
Renders button[role=switch] with aria-checked, data-state, Space toggles, Enter does
NOT toggle (APG), disabled refuses and sets aria-disabled + tabindex=-1.

## field
A layout/description component, not a control: props label, hint, error, required,
disabled, invalid, id. Renders div[data-disabled][data-invalid] containing label, the
host's children (prop children: list of Child, default []), hint and error text.
Composes the ids it owns: label `for` = id, hint/error ids referenced by the control
through aria-describedby — expose them through the api as `describedBy(): string`,
`labelId(): string`, and `controlId(): string` so a host can wire its own control.

## label
Props label (the text), for (control id), required, disabled. Renders <label> with the
text, a required marker aria-hidden, and data-disabled; clicking does nothing when
disabled.

## Rules
Every component: no Date.now(), no global listeners without cleanup, ARIA written once,
data-* for styling, tests assert accessibility (roles, names, states) not just text.