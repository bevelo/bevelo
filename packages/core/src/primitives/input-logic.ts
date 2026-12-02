// The pure logic of the `input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// A text input.
//
// The browser already owns typing, selection and the form value; this component
// adds only the contract around it — mirrored attributes, the ARIA a host would
// otherwise repeat, and the two extras the kit promises: Escape-to-clear and
// Enter-as-a-callback.
//
// The value is a controlled prop when the host passes one, and the input keeps
// its own copy when it does not. Either way the DOM is written only when it
// differs from that value, so the caret never jumps.
//
// The root is a wrapper div and the control is the input inside it. An input
// cannot contain the clear button, and the runtime refuses a view whose root tag
// changes, so the wrapper cannot be a decision taken from `clearable` at
// creation: a host that turns the prop on afterwards would otherwise ask for a
// different root. The wrapper is therefore always the root, and `clearable`
// only decides whether the button is rendered inside it — which is what makes
// the prop work at any time. The control is found with a query, never by tag.


export const INPUT_TYPES = ["text", "email", "password", "search", "tel", "url"] as const;

export type InputType = (typeof INPUT_TYPES)[number];

