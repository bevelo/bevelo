// The pure logic of the `collapsible` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.


// A collapsible: one trigger, one panel, and the smallest correct disclosure.
//
// This is the one component in the batch whose interaction is a machine. "Open"
// and "closed" are two states with a named transition between them, a disabled
// trigger is a guard on that transition, and the machine refuses a second
// transition mid-commit — the graph is the specification. The value still comes
// from props when the host controls it (`open` wins over the machine's state),
// so the host never fights a second copy of its own state: the machine's state
// is only the uncontrolled fallback, kept in step by the `set` event.
//
// The panel is unmounted while closed rather than hidden. Closed content in the
// DOM has to be hidden from assistive technology and can still be found by
// find-in-page; a host that wants to animate the close asks for the panel to
// stay by rendering it itself. The id wiring (`-trigger`, `-panel`) is the same
// pair the accordion uses. `aria-controls` is written only while the panel is
// mounted: a reference that does not resolve is a broken relationship, and the
// panel is unmounted while closed (a host that wants it kept asks for that by
// rendering the content itself).
//
// @stable — follows semver.


/** The states of the disclosure. */
export type CollapsibleStates = "closed" | "open";

/** What the trigger and the host can ask for. */
export interface CollapsibleEvents {
  /** A press on the trigger: open closes, closed opens. */
  toggle: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { open: boolean };
}

/** The machine carries no context: the state name is the whole truth. */
type NoContext = Record<never, never>;
