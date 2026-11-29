// The pure logic of the `password-input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A password field with a reveal toggle.
//
// The control is a plain input like the kit's text input, with one extra fact:
// whether the characters are readable. That fact lives in a signal, because it
// changes the input's type, the button's label and its aria-pressed together.
//
// Two more facts are reported rather than guessed at: whether Caps Lock is on
// (the keyboard tells us, through getModifierState on every key event) and how
// strong the text is (a score this component computes from the value, so a
// stylesheet can draw the meter the reference's example drew by hand).
//
// Toggling the type is the one DOM operation that can cost a user their place:
// assigning input.type can clear the selection and, in some browsers, drop
// focus. So the selection and focus are captured before the switch and put back
// after it — synchronously, in the handler, and again after the render that
// follows, because the render also writes the type attribute.
//
// @stable — follows semver.


/** Ids are only for wiring aria-describedby; a counter is enough and keeps the
 * rendered tree deterministic (no randomness, no clock).
 *
 * A host that renders the same tree on the server and then hydrates it should
 * pass `id` for a stable id in server-rendered output. Without it the counter is
 * the only source, and a server render and the hydration that follows it need
 * not agree on the value. Two instances that share an id are a host error — ids
 * must be unique in a document. */
let instanceCount = 0;

/**
 * How strong the text is, from 0 (nothing typed) to 4.
 *
 * The four criteria are the reference example's own: length, more length, both
 * cases, then a digit and a symbol together. It is a layout hint, not a
 * security audit — a host with a real policy still decides whether to accept the
 * password, and this number only says which of the four bars to fill.
 */
export function passwordStrength(value: string): number {
  if (value === "") {
    return 0;
  }
  const criteria = [
    value.length >= 8,
    value.length >= 12,
    /[a-z]/.test(value) && /[A-Z]/.test(value),
    /\d/.test(value) && /[^a-zA-Z\d]/.test(value),
  ];
  const score = criteria.filter(Boolean).length;
  // Empty is the only zero: text the user typed always lights one bar, so the
  // meter never shows four empty bars on top of a filled field.
  return Math.max(1, score);
}

