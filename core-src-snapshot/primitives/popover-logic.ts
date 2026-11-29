// The pure logic of the `popover` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { DismissReason, LayerPhase, LayerPresence } from "../platform";

// A popover: a panel that appears next to an anchor element the host owns.
//
// The host keeps the trigger. It passes an `anchor` function and calls
// api.open()/close()/toggle() from whatever gesture it wants (a button press, a
// keyboard shortcut, a menu command), which keeps this component free of a
// second opinion about what opens it. What the component does own is the panel:
// one portalled div, positioned against the anchor and dismissed by Escape or by
// a press outside it.
//
// The panel is a dialog even when it is not modal. A popover holds interactive
// content (a form, a list of commands) and a screen reader has to be told to stop
// reading the page behind it; aria-modal is only claimed when `modal` is true,
// because that is the only case where the page really is unavailable.
//
// Placement is the positioning engine's job; this component only decides when to
// ask it. The engine writes `transform` and `data-placement` directly onto the
// panel, so the view never declares those attributes — a render would otherwise
// overwrite the freshest measurement with an older prop.
//
// Three interface decisions worth naming:
//
// - A closed panel stays in the layer root as an empty, `hidden` element instead
//   of being removed. A component's root tag is fixed for its lifetime and the
//   spec asks for a component that renders only the panel, so there is no
//   wrapper to keep the slot in the host's tree. Everything observable (role,
//   label, placement, dismissal, focus) exists only while open, and the hidden
//   element has no children and cannot be focused.
// - An outside press on the anchor is not a dismissal. The press is the host's
//   trigger doing its job, and closing here as well would make it toggle the
//   panel back open in the same gesture. Every other outside press closes.
// - `disabled` is a veto, not a second trigger: it closes an open panel and
//   refuses open()/toggle(), while close() always works so an open panel can
//   never get stuck. It does not disable the host's trigger for it.
//
// @stable — follows semver.


/** The two states of the panel. */
export type PopoverStates = "closed" | "open";

/** Why a close happened; the machine does not act on it, the host can. */
export type PopoverCloseReason = DismissReason | "programmatic";

/** What can move the panel between its states. */
export interface PopoverEvents {
  open: undefined;
  close: { reason: PopoverCloseReason };
  toggle: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { open: boolean };
}

type NoContext = Record<never, never>;

