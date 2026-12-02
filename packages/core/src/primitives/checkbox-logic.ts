// The pure logic of the `checkbox` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// A checkbox, in either of its two host shapes.
//
// Native (`input[type=checkbox]`): the browser owns the toggle, the form value
// and Space; the component only reads the `change` event and keeps the
// `indeterminate` *property* in step, because that state has no attribute and a
// stylesheet cannot see it.
//
// Button (`button[role=checkbox]`): the component owns the toggle and its
// keyboard path, since a button's native activation would otherwise turn Enter
// into a toggle where APG says Space is the key.
//
// Markup, in both modes, is the reference's: `[data-slot="checkbox"]` is the
// drawn box and holds the `[data-slot="checkbox-indicator"]` mark (and, in the
// native mode, the input that carries the state); the visible label is outside
// it. The ported reference stylesheet clamps `[data-slot="checkbox"]` to the
// 16px box, so label text inside it would be clipped — the box is the control
// and the text is a row around it.
//
// The outer label is the convenience shape (`label` given): the component
// renders `label[data-slot="label"]` > box + text, and the label's own
// activation makes the whole row a target for the native input or the button.
// Without `label` the component renders the bare control as its root, the shape
// a host gets when it composes its own label around it
// (`<label data-slot="label"><Checkbox/></label>`).
//
// The shape is a creation-time choice: the runtime replaces an element whose
// root tag changes, so an instance keeps the shape it was built with.


/** What `data-state` reports, in the vocabulary a stylesheet needs. */
export type CheckboxState = "checked" | "unchecked" | "indeterminate";

