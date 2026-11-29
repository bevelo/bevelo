// The pure logic of the `toggle` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A toggle: one button, two states, and the native activation path.
//
// Pressed and unpressed are the machine's two states. The machine's state is
// only the uncontrolled fallback: when the host passes `pressed` the value is
// the prop, and the `set` event copies it into the graph so the two agree.
//
// There is deliberately no keydown handler. Enter and Space on a native button
// already produce a click, and a handler that also toggled on those keys would
// either double-toggle a real browser or invent a second activation path to keep
// in sync. The tests therefore click, which is the event both paths converge on.
//
// The icon is decorative whenever the button has another name: with a label the
// text is the name, so the icon is wrapped in an aria-hidden span. An icon-only
// toggle has no label to lean on, and its content becomes the name — unless the
// host names it through `ariaLabel` or `labelledBy`, which add an accessible
// name without inventing visible text. The label prop stays the visible text.
//
// @stable — follows semver.


/** The states of the button. */
export type ToggleStates = "off" | "on";

/** What the host and a press can ask for. */
export interface ToggleEvents {
  /** A click on the button; the state swaps. */
  press: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { pressed: boolean };
}

/** The machine carries no context: the state name is the whole truth. */
type NoContext = Record<never, never>;

