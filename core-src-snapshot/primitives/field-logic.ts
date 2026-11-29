// The pure logic of the `field` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A field is layout and description, not a control.
//
// It owns the ids that tie a caption, a hint and an error message to whatever
// control the host renders, and it exposes them through its api. That is why it
// renders `children` instead of a control of its own: the control needs its own
// props (value, type, items), and a field that guessed them would be a second
// input component. The host wires `aria-describedby` to `describedBy()`.
//
// @stable — follows semver.


/** Ids a field hands to its control. */
export interface FieldApi {
  /** Id the control should carry (`id`). */
  controlId(): string;
  /** Id of the rendered caption, for `aria-labelledby` if the host prefers it
   * to the label's `for`. */
  labelId(): string;
  /** Space-separated hint/error ids for the control's `aria-describedby`; empty
   * when the field has neither. */
  describedBy(): string;
}

// Field ids must be unique per instance and stable across renders, or a control
// wired to them loses its label the first time the host updates props. A
// creation counter is deterministic; nothing here reads a clock or randomness.
//
// A host that renders the same tree on the server and then hydrates it should
// pass `id` for a stable id in server-rendered output. Without it the counter is
// the only source, and a server render and the hydration that follows it need
// not agree on the value. Two fields that share an id are a host error — ids
// must be unique in a document, so deriving them from one shared prefix only
// works for one of the two.
let sequence = 0;

